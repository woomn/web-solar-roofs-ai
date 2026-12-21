"""Filter detected regions with building outlines from OpenStreetMap (report scope 4.6-4.9).

Each region's mask and the OSM building outlines are moved into the same local equal-area CRS.
The share of the mask's area that lies on a building decides the region's status:

* ``accepted``: at least ``OSM_OVERLAP_THRESHOLD`` of the mask lies on buildings.
* ``rejected``: less than that.
* ``needs_review``: OSM could not be used to decide, for example because the request failed,
  the response was incomplete, or OSM has no buildings at all inside the image.

OSM is a screening aid, not ground truth, so ``needs_review`` regions are never counted as if
they had passed the filter.
"""

import json
import logging
import ssl
import urllib.error
import urllib.parse
import urllib.request

import numpy as np
from rasterio.warp import transform as transform_coords
from rasterio.warp import transform_bounds
from shapely.geometry import LineString, Polygon
from shapely.ops import polygonize, unary_union

from .config import OSM_FILTER_ENABLED, OSM_OVERLAP_THRESHOLD, OSM_TIMEOUT_SECONDS, OVERPASS_URLS

logger = logging.getLogger(__name__)

ACCEPTED = "accepted"
REJECTED = "rejected"
NEEDS_REVIEW = "needs_review"
ATTRIBUTION = "© OpenStreetMap contributors (ODbL)"
USER_AGENT = "solar-roof-ai/1.0 (building filter)"


class OsmUnavailable(Exception):
    """OSM building data could not be fetched or was incomplete."""


def image_bbox_wgs84(src, padding_m: float = 30.0):
    """Return (south, west, north, east) of the image, padded so edge buildings are included."""
    left, bottom, right, top = src.bounds
    west, south, east, north = transform_bounds(
        src.crs, "EPSG:4326", left - padding_m, bottom - padding_m, right + padding_m, top + padding_m
    )
    return south, west, north, east


def overpass_query(bbox) -> str:
    south, west, north, east = bbox
    area = f"{south:.7f},{west:.7f},{north:.7f},{east:.7f}"
    timeout = max(1, int(OSM_TIMEOUT_SECONDS))
    return (
        f"[out:json][timeout:{timeout}];"
        f'(way["building"]({area});relation["building"]({area}););'
        "out geom;"
    )


def _ssl_context():
    # The python.org macOS installer ships without CA certificates, so prefer certifi's bundle.
    try:
        import certifi

        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def fetch_overpass(bbox) -> dict:
    """Ask each configured Overpass server in turn; raise OsmUnavailable if none answers."""
    body = urllib.parse.urlencode({"data": overpass_query(bbox)}).encode()
    failures = []
    for url in OVERPASS_URLS:
        request = urllib.request.Request(url, data=body, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=OSM_TIMEOUT_SECONDS + 5, context=_ssl_context()) as response:
                data = json.loads(response.read())
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as error:
            failures.append(f"{url}: {error}")
            continue
        # Overpass reports a timeout, memory limit or database error in "remark" with partial data.
        remark = str(data.get("remark") or "")
        if "error" in remark.lower() or "runtime" in remark.lower():
            failures.append(f"{url}: {remark}")
            continue
        return data
    raise OsmUnavailable("; ".join(failures) or "no Overpass server configured")


def _ring(points):
    coords = [(point["lon"], point["lat"]) for point in points or [] if "lon" in point and "lat" in point]
    return coords if len(coords) >= 4 and coords[0] == coords[-1] else None


def parse_buildings(data: dict):
    """Turn an Overpass ``out geom`` response into building polygons in longitude/latitude."""
    buildings = []
    for element in data.get("elements", []):
        if element.get("type") == "way":
            ring = _ring(element.get("geometry"))
            if ring:
                shape = Polygon(ring)
                if not shape.is_valid:
                    shape = shape.buffer(0)
                if not shape.is_empty:
                    buildings.append(shape)
        elif element.get("type") == "relation":
            lines = {"outer": [], "inner": []}
            for member in element.get("members", []):
                role = member.get("role") or "outer"
                coords = [(point["lon"], point["lat"]) for point in member.get("geometry") or []]
                if role in lines and len(coords) >= 2:
                    lines[role].append(LineString(coords))
            outer = unary_union(list(polygonize(lines["outer"])))
            if outer.is_empty:
                continue
            inner = unary_union(list(polygonize(lines["inner"])))
            shape = outer.difference(inner) if not inner.is_empty else outer
            if not shape.is_empty:
                buildings.append(shape)
    return buildings


