"""Input validation, RGB conversion, and raster tiling."""

import math
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.windows import Window

from .config import MAX_GSD, MAX_SIZE, MIN_BANDS, MIN_SIZE, RECOMMENDED_MIN_GSD, TILE_OVERLAP, TILE_SIZE


def is_geotiff(filename: str | None) -> bool:
    name = (filename or "").lower()
    return name.endswith(".tif") or name.endswith(".tiff")


def metric_resolution(src):
    """Return the ground size of one pixel along x and y, in metres.

    The CRS's own unit is used when it matches the ground closely, as in UTM. Web Mercator
    (EPSG:3857) stretches distances by 1/cos(latitude), so its "metres" overstate the ground
    size by 6% at 19°N; there the size is measured on the ground at the image centre instead.
    """
    _, meters_per_unit = src.crs.linear_units_factor
    nominal = tuple(resolution * meters_per_unit for resolution in src.res)
    try:
        ground = ground_resolution(src)
    except Exception:
        return nominal
    if all(math.isfinite(value) and value > 0 for value in ground) and any(
        abs(g - n) > 0.01 * n for g, n in zip(ground, nominal)
    ):
        return ground
    return nominal


def ground_resolution(src):
    """Measure one pixel step along each axis at the image centre in a local equal-area CRS."""
    from rasterio.crs import CRS
    from rasterio.warp import transform as transform_coords

    column, row = src.width / 2, src.height / 2
    pixels = [(column, row), (column + 1, row), (column, row + 1)]
    xs, ys = zip(*[src.transform * point for point in pixels])
    lon, lat = transform_coords(src.crs, "EPSG:4326", [xs[0]], [ys[0]])
    local = CRS.from_proj4(f"+proj=aeqd +lat_0={lat[0]} +lon_0={lon[0]} +datum=WGS84 +units=m +no_defs")
    x, y = transform_coords(src.crs, local, list(xs), list(ys))
    return (math.hypot(x[1] - x[0], y[1] - y[0]), math.hypot(x[2] - x[0], y[2] - y[0]))


def validate_metadata(src):
    errors = []
    warnings = []
    crs = src.crs

    if src.driver != "GTiff":
        errors.append("ไฟล์ต้องอยู่ในรูปแบบ GeoTIFF")
    if not (MIN_SIZE <= src.width <= MAX_SIZE and MIN_SIZE <= src.height <= MAX_SIZE):
        errors.append(
            f"ความกว้างและความสูงต้องอยู่ระหว่าง {MIN_SIZE}–{MAX_SIZE} px "
            f"(ไฟล์นี้ {src.width}×{src.height} px)"
        )
    if src.count < MIN_BANDS:
        errors.append("ไฟล์ต้องมีอย่างน้อย 3 bands สำหรับ RGB")
    if crs is None or not crs.is_projected:
        errors.append("ต้องมีระบบพิกัดแบบ Projected CRS เช่น UTM")
    else:
        gsd_x, gsd_y = metric_resolution(src)
        if not all(math.isfinite(value) and value > 0 for value in (gsd_x, gsd_y)):
            errors.append("ค่า GSD ในไฟล์ไม่ถูกต้อง")
        elif max(gsd_x, gsd_y) > MAX_GSD + 1e-8:
            errors.append(
                f"GSD ทั้งสองแกนต้องไม่เกิน {MAX_GSD} เมตร/พิกเซล "
                f"(ไฟล์นี้ {gsd_x:.4f} × {gsd_y:.4f})"
            )
        elif min(gsd_x, gsd_y) < RECOMMENDED_MIN_GSD - 1e-8:
            warnings.append(
                f"GSD ต่ำกว่า {RECOMMENDED_MIN_GSD} เมตร/พิกเซล "
                "ภาพมีความละเอียดสูงกว่าช่วงที่แนะนำ ควรตรวจผลจากภาพประกอบ"
            )

    return {"is_valid": not errors, "errors": errors, "warnings": warnings}


def band_percentiles(band: np.ndarray, valid=None):
    """Return the 2nd and 98th percentiles of the valid pixels in a band."""
    band = band.astype("float32")
    mask = np.isfinite(band)
    if valid is not None:
        mask &= valid
    values = band[mask]
    if values.size == 0:
        return None
    return tuple(float(value) for value in np.percentile(values, (2, 98)))


