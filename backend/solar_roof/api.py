"""HTTP endpoints and request validation."""

import json
import logging
import os
import shutil
import uuid

import numpy as np
import rasterio
from rasterio.warp import transform_geom
from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field

from .config import (
    MAX_GSD,
    MAX_SIZE,
    MIN_BANDS,
    MIN_SIZE,
    MODEL_PATH,
    OUTPUT_DIR,
    RECOMMENDED_MIN_GSD,
    SAMPLE_PATH,
    TILE_SIZE,
    UPLOAD_DIR,
    YOLO_CONF_THRESHOLD,
)
from . import history
from .detection import apply_osm_filter, detect_geotiff as run_detection
from .geometry import equal_area_crs, image_ground_area
from .geotiff import is_geotiff, metric_resolution, validate_metadata
from .osm import filter_regions
from .preview import recover_label_bounds

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/")
def root():
    return {
        "message": "Solar Roof AI Backend is running",
        "status": "ok",
        "model_path": str(MODEL_PATH),
        "model_exists": MODEL_PATH.exists(),
        "min_size": MIN_SIZE,
        "max_size": MAX_SIZE,
        "tile_size": TILE_SIZE,
        "yolo_conf_threshold": YOLO_CONF_THRESHOLD,
        "recommended_min_gsd": RECOMMENDED_MIN_GSD,
        "max_gsd": MAX_GSD,
        "history_configured": history.is_configured(),
    }


@router.get("/requirements")
def upload_requirements():
    return {
        "min_size": MIN_SIZE,
        "max_size": MAX_SIZE,
        "min_bands": MIN_BANDS,
        "sample_available": is_geotiff(SAMPLE_PATH.name) and SAMPLE_PATH.is_file(),
        "recommended_min_gsd": RECOMMENDED_MIN_GSD,
        "max_gsd": MAX_GSD,
    }


def describe_geotiff(file_path, filename, saved_filename):
    """Validate a saved GeoTIFF and describe its metadata, raising HTTP 400 if it breaks the input rules."""
    with rasterio.open(file_path) as src:
        crs = src.crs
        bounds = src.bounds
        validation = validate_metadata(src)

        if not validation["is_valid"]:
            raise HTTPException(
                status_code=400,
                detail=validation["errors"],
            )

        crs_epsg = crs.to_epsg() if crs else None
        crs_string = str(crs) if crs else None
        is_projected = bool(crs.is_projected) if crs else False

        try:
            crs_unit = crs.linear_units if crs and crs.is_projected else None
        except Exception:
            crs_unit = None

        gsd_x, gsd_y = metric_resolution(src)
        area_crs = equal_area_crs(src)
        image_area_m2 = image_ground_area(src, area_crs)
        if image_area_m2 <= 0:
            raise HTTPException(status_code=400, detail="ไม่สามารถคำนวณขนาดพื้นที่จากพิกัดภาพนี้ได้")

        response = {
            "success": True,
            "filename": filename,
            "saved_filename": saved_filename,
            "file_size_mb": round(file_path.stat().st_size / 1024 / 1024, 2),
            "metadata": {
                "driver": src.driver,
                "width": src.width,
                "height": src.height,
                "bands": src.count,
                "dtype": src.dtypes[0],
                "crs": crs_string,
                "crs_epsg": crs_epsg,
                "crs_is_projected": is_projected,
                "crs_unit": crs_unit,
                "gsd_x": abs(gsd_x),
                "gsd_y": abs(gsd_y),
                "pixel_area_m2": image_area_m2 / (src.width * src.height),
                "image_area_m2": image_area_m2,
                "tile_size": TILE_SIZE,
                "size_requirement": (
                    f"{MIN_SIZE}×{MIN_SIZE} ถึง {MAX_SIZE}×{MAX_SIZE} px"
                ),
                "gsd_requirement": f"ไม่เกิน {MAX_GSD} m/pixel",
                "recommended_gsd": (
                    f"ประมาณ {RECOMMENDED_MIN_GSD}–{MAX_GSD} m/pixel"
                ),
                "bounds": {
                    "left": bounds.left,
                    "bottom": bounds.bottom,
                    "right": bounds.right,
                    "top": bounds.top,
                },
            },
            "validation": validation,
        }

    return response


