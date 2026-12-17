import { useSyncExternalStore } from "react";
import type { AnalysisRecord, DetectionResult, GeoTiffAnalysis } from "./types";
import type { ElectricityCosts, MonthlyElectricityCosts } from "./electricity-savings";
import type { PvgisResults } from "./pvgis";
import { defaultSettings, pvgisMountKey, readSettings, type AnalysisSettings } from "./settings";

const latestKey = "solar_latest_analysis";
const pendingKey = "solar_pending_geotiff";
const historyKey = "solar_analysis_history";
const pvgisKey = "solar_pvgis_results";
const electricityCostsKey = "solar_electricity_costs";
const reviewKey = "solar_region_review";
const storageChanged = "solar-storage-changed";

function subscribeToStorage(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(storageChanged, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(storageChanged, listener);
  };
}

function storageSnapshot() {
  try {
    return JSON.stringify([latestKey, pendingKey, historyKey, pvgisKey, reviewKey, "solar_settings", "geotiff_analysis", "geotiff_detection"].map((key) => localStorage.getItem(key)));
  } catch {
    return "";
  }
}

export function useStorageReady() {
  return useSyncExternalStore(subscribeToStorage, storageSnapshot, () => null) !== null;
}

function readStored<T>(key: string): T | null {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : null;
  } catch {
    return null;
  }
}

export function readHistory(): AnalysisRecord[] {
  const history = readStored<AnalysisRecord[]>(historyKey);
  return Array.isArray(history)
    ? history.filter((item) => item?.metadata?.saved_filename && item?.detection?.filename)
    : [];
}

export function readPvgis(resultImage: string, settings: AnalysisSettings = readSettings()): PvgisResults {
  const saved = readStored<Record<string, PvgisResults>>(pvgisKey)?.[resultImage];
  if (!saved) return { regions: {} };
  // Only combine results calculated with the current settings. Results saved before
  // settings existed used the defaults with the recommended angle.
  const mount = pvgisMountKey(settings);
  const legacyMount = pvgisMountKey(defaultSettings);
  const regions = Object.fromEntries(Object.entries(saved.regions).filter(([, run]) => (run.settings.mount
    ?? (Number.isFinite(run.estimate.recommendedInclination) ? legacyMount : null)) === mount));
  return { ...saved, regions };
}

/** Region ids the user marked as not being solar panels, per result image. */
export function readExcluded(resultImage: string): number[] {
  const ids = readStored<Record<string, number[]>>(reviewKey)?.[resultImage];
  return Array.isArray(ids) ? ids.filter((id) => Number.isInteger(id)) : [];
}

export function writeExcluded(resultImage: string, ids: number[]) {
  const stored = readStored<Record<string, number[]>>(reviewKey) ?? {};
  const others = Object.entries(stored).filter(([image]) => image !== resultImage);
  const next = ids.length ? [...others.slice(-40), [resultImage, [...new Set(ids)].sort((a, b) => a - b)]] : others;
  localStorage.setItem(reviewKey, JSON.stringify(Object.fromEntries(next)));
  window.dispatchEvent(new Event(storageChanged));
}

export function writePvgis(resultImage: string, update: (current: PvgisResults) => PvgisResults) {
  const stored = readStored<Record<string, PvgisResults>>(pvgisKey) ?? {};
  const latest = update(stored[resultImage] ?? { regions: {} });
  const entries = Object.entries(stored).filter(([image]) => image !== resultImage);
  localStorage.setItem(pvgisKey, JSON.stringify(Object.fromEntries([...entries.slice(-20), [resultImage, latest]])));
  window.dispatchEvent(new Event(storageChanged));
}

export function readElectricityCosts(resultImage: string): MonthlyElectricityCosts {
  return readStored<Record<string, MonthlyElectricityCosts>>(electricityCostsKey)?.[resultImage] ?? {};
}

export function saveElectricityCosts(resultImage: string, month: number, costs: ElectricityCosts) {
  const stored = readStored<Record<string, MonthlyElectricityCosts>>(electricityCostsKey) ?? {};
  const earlier = Object.entries(stored).filter(([image]) => image !== resultImage);
  const months = { ...stored[resultImage], [month]: costs };
  localStorage.setItem(electricityCostsKey, JSON.stringify(Object.fromEntries([...earlier.slice(-20), [resultImage, months]])));
}

export function writeHistory(history: AnalysisRecord[]) {
  localStorage.setItem(historyKey, JSON.stringify(history));
  window.dispatchEvent(new Event(storageChanged));
}

export function readLatest(): AnalysisRecord | null {
  const latest = readStored<AnalysisRecord>(latestKey);
  if (latest?.metadata?.saved_filename && latest?.detection?.filename) return latest;

  const metadata = readStored<GeoTiffAnalysis>("geotiff_analysis");
  const detection = readStored<DetectionResult>("geotiff_detection");
  const history = readHistory();
  if (!metadata?.saved_filename || detection?.filename !== metadata.saved_filename) {
    return history[0] ?? null;
  }
  return history.find((entry) => entry.detection.result_image === detection.result_image)
    ?? { id: "", analyzed_at: detection.analyzed_at ?? null, metadata, detection };
}

export function readAnalysis(id: string | null) {
  const latest = readLatest();
  return !id || latest?.id === id ? latest : readHistory().find((entry) => entry.id === id) ?? null;
}

export function readPending(): GeoTiffAnalysis | null {
  const pending = readStored<GeoTiffAnalysis>(pendingKey)
    ?? readStored<GeoTiffAnalysis>("geotiff_analysis");
  return pending?.saved_filename === readLatest()?.metadata.saved_filename ? null : pending;
}

export function writePending(metadata: GeoTiffAnalysis) {
  localStorage.setItem(pendingKey, JSON.stringify(metadata));
  window.dispatchEvent(new Event(storageChanged));
}

export function saveCompleted(metadata: GeoTiffAnalysis, detection: DetectionResult) {
  const record: AnalysisRecord = {
    id: typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    analyzed_at: detection.analyzed_at ?? new Date().toISOString(),
    metadata,
    detection,
  };
  localStorage.setItem(latestKey, JSON.stringify(record));
  try {
    if (readStored<GeoTiffAnalysis>(pendingKey)?.saved_filename === metadata.saved_filename) {
      localStorage.removeItem(pendingKey);
    }
    localStorage.removeItem("geotiff_analysis");
    localStorage.removeItem("geotiff_detection");
    writeHistory([record, ...readHistory()].slice(0, 20));
  } catch {
    window.dispatchEvent(new Event(storageChanged));
    return false;
  }
  return true;
}