def _to_crs(shape, src_crs, dst_crs):
    def project(geometry):
        if isinstance(geometry, Polygon):
            exterior = _project_coords(geometry.exterior.coords, src_crs, dst_crs)
            interiors = [_project_coords(ring.coords, src_crs, dst_crs) for ring in geometry.interiors]
            return Polygon(exterior, interiors)
        return type(geometry)([project(part) for part in geometry.geoms])

    return project(shape)


def _project_coords(coords, src_crs, dst_crs):
    xs, ys = zip(*[(x, y) for x, y, *_ in coords])
    x, y = transform_coords(src_crs, dst_crs, list(xs), list(ys))
    return list(zip(x, y))


def mask_in_crs(src, polygon, dst_crs):
    """Move a mask from source-image pixels into ``dst_crs`` through the image's own transform."""
    points = np.asarray(polygon, dtype=np.float64)
    map_x, map_y = src.transform * (points[:, 0], points[:, 1])
    x, y = transform_coords(src.crs, dst_crs, list(map_x), list(map_y))
    shape = Polygon(list(zip(x, y)))
    if not shape.is_valid:
        shape = shape.buffer(0)
    return shape


def classify(overlap_ratio):
    if overlap_ratio is None:
        return NEEDS_REVIEW
    # Allow for rounding in the reprojection, so a mask exactly half on a building counts as 0.50.
    return ACCEPTED if overlap_ratio >= OSM_OVERLAP_THRESHOLD - 1e-6 else REJECTED


def filter_regions(src, area_crs, detections, fetch=None):
    """Give each detection an OSM status and building-overlap ratio.

    Returns ``(regions, summary)``. ``regions`` holds one ``{"osm_status", "building_overlap_ratio"}``
    per detection, in order. ``summary`` describes whether the filter could be applied.
    """
    summary = {
        "source": "OpenStreetMap",
        "attribution": ATTRIBUTION,
        "overlap_threshold": OSM_OVERLAP_THRESHOLD,
        "building_count": None,
        "state": "applied",
        "message": None,
    }

    def undecided(state, message):
        summary.update(state=state, message=message)
        return [{"osm_status": NEEDS_REVIEW, "building_overlap_ratio": None} for _ in detections], summary

    if not detections:
        summary.update(state="not_needed", building_count=0)
        return [], summary
    if not OSM_FILTER_ENABLED:
        return undecided("disabled", "ปิดการคัดกรองด้วย OpenStreetMap ไว้ ทุกบริเวณต้องตรวจทานเอง")

    try:
        buildings_lonlat = parse_buildings((fetch or fetch_overpass)(image_bbox_wgs84(src)))
    except OsmUnavailable as error:
        logger.warning("OSM building data unavailable: %s", error)
        return undecided("unavailable", "ดึงขอบเขตอาคารจาก OpenStreetMap ไม่ได้ ทุกบริเวณต้องตรวจทานเอง")

    try:
        buildings = [_to_crs(shape, "EPSG:4326", area_crs) for shape in buildings_lonlat]
        image_area = mask_in_crs(src, [(0, 0), (src.width, 0), (src.width, src.height), (0, src.height)], area_crs)
        buildings = [shape for shape in buildings if shape.is_valid and shape.intersects(image_area)]
    except Exception:
        logger.exception("Could not project OSM buildings")
        return undecided("unavailable", "แปลงพิกัดขอบเขตอาคารจาก OpenStreetMap ไม่ได้ ทุกบริเวณต้องตรวจทานเอง")

    summary["building_count"] = len(buildings)
    if not buildings:
        # No buildings at all usually means OSM has not mapped this area yet, which cannot
        # tell a ground-mounted array from a rooftop one.
        return undecided("no_buildings", "OpenStreetMap ยังไม่มีขอบเขตอาคารในพื้นที่ภาพนี้ จึงยังตัดสินไม่ได้")

    footprint = unary_union(buildings)
    regions = []
    for detection in detections:
        ratio = None
        try:
            mask = mask_in_crs(src, detection["polygon"], area_crs)
            if mask.area > 0:
                ratio = min(1.0, mask.intersection(footprint).area / mask.area)
        except Exception:
            logger.warning("Could not compare a mask with OSM buildings", exc_info=True)
        regions.append({
            "osm_status": classify(ratio),
            "building_overlap_ratio": None if ratio is None else round(ratio, 4),
        })
    return regions, summary