@router.post("/analyze-geotiff")
def analyze_geotiff(file: UploadFile = File(...)):
    if not is_geotiff(file.filename):
        raise HTTPException(
            status_code=400,
            detail="รองรับเฉพาะไฟล์ GeoTIFF .tif หรือ .tiff เท่านั้น",
        )

    file_id = str(uuid.uuid4())
    original_filename = os.path.basename(file.filename)
    safe_filename = f"{file_id}_{original_filename}"
    file_path = UPLOAD_DIR / safe_filename

    accepted = False
    try:
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        response = describe_geotiff(file_path, file.filename, safe_filename)
        accepted = True
        return response

    except HTTPException:
        raise

    except rasterio.errors.RasterioIOError:
        raise HTTPException(
            status_code=400,
            detail="ไม่สามารถอ่านไฟล์นี้ด้วย rasterio ได้ อาจไม่ใช่ GeoTIFF ที่ถูกต้อง",
        )

    except Exception:
        logger.exception("GeoTIFF metadata analysis failed")
        raise HTTPException(status_code=500, detail="ตรวจไฟล์ไม่สำเร็จ กรุณาลองใหม่")
    finally:
        if not accepted:
            file_path.unlink(missing_ok=True)


@router.post("/sample-geotiff")
def analyze_sample_geotiff():
    if not is_geotiff(SAMPLE_PATH.name):
        raise HTTPException(status_code=404, detail="ยังไม่ได้ตั้งค่าภาพตัวอย่าง")
    try:
        with SAMPLE_PATH.open("rb") as sample:
            return analyze_geotiff(UploadFile(file=sample, filename=SAMPLE_PATH.name))
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="ยังไม่ได้ตั้งค่าภาพตัวอย่าง")


class DetectRequest(BaseModel):
    saved_filename: str


def original_filename(saved_filename: str) -> str:
    """Uploads are saved as ``<uuid>_<original name>``."""
    prefix, _, name = saved_filename.partition("_")
    try:
        uuid.UUID(prefix)
    except ValueError:
        return saved_filename
    return name or saved_filename


@router.post("/detect-geotiff")
def detect_geotiff(request: DetectRequest):
    result = run_detection(request.saved_filename)
    result["analysis_id"] = None
    result["history_saved"] = False
    if not history.is_configured():
        result["history_error"] = "ยังไม่ได้ตั้งค่าฐานข้อมูล PostgreSQL ผลนี้จึงไม่ถูกบันทึกในประวัติ"
        return result
    try:
        metadata = describe_geotiff(UPLOAD_DIR / result["filename"], original_filename(result["filename"]), result["filename"])
        result["analysis_id"] = history.save_analysis(metadata, result)
        result["history_saved"] = True
    except Exception:
        logger.exception("Could not save the analysis to PostgreSQL")
        result["history_error"] = "บันทึกผลลงฐานข้อมูลไม่สำเร็จ ผลนี้จึงไม่อยู่ในประวัติ"
    return result


def _history(action, *args):
    try:
        return action(*args)
    except history.HistoryUnavailable as error:
        raise HTTPException(status_code=503, detail=str(error)) from None


@router.get("/analyses")
def list_analyses(limit: int = Query(default=50, ge=1, le=200)):
    return {"analyses": _history(history.list_analyses, limit)}


@router.get("/analyses/{analysis_id}")
def get_analysis(analysis_id: uuid.UUID):
    record = _history(history.get_analysis, str(analysis_id))
    if record is None:
        raise HTTPException(status_code=404, detail="ไม่พบผลการวิเคราะห์นี้")
    return record


class ComputedUpdate(BaseModel):
    pvgis: dict | None = None
    excluded_region_ids: list[int] | None = None
    electricity_costs: dict | None = None
    totals: dict | None = Field(default=None, description="Totals the web app shows, after the user's review")


@router.patch("/analyses/{analysis_id}/computed")
def update_computed(analysis_id: uuid.UUID, update: ComputedUpdate):
    values = update.model_dump(exclude_unset=True)
    computed = _history(history.update_computed, str(analysis_id), values)
    if computed is None:
        raise HTTPException(status_code=404, detail="ไม่พบผลการวิเคราะห์นี้")
    return {"computed": computed}