def normalize_band(band: np.ndarray, limits=None) -> np.ndarray:
    """Stretch a band to 0-255 using the given limits, or the band's own percentiles."""
    band = band.astype("float32")

    if limits is None:
        limits = band_percentiles(band)

    if limits is None:
        return np.zeros_like(band, dtype=np.uint8)

    p2, p98 = limits

    if p98 - p2 == 0:
        return np.zeros_like(band, dtype=np.uint8)

    band = (band - p2) / (p98 - p2)
    band = np.clip(band, 0, 1)
    band = (band * 255).astype(np.uint8)

    return band


def rgb_band_indexes(src):
    return (1, 2, 3) if src.count >= 3 else (1, 1, 1)


def image_band_limits(src, max_side: int = 2048):
    """Measure stretch limits once for the whole image, so every tile uses the same colours.

    The image is read at reduced resolution, and pixels outside the image's valid-data mask
    (such as no-data borders) are left out.
    """
    scale = min(1.0, max_side / max(src.width, src.height))
    shape = (max(1, round(src.height * scale)), max(1, round(src.width * scale)))
    valid = src.dataset_mask(out_shape=shape) > 0
    limits = []
    for index in rgb_band_indexes(src):
        band = src.read(index, out_shape=shape)
        limits.append(band_percentiles(band, valid if valid.any() else None))
    return tuple(limits)


def read_rgb_from_geotiff(src, window=None, limits=None) -> np.ndarray:
    """Read the first three raster bands, excluding the fourth NAIP infrared band.

    8-bit images are passed to the model unchanged, as the training images were. Measured on
    the labelled Chonburi set, stretching 8-bit tiles lowered mask mAP50 from 0.675 to 0.604.
    Other data types are stretched to 8 bits; pass ``limits`` from ``image_band_limits`` so
    every tile uses the whole image's range rather than its own.
    """
    indexes = rgb_band_indexes(src)

    if all(src.dtypes[index - 1] == "uint8" for index in indexes):
        return np.dstack([src.read(index, window=window) for index in indexes])

    if limits is None:
        limits = (None, None, None)

    bands = [
        normalize_band(src.read(index, window=window), band_limits)
        for index, band_limits in zip(indexes, limits)
    ]

    return np.dstack(bands)


def save_tile_png(tif_path: Path, window: Window, output_png_path: Path, limits=None):
    with rasterio.open(tif_path) as src:
        rgb = read_rgb_from_geotiff(src, window=window, limits=limits)

    image = Image.fromarray(rgb)
    image.save(output_png_path)

    return output_png_path


def tile_starts(size: int, tile_size: int = TILE_SIZE, overlap: int = TILE_OVERLAP):
    """Return tile offsets along one axis, with the last tile aligned to the edge."""
    if size <= tile_size:
        return [0]

    starts = list(range(0, size - tile_size + 1, tile_size - overlap))
    last_start = size - tile_size

    if starts[-1] != last_start:
        starts.append(last_start)

    return sorted(set(starts))


def tile_core_ranges(size: int, tile_size: int = TILE_SIZE, overlap: int = TILE_OVERLAP):
    """Map each tile offset to the part of the axis that tile is responsible for.

    Where tiles overlap, each pixel belongs to the tile whose centre is closest, so every
    pixel has exactly one owner.
    """
    starts = tile_starts(size, tile_size, overlap)
    centres = [start + min(tile_size, size) / 2 for start in starts]
    ranges = {}
    for index, start in enumerate(starts):
        low = -math.inf if index == 0 else (centres[index - 1] + centres[index]) / 2
        high = math.inf if index == len(starts) - 1 else (centres[index] + centres[index + 1]) / 2
        ranges[start] = (low, high)
    return ranges


def generate_tile_windows(width: int, height: int, tile_size: int = TILE_SIZE, overlap: int = TILE_OVERLAP):
    """Yield overlapping windows at the original resolution and align the last tile with each edge."""
    for y in tile_starts(height, tile_size, overlap):
        for x in tile_starts(width, tile_size, overlap):
            window = Window(
                col_off=x,
                row_off=y,
                width=min(tile_size, width - x),
                height=min(tile_size, height - y),
            )

            yield window, x, y
