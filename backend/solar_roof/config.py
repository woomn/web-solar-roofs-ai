"""Backend settings and local artifact paths."""

import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
UPLOAD_DIR = BACKEND_DIR / "uploads"
OUTPUT_DIR = BACKEND_DIR / "outputs"
MODEL_PATH = Path(os.environ.get("SOLAR_MODEL_PATH", BACKEND_DIR / "best.pt"))
SAMPLE_PATH = Path(os.environ.get("SOLAR_SAMPLE_GEOTIFF", BACKEND_DIR / "sample.tif"))

MIN_SIZE = 256
MAX_SIZE = 5000
MIN_BANDS = 3
RECOMMENDED_MIN_GSD = 0.3
MAX_GSD = 0.6
TILE_SIZE = 1024
# Neighbouring tiles share this many pixels, so a panel cut by one tile edge is seen whole in the next.
TILE_OVERLAP = 128
YOLO_CONF_THRESHOLD = 0.25
MAX_PREVIEW_SIZE = 2200

# Building outlines from OpenStreetMap filter the detected regions (report scope 4.6-4.7).
OSM_FILTER_ENABLED = os.environ.get("SOLAR_OSM_FILTER", "1") != "0"
# Comma-separated Overpass servers, tried in order until one answers.
OVERPASS_URLS = [
    url.strip()
    for url in os.environ.get(
        "SOLAR_OVERPASS_URL",
        "https://overpass-api.de/api/interpreter,"
        "https://overpass.private.coffee/api/interpreter,"
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    ).split(",")
    if url.strip()
]
OSM_TIMEOUT_SECONDS = float(os.environ.get("SOLAR_OSM_TIMEOUT", "15"))
# A region is accepted when at least this share of its mask lies on an OSM building.
OSM_OVERLAP_THRESHOLD = 0.5

# PostgreSQL connection for analysis history, for example postgresql://user:pass@localhost/solar_roof.
DATABASE_URL = os.environ.get("SOLAR_DATABASE_URL") or os.environ.get("DATABASE_URL")
