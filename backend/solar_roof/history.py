"""Analysis history in PostgreSQL (report section 2.7).

Each analysis stores the GeoTIFF metadata, the detection result, one row per detected region
with its coordinates, area and OSM filter status, and the computed values: region counts
before and after the OSM filter, the accepted area and the installed capacity. Values the web
app calculates later (PVGIS energy, the user's region review and electricity costs) are kept
in ``computed``.
"""

import uuid
from datetime import datetime
from threading import Lock

from .config import DATABASE_URL

SCHEMA = """
CREATE TABLE IF NOT EXISTS analyses (
    id UUID PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    analyzed_at TIMESTAMPTZ NOT NULL,
    filename TEXT NOT NULL,
    saved_filename TEXT NOT NULL,
    image_width INTEGER NOT NULL,
    image_height INTEGER NOT NULL,
    crs TEXT,
    gsd_x DOUBLE PRECISION,
    gsd_y DOUBLE PRECISION,
    osm_filter_state TEXT NOT NULL,
    region_count_before_filter INTEGER NOT NULL,
    accepted_count INTEGER NOT NULL,
    rejected_count INTEGER NOT NULL,
    needs_review_count INTEGER NOT NULL,
    accepted_area_m2 DOUBLE PRECISION NOT NULL,
    capacity_kwp DOUBLE PRECISION NOT NULL,
    metadata JSONB NOT NULL,
    detection JSONB NOT NULL,
    computed JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS analyses_analyzed_at_idx ON analyses (analyzed_at DESC);

CREATE TABLE IF NOT EXISTS analysis_regions (
    analysis_id UUID NOT NULL REFERENCES analyses (id) ON DELETE CASCADE,
    region_id INTEGER NOT NULL,
    confidence DOUBLE PRECISION NOT NULL,
    mask_pixel_area DOUBLE PRECISION NOT NULL,
    area_m2 DOUBLE PRECISION NOT NULL,
    center_x DOUBLE PRECISION NOT NULL,
    center_y DOUBLE PRECISION NOT NULL,
    map_x DOUBLE PRECISION,
    map_y DOUBLE PRECISION,
    map_crs TEXT,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    bbox_pixel JSONB,
    label_bbox_pixel JSONB,
    osm_status TEXT NOT NULL CHECK (osm_status IN ('accepted', 'rejected', 'needs_review')),
    building_overlap_ratio DOUBLE PRECISION,
    PRIMARY KEY (analysis_id, region_id)
);
"""

# Keys of ``computed`` that the web app may update.
COMPUTED_KEYS = {"pvgis", "excluded_region_ids", "electricity_costs", "totals"}

_schema_ready = set()
_schema_lock = Lock()


class HistoryUnavailable(Exception):
    """PostgreSQL is not configured or cannot be reached."""


def is_configured(url=None) -> bool:
    return bool(url or DATABASE_URL)


def connect(url=None):
    url = url or DATABASE_URL
    if not url:
        raise HistoryUnavailable("ยังไม่ได้ตั้งค่า SOLAR_DATABASE_URL สำหรับ PostgreSQL")
    try:
        import psycopg

        connection = psycopg.connect(url, connect_timeout=5)
    except ImportError as error:
        raise HistoryUnavailable("ไม่พบไลบรารี psycopg สำหรับเชื่อม PostgreSQL") from error
    except Exception as error:
        raise HistoryUnavailable("เชื่อมต่อฐานข้อมูล PostgreSQL ไม่ได้") from error
    with _schema_lock:
        if url not in _schema_ready:
            with connection.cursor() as cursor:
                cursor.execute(SCHEMA)
            connection.commit()
            _schema_ready.add(url)
    return connection


def _json(value):
    from psycopg.types.json import Jsonb

    return Jsonb(value)


