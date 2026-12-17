import { useSyncExternalStore } from "react";

export type AnalysisSettings = {
  /** Panel area needed for 1 kWp, used to turn detected area into capacity. */
  areaPerKwp: number;
  /** PVGIS azimuth: 0 = south, -90 = east, 90 = west. */
  aspect: number;
  loss: number;
  tiltMode: "optimal" | "fixed";
  tilt: number;
  /** Installed cost in baht per kWp, for the payback estimate. */
  installCostPerKwp: number;
  unitRate: number;
  selfUsePercent: number;
  /** Grid emission factor in kgCO2e per kWh. */
  co2PerKwh: number;
  /** Regions below this model score are left out of totals. */
  minConfidence: number;
};

export const defaultSettings: AnalysisSettings = {
  areaPerKwp: 5.5,
  aspect: 0,
  loss: 14,
  tiltMode: "optimal",
  tilt: 15,
  installCostPerKwp: 30000,
  unitRate: 3.95,
  selfUsePercent: 70,
  co2PerKwh: 0.4999,
  minConfidence: 25,
};

export const settingLimits: Record<keyof Omit<AnalysisSettings, "tiltMode">, { min: number; max?: number; step: number }> = {
  areaPerKwp: { min: 1, max: 20, step: 0.1 },
  aspect: { min: -180, max: 180, step: 1 },
  loss: { min: 0, max: 100, step: 1 },
  tilt: { min: 0, max: 90, step: 1 },
  installCostPerKwp: { min: 0, step: 500 },
  unitRate: { min: 0, step: 0.01 },
  selfUsePercent: { min: 0, max: 100, step: 1 },
  co2PerKwh: { min: 0, max: 2, step: 0.0001 },
  minConfidence: { min: 0, max: 100, step: 1 },
};

const settingsKey = "solar_settings";
export const settingsChanged = "solar-settings-changed";

export function readSettings(): AnalysisSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(settingsKey) ?? "null") as Partial<AnalysisSettings> | null;
    if (!stored || typeof stored !== "object") return defaultSettings;
    const merged = { ...defaultSettings };
    for (const key of Object.keys(defaultSettings) as (keyof AnalysisSettings)[]) {
      const value = stored[key];
      if (key === "tiltMode") {
        if (value === "optimal" || value === "fixed") merged.tiltMode = value;
      } else if (typeof value === "number" && Number.isFinite(value)) {
        const { min, max } = settingLimits[key];
        if (value >= min && (max === undefined || value <= max)) merged[key] = value;
      }
    }
    return merged;
  } catch {
    return defaultSettings;
  }
}

export function writeSettings(settings: AnalysisSettings | null) {
  if (settings) localStorage.setItem(settingsKey, JSON.stringify(settings));
  else localStorage.removeItem(settingsKey);
  window.dispatchEvent(new Event(settingsChanged));
  window.dispatchEvent(new Event("solar-storage-changed"));
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(settingsChanged, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(settingsChanged, listener);
  };
}

function snapshot() {
  try {
    return localStorage.getItem(settingsKey) ?? "";
  } catch {
    return "";
  }
}

/** Re-renders when settings change; returns the parsed settings (defaults on the server). */
export function useSettings() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  return raw === null ? defaultSettings : readSettings();
}

export function aspectLabel(aspect: number) {
  const names: Record<number, string> = { 0: "ทิศใต้", [-90]: "ทิศตะวันออก", 90: "ทิศตะวันตก", 180: "ทิศเหนือ", [-180]: "ทิศเหนือ", [-45]: "ทิศตะวันออกเฉียงใต้", 45: "ทิศตะวันตกเฉียงใต้" };
  return names[aspect] ?? `${aspect}° จากทิศใต้`;
}

/** The PVGIS inputs that decide a region's result; a saved result is reused only when these match. */
export function pvgisMountKey(settings: AnalysisSettings) {
  const tilt = settings.tiltMode === "optimal" ? "optimal" : `tilt:${settings.tilt}`;
  return `aspect:${settings.aspect}|loss:${settings.loss}|${tilt}|area:${settings.areaPerKwp}`;
}
