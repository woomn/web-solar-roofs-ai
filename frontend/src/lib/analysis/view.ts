import { regionalProduction, type PvgisResults } from "./pvgis";
import { readSettings, type AnalysisSettings } from "./settings";
import { readExcluded, readPvgis } from "./storage";
import type { DetectedLocation, DetectionResult } from "./types";

/** Why a region does or does not count. OSM filter results come first, so a region that has not
 * passed the building filter is never counted, whatever its score. */
export type RegionStatus = "included" | "excluded" | "low-score" | "osm-rejected" | "osm-review";

export const regionStatusLabel: Record<RegionStatus, string> = {
  included: "นับรวม",
  excluded: "ตัดออก (ผู้ใช้)",
  "low-score": "ตัดออก (คะแนนต่ำ)",
  "osm-rejected": "ไม่อยู่บนอาคารตามแผนที่ OSM",
  "osm-review": "ยังตรวจกับแผนที่อาคาร OSM ไม่ได้",
};

export type AnalysisView = {
  resultImage: string;
  settings: AnalysisSettings;
  /** Every region the model returned, in model order. */
  allLocations: DetectedLocation[];
  /** Regions that count towards totals after the user's review and the score filter. */
  included: DetectedLocation[];
  status: (regionId: number) => RegionStatus;
  /** How many regions have each status. */
  statusCounts: Record<RegionStatus, number>;
  excludedIds: number[];
  /** Results saved before per-region data existed cannot be reviewed; totals come from the backend. */
  legacy: boolean;
  totals: { count: number; areaM2: number; capacityKwp: number; averageConfidence: number | null };
  pvgis: PvgisResults;
  production: ReturnType<typeof regionalProduction>;
};

export function analysisView(result: DetectionResult, settings: AnalysisSettings = readSettings()): AnalysisView {
  const allLocations = result.detected_locations ?? [];
  const regionCount = result.region_count ?? result.panel_count ?? 0;
  const legacy = allLocations.length === 0 && regionCount > 0;
  const excludedIds = readExcluded(result.result_image);
  const excluded = new Set(excludedIds);
  const status = (regionId: number): RegionStatus => {
    const location = allLocations.find(({ region_id }) => region_id === regionId);
    if (location?.osm_status === "rejected") return "osm-rejected";
    if (location?.osm_status !== "accepted") return "osm-review";
    if (excluded.has(regionId)) return "excluded";
    return location && location.confidence < settings.minConfidence ? "low-score" : "included";
  };
  const included = allLocations.filter(({ region_id }) => status(region_id) === "included");
  const statusCounts: Record<RegionStatus, number> = { included: 0, excluded: 0, "low-score": 0, "osm-rejected": 0, "osm-review": 0 };
  for (const { region_id } of allLocations) statusCounts[status(region_id)] += 1;
  const areaM2 = legacy ? result.detected_area_m2 : included.reduce((sum, { area_m2 }) => sum + area_m2, 0);
  const totals = legacy
    ? { count: regionCount, areaM2, capacityKwp: areaM2 / settings.areaPerKwp, averageConfidence: result.confidence }
    : {
      count: included.length,
      areaM2,
      capacityKwp: areaM2 / settings.areaPerKwp,
      averageConfidence: included.length ? included.reduce((sum, { confidence }) => sum + confidence, 0) / included.length : null,
    };
  const pvgis = readPvgis(result.result_image, settings);
  return {
    resultImage: result.result_image, settings, allLocations, included, status, statusCounts, excludedIds, legacy, totals, pvgis,
    production: regionalProduction(included, pvgis.regions),
  };
}

export type Investment = {
  costBaht: number;
  yearlySavingBaht: number;
  paybackYears: number | null;
  yearlyCo2Tonnes: number;
  /** Lifetime (25 years) savings minus cost, ignoring panel degradation and tariff changes. */
  lifetimeNetBaht: number;
};

export const panelLifetimeYears = 25;

export function investment(capacityKwp: number, yearlyKwh: number, settings: AnalysisSettings): Investment {
  const costBaht = capacityKwp * settings.installCostPerKwp;
  const yearlySavingBaht = yearlyKwh * (settings.selfUsePercent / 100) * settings.unitRate;
  return {
    costBaht,
    yearlySavingBaht,
    paybackYears: yearlySavingBaht > 0 ? costBaht / yearlySavingBaht : null,
    yearlyCo2Tonnes: yearlyKwh * settings.co2PerKwh / 1000,
    lifetimeNetBaht: yearlySavingBaht * panelLifetimeYears - costBaht,
  };
}

export function googleMapsUrl({ latitude, longitude }: DetectedLocation) {
  return latitude === null || longitude === null ? null
    : `https://www.google.com/maps/search/?api=1&query=${latitude.toFixed(7)},${longitude.toFixed(7)}`;
}

/** Why regions are not counted, for example "ยังตรวจกับแผนที่อาคารไม่ได้ 38 · คะแนนต่ำกว่า 25% 2", or "" when every region counts. */
export function notCountedSummary({ statusCounts, settings }: AnalysisView) {
  return [
    statusCounts["osm-rejected"] && `ไม่อยู่บนอาคารตามแผนที่ OSM ${statusCounts["osm-rejected"]}`,
    statusCounts["osm-review"] && `ยังตรวจกับแผนที่อาคารไม่ได้ ${statusCounts["osm-review"]}`,
    statusCounts.excluded && `ตัดออกเอง ${statusCounts.excluded}`,
    statusCounts["low-score"] && `คะแนนต่ำกว่า ${settings.minConfidence}% ${statusCounts["low-score"]}`,
  ].filter(Boolean).join(" · ");
}
