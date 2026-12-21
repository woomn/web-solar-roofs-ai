import { regionStatusLabel as statusLabel, type AnalysisView } from "./view";
import type { DetectionResult } from "./types";
import { regionCapacity } from "./pvgis-run";


function download(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function baseName(filename: string) {
  return filename.replace(/\.(tiff?|TIFF?)$/, "") || "solar-roof";
}

function regionRows(view: AnalysisView) {
  return view.allLocations.map((location) => {
    const estimate = view.pvgis.regions[location.region_id]?.estimate;
    const capacity = regionCapacity(location, view.settings.areaPerKwp);
    return {
      region_id: location.region_id,
      status: view.status(location.region_id),
      osm_status: location.osm_status ?? "needs_review",
      building_overlap_ratio: location.building_overlap_ratio ?? null,
      confidence: location.confidence,
      area_m2: location.area_m2,
      capacity_kwp: capacity,
      yearly_kwh: estimate?.yearlyKwh ?? null,
      latitude: location.latitude,
      longitude: location.longitude,
    };
  });
}

export function downloadCsv(result: DetectionResult, view: AnalysisView) {
  const header = ["บริเวณ", "สถานะ", "สถานะ OSM", "สัดส่วนทับอาคาร OSM", "คะแนนโมเดล (%)", "พื้นที่ (ตร.ม.)", "กำลังติดตั้ง (kWp)", "ผลผลิต PVGIS (kWh/ปี)", "ละติจูด", "ลองจิจูด"];
  const cell = (value: string | number | null) => {
    if (value === null) return "";
    const text = String(value);
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const rows = regionRows(view).map((row) => [
    `#${row.region_id}`, statusLabel[row.status], row.osm_status, row.building_overlap_ratio?.toFixed(3) ?? null, row.confidence.toFixed(2), row.area_m2.toFixed(2),
    row.capacity_kwp?.toFixed(2) ?? null, row.yearly_kwh?.toFixed(0) ?? null,
    row.latitude?.toFixed(7) ?? null, row.longitude?.toFixed(7) ?? null,
  ]);
  // The byte-order mark lets Excel open Thai text correctly.
  const csv = "\uFEFF" + [header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
  download(`${baseName(result.filename)}_regions.csv`, csv, "text/csv;charset=utf-8");
}

type Feature = { type: "Feature"; geometry: { type: string; coordinates: unknown } | null; properties: Record<string, unknown> };

/**
 * Downloads region outlines in WGS84. The backend converts the pixel outlines with the
 * GeoTIFF's own transform; if that fails the file falls back to one point per region.
 */
export async function downloadGeoJson(result: DetectionResult, savedFilename: string, view: AnalysisView) {
  const rows = new Map(regionRows(view).map((row) => [row.region_id, row]));
  const outputId = result.result_image.match(/([a-f0-9-]{36})_result\.jpg/i)?.[1];
  let features: Feature[] | null = null;
  if (outputId) {
    try {
      const response = await fetch(`/api/solar/export-geojson/${outputId}?saved_filename=${encodeURIComponent(savedFilename)}`);
      if (response.ok) features = ((await response.json()) as { features: Feature[] }).features;
    } catch {
      features = null;
    }
  }
  const polygons = features !== null;
  features ??= view.allLocations.flatMap((location) => location.latitude === null || location.longitude === null ? [] : [{
    type: "Feature" as const,
    geometry: { type: "Point", coordinates: [location.longitude, location.latitude] },
    properties: { region_id: location.region_id },
  }]);
  const enriched = features.map((feature) => {
    const row = rows.get(Number(feature.properties.region_id));
    return row ? { ...feature, properties: { ...row, status_th: statusLabel[row.status] } } : feature;
  });
  download(`${baseName(result.filename)}_regions.geojson`, JSON.stringify({ type: "FeatureCollection", features: enriched }, null, 1), "application/geo+json");
  return polygons;
}