def save_analysis(metadata: dict, detection: dict, url=None) -> str:
    """Store a finished analysis and return its id."""
    analysis_id = str(uuid.uuid4())
    locations = detection.get("detected_locations") or []
    counts = detection.get("region_counts") or {}
    # Whether the record was saved is known from the database itself, not from the response.
    unsaved_fields = {"detected_locations", "analysis_id", "history_saved", "history_error"}
    summary = {key: value for key, value in detection.items() if key not in unsaved_fields}
    meta = metadata.get("metadata") or {}

    with connect(url) as connection, connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO analyses (
                id, analyzed_at, filename, saved_filename, image_width, image_height, crs, gsd_x, gsd_y,
                osm_filter_state, region_count_before_filter, accepted_count, rejected_count,
                needs_review_count, accepted_area_m2, capacity_kwp, metadata, detection
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                analysis_id,
                datetime.fromisoformat(detection["analyzed_at"]),
                metadata.get("filename") or detection["filename"],
                detection["filename"],
                detection["image_width"],
                detection["image_height"],
                meta.get("crs"),
                meta.get("gsd_x"),
                meta.get("gsd_y"),
                (detection.get("osm_filter") or {}).get("state", "unknown"),
                counts.get("before_filter", len(locations)),
                counts.get("accepted", 0),
                counts.get("rejected", 0),
                counts.get("needs_review", 0),
                detection.get("detected_area_m2", 0),
                detection.get("capacity_kwp", 0),
                _json(metadata),
                _json(summary),
            ),
        )
        cursor.executemany(
            """
            INSERT INTO analysis_regions (
                analysis_id, region_id, confidence, mask_pixel_area, area_m2, center_x, center_y,
                map_x, map_y, map_crs, latitude, longitude, bbox_pixel, label_bbox_pixel,
                osm_status, building_overlap_ratio
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            [
                (
                    analysis_id,
                    location["region_id"],
                    location["confidence"],
                    location["mask_pixel_area"],
                    location["area_m2"],
                    location["center_pixel"]["x"],
                    location["center_pixel"]["y"],
                    location["map_coordinate"].get("x"),
                    location["map_coordinate"].get("y"),
                    location["map_coordinate"].get("crs"),
                    location.get("latitude"),
                    location.get("longitude"),
                    _json(location.get("bbox_pixel")),
                    _json(location.get("label_bbox_pixel")),
                    location.get("osm_status", "needs_review"),
                    location.get("building_overlap_ratio"),
                )
                for location in locations
            ],
        )
    return analysis_id


def _region(row) -> dict:
    (region_id, confidence, mask_pixel_area, area_m2, center_x, center_y, map_x, map_y, map_crs,
     latitude, longitude, bbox, label_bbox, osm_status, overlap) = row
    location = {
        "region_id": region_id,
        "confidence": confidence,
        "mask_pixel_area": mask_pixel_area,
        "area_m2": area_m2,
        "center_pixel": {"x": center_x, "y": center_y},
        "map_coordinate": {"x": map_x, "y": map_y, "crs": map_crs},
        "latitude": latitude,
        "longitude": longitude,
        "osm_status": osm_status,
        "building_overlap_ratio": overlap,
    }
    if bbox is not None:
        location["bbox_pixel"] = bbox
    if label_bbox is not None:
        location["label_bbox_pixel"] = label_bbox
    return location


def _records(cursor, where: str, params) -> list[dict]:
    cursor.execute(
        f"SELECT id, analyzed_at, metadata, detection, computed FROM analyses {where}",
        params,
    )
    analyses = cursor.fetchall()
    if not analyses:
        return []
    ids = [row[0] for row in analyses]
    cursor.execute(
        """
        SELECT analysis_id, region_id, confidence, mask_pixel_area, area_m2, center_x, center_y,
               map_x, map_y, map_crs, latitude, longitude, bbox_pixel, label_bbox_pixel,
               osm_status, building_overlap_ratio
        FROM analysis_regions WHERE analysis_id = ANY(%s) ORDER BY analysis_id, region_id
        """,
        (ids,),
    )
    regions = {}
    for row in cursor.fetchall():
        regions.setdefault(row[0], []).append(_region(row[1:]))
    return [
        {
            "id": str(analysis_id),
            "analyzed_at": analyzed_at.isoformat(),
            "metadata": metadata,
            "detection": {
                **{key: value for key, value in detection.items() if key != "history_error"},
                "analysis_id": str(analysis_id),
                "history_saved": True,
                "detected_locations": regions.get(analysis_id, []),
            },
            "computed": computed,
        }
        for analysis_id, analyzed_at, metadata, detection, computed in analyses
    ]


def list_analyses(limit: int = 50, url=None) -> list[dict]:
    with connect(url) as connection, connection.cursor() as cursor:
        return _records(cursor, "ORDER BY analyzed_at DESC, created_at DESC LIMIT %s", (limit,))


def get_analysis(analysis_id: str, url=None) -> dict | None:
    with connect(url) as connection, connection.cursor() as cursor:
        records = _records(cursor, "WHERE id = %s", (analysis_id,))
    return records[0] if records else None


def update_computed(analysis_id: str, values: dict, url=None) -> dict | None:
    """Merge the given computed values into an analysis and return the stored values."""
    values = {key: value for key, value in values.items() if key in COMPUTED_KEYS}
    with connect(url) as connection, connection.cursor() as cursor:
        cursor.execute(
            "UPDATE analyses SET computed = computed || %s WHERE id = %s RETURNING computed",
            (_json(values), analysis_id),
        )
        row = cursor.fetchone()
    return row[0] if row else None


def delete_analysis(analysis_id: str, url=None) -> bool:
    with connect(url) as connection, connection.cursor() as cursor:
        cursor.execute("DELETE FROM analyses WHERE id = %s", (analysis_id,))
        return cursor.rowcount > 0


def delete_all(url=None) -> int:
    with connect(url) as connection, connection.cursor() as cursor:
        cursor.execute("DELETE FROM analyses")
        return cursor.rowcount



def update_osm_filter(analysis_id: str, detection: dict, url=None) -> None:
    """Store a re-run of the OSM filter: region statuses, counts, accepted area and capacity."""
    counts = detection["region_counts"]
    summary = {key: value for key, value in detection.items() if key != "detected_locations"}
    with connect(url) as connection, connection.cursor() as cursor:
        cursor.execute(
            """
            UPDATE analyses SET osm_filter_state = %s, region_count_before_filter = %s,
                accepted_count = %s, rejected_count = %s, needs_review_count = %s,
                accepted_area_m2 = %s, capacity_kwp = %s, detection = %s
            WHERE id = %s
            """,
            (
                detection["osm_filter"]["state"], counts["before_filter"], counts["accepted"],
                counts["rejected"], counts["needs_review"], detection["detected_area_m2"],
                detection["capacity_kwp"], _json(summary), analysis_id,
            ),
        )
        cursor.executemany(
            "UPDATE analysis_regions SET osm_status = %s, building_overlap_ratio = %s WHERE analysis_id = %s AND region_id = %s",
            [
                (location["osm_status"], location["building_overlap_ratio"], analysis_id, location["region_id"])
                for location in detection["detected_locations"]
            ],
        )
