import { regionalProduction, type PvgisResults } from "./pvgis";
import { readSettings, type AnalysisSettings } from "./settings";
import { readExcluded, readPvgis } from "./storage";
import type { DetectedLocation, DetectionResult } from "./types";

export type RegionStatus = "included" | "excluded" | "low-score";

export type AnalysisView = {
  resultImage: string;
  settings: AnalysisSettings;
  /** Every region the model returned, in model order. */
  allLocations: DetectedLocation[];
  /** Regions that count towards totals after the user's review and the score filter. */
  included: DetectedLocation[];
  status: (regionId: number) => RegionStatus;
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
    if (excluded.has(regionId)) return "excluded";
    const location = allLocations.find(({ region_id }) => region_id === regionId);
    return location && location.confidence < settings.minConfidence ? "low-score" : "included";
  };
  const included = allLocations.filter(({ region_id }) => status(region_id) === "included");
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
    resultImage: result.result_image, settings, allLocations, included, status, excludedIds, legacy, totals, pvgis,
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