@router.post("/analyses/{analysis_id}/osm-filter")
def rerun_osm_filter(analysis_id: uuid.UUID):
    """Run the OSM building filter again for a stored analysis, for example after Overpass was down."""
    record = _history(history.get_analysis, str(analysis_id))
    if record is None:
        raise HTTPException(status_code=404, detail="ไม่พบผลการวิเคราะห์นี้")
    detection = record["detection"]
    locations = detection["detected_locations"]
    output_id = os.path.basename(detection["result_image"]).removesuffix("_result.jpg")
    saved_filename = os.path.basename(detection["filename"])
    try:
        shapes = json.loads((OUTPUT_DIR / f"{output_id}_regions.json").read_text())
        with rasterio.open(UPLOAD_DIR / saved_filename) as src:
            area_crs = equal_area_crs(src)
            masks = [{"polygon": np.asarray(shapes[str(location["region_id"])], dtype=np.float64)} for location in locations]
            osm_regions, osm_filter = filter_regions(src, area_crs, masks)
    except (FileNotFoundError, KeyError, rasterio.errors.RasterioIOError):
        raise HTTPException(status_code=404, detail="ไม่พบไฟล์ต้นฉบับหรือขอบเขตของผลนี้") from None

    region_counts, area_m2, capacity_kwp = apply_osm_filter(locations, osm_regions)
    detection.update(
        region_counts=region_counts,
        osm_filter=osm_filter,
        detected_area_m2=round(area_m2, 2),
        capacity_kwp=round(capacity_kwp, 2),
    )
    _history(history.update_osm_filter, str(analysis_id), detection)
    return _history(history.get_analysis, str(analysis_id))


@router.delete("/analyses/{analysis_id}")
def delete_analysis(analysis_id: uuid.UUID):
    if not _history(history.delete_analysis, str(analysis_id)):
        raise HTTPException(status_code=404, detail="ไม่พบผลการวิเคราะห์นี้")
    return {"deleted": 1}


@router.delete("/analyses")
def delete_all_analyses():
    return {"deleted": _history(history.delete_all)}


@router.get("/region-labels/{output_id}")
def region_labels(
    output_id: uuid.UUID,
    width: int = Query(ge=MIN_SIZE, le=MAX_SIZE),
    height: int = Query(ge=MIN_SIZE, le=MAX_SIZE),
):
    try:
        shapes = json.loads((OUTPUT_DIR / f"{output_id}_regions.json").read_text())
        return recover_label_bounds(OUTPUT_DIR / f"{output_id}_result.jpg", shapes, (width, height))
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="ไม่พบข้อมูลตำแหน่งป้าย") from None


@router.get("/export-geojson/{output_id}")
def export_geojson(output_id: uuid.UUID, saved_filename: str = Query(min_length=1, max_length=300)):
    """Region outlines in WGS84, converted with the source GeoTIFF's own transform."""
    if os.path.basename(saved_filename) != saved_filename or not is_geotiff(saved_filename):
        raise HTTPException(status_code=400, detail="ชื่อไฟล์ไม่ถูกต้อง")
    try:
        shapes = json.loads((OUTPUT_DIR / f"{output_id}_regions.json").read_text())
        with rasterio.open(UPLOAD_DIR / saved_filename) as src:
            transform, crs = src.transform, src.crs
    except (FileNotFoundError, rasterio.errors.RasterioIOError):
        raise HTTPException(status_code=404, detail="ไม่พบไฟล์ต้นฉบับหรือขอบเขตของผลนี้") from None
    if crs is None:
        raise HTTPException(status_code=400, detail="ภาพนี้ไม่มีระบบพิกัด")

    features = []
    for region_id, points in shapes.items():
        if len(points) < 3:
            continue
        ring = [transform * (x, y) for x, y in points]
        ring.append(ring[0])
        geometry = transform_geom(crs, "EPSG:4326", {"type": "Polygon", "coordinates": [ring]}, precision=8)
        features.append({"type": "Feature", "geometry": geometry, "properties": {"region_id": int(region_id)}})
    return {"type": "FeatureCollection", "features": features}
