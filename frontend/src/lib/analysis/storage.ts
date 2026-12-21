import { useEffect, useSyncExternalStore } from "react";
import type { AnalysisComputed, AnalysisRecord, DetectionResult, GeoTiffAnalysis } from "./types";
import type { ElectricityCosts, MonthlyElectricityCosts } from "./electricity-savings";
import type { PvgisResults } from "./pvgis";
import { defaultSettings, pvgisMountKey, readSettings, type AnalysisSettings } from "./settings";

// Analysis history, region details and computed values live in PostgreSQL behind the API.
// The browser keeps only the upload waiting for detection and the user's settings.
const pendingKey = "solar_pending_geotiff";
const storageChanged = "solar-storage-changed";

type HistoryState = {
  status: "idle" | "loading" | "ready" | "error";
  records: AnalysisRecord[];
  error: string;
  /** A finished analysis the database could not store, kept only until the page is reloaded. */
  unsaved: AnalysisRecord | null;
  version: number;
};

const state: HistoryState = { status: "idle", records: [], error: "", unsaved: null, version: 0 };

function changed() {
  state.version += 1;
  window.dispatchEvent(new Event(storageChanged));
}

function subscribeToStorage(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(storageChanged, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(storageChanged, listener);
  };
}

function storageSnapshot() {
  if (state.status === "idle" || state.status === "loading") return "";
  try {
    return JSON.stringify([state.version, localStorage.getItem(pendingKey), localStorage.getItem("solar_settings")]);
  } catch {
    return String(state.version);
  }
}

async function historyRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/solar/analyses${path}`, { cache: "no-store", ...init });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail;
    throw new Error(typeof detail === "string" ? detail : "เชื่อมต่อฐานข้อมูลประวัติไม่ได้");
  }
  return data as T;
}

export function loadHistory() {
  if (state.status === "loading") return;
  state.status = "loading";
  historyRequest<{ analyses: AnalysisRecord[] }>("?limit=100")
    .then(({ analyses }) => {
      state.records = analyses.filter((item) => item?.metadata?.saved_filename && item?.detection?.filename);
      state.status = "ready";
      state.error = "";
    })
    .catch((error: unknown) => {
      state.status = "error";
      state.error = error instanceof Error ? error.message : "เชื่อมต่อฐานข้อมูลประวัติไม่ได้";
    })
    .finally(changed);
}

/** True once the history has been read from the database, or failed to load. */
export function useStorageReady() {
  useEffect(() => {
    if (state.status === "idle") loadHistory();
  }, []);
  return useSyncExternalStore(subscribeToStorage, storageSnapshot, () => "") !== "";
}

export function historyError() {
  return state.status === "error" ? state.error : "";
}

export function readHistory(): AnalysisRecord[] {
  return state.records;
}

function recordFor(resultImage: string) {
  return [state.unsaved, ...state.records].find((record) => record?.detection.result_image === resultImage) ?? null;
}

function computedFor(resultImage: string): AnalysisComputed {
  return recordFor(resultImage)?.computed ?? {};
}

/** Updates a record's computed values in memory at once, then stores them in the database. */
function updateComputed(resultImage: string, values: AnalysisComputed) {
  const record = recordFor(resultImage);
  if (!record) return;
  record.computed = { ...record.computed, ...values };
  changed();
  if (record === state.unsaved) return;
  historyRequest(`/${encodeURIComponent(record.id)}/computed`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  }).catch(() => {
    state.error = "บันทึกการเปลี่ยนแปลงลงฐานข้อมูลไม่สำเร็จ";
    changed();
  });
}

export function readPvgis(resultImage: string, settings: AnalysisSettings = readSettings()): PvgisResults {
  const saved = computedFor(resultImage).pvgis;
  if (!saved) return { regions: {} };
  // Only combine results calculated with the current settings. Results saved before
  // settings existed used the defaults with the recommended angle.
  const mount = pvgisMountKey(settings);
  const legacyMount = pvgisMountKey(defaultSettings);
  const regions = Object.fromEntries(Object.entries(saved.regions).filter(([, run]) => (run.settings.mount
    ?? (Number.isFinite(run.estimate.recommendedInclination) ? legacyMount : null)) === mount));
  return { ...saved, regions };
}

export function writePvgis(resultImage: string, update: (current: PvgisResults) => PvgisResults) {
  updateComputed(resultImage, { pvgis: update(computedFor(resultImage).pvgis ?? { regions: {} }) });
}

/** Region ids the user marked as not being solar panels. */
export function readExcluded(resultImage: string): number[] {
  const ids = computedFor(resultImage).excluded_region_ids;
  return Array.isArray(ids) ? ids.filter((id) => Number.isInteger(id)) : [];
}

export function writeExcluded(resultImage: string, ids: number[]) {
  updateComputed(resultImage, { excluded_region_ids: [...new Set(ids)].sort((a, b) => a - b) });
}

export function readElectricityCosts(resultImage: string): MonthlyElectricityCosts {
  return computedFor(resultImage).electricity_costs ?? {};
}

export function saveElectricityCosts(resultImage: string, month: number, costs: ElectricityCosts) {
  updateComputed(resultImage, { electricity_costs: { ...readElectricityCosts(resultImage), [month]: costs } });
}

/** Runs the OSM building filter again for a stored analysis and replaces it in the history. */
export async function rerunOsmFilter(id: string) {
  const updated = await historyRequest<AnalysisRecord>(`/${encodeURIComponent(id)}/osm-filter`, { method: "POST" });
  state.records = state.records.map((record) => record.id === id ? { ...updated, computed: { ...record.computed, ...updated.computed } } : record);
  changed();
  return updated;
}

export async function deleteAnalysis(id: string) {
  if (state.unsaved?.id === id) {
    state.unsaved = null;
  } else {
    await historyRequest(`/${encodeURIComponent(id)}`, { method: "DELETE" });
    state.records = state.records.filter((record) => record.id !== id);
  }
  changed();
}

export async function clearHistory() {
  await historyRequest("", { method: "DELETE" });
  state.records = [];
  state.unsaved = null;
  changed();
}

export function readLatest(): AnalysisRecord | null {
  const [saved] = state.records;
  const unsaved = state.unsaved;
  if (!unsaved) return saved ?? null;
  if (!saved) return unsaved;
  return (unsaved.analyzed_at ?? "") >= (saved.analyzed_at ?? "") ? unsaved : saved;
}

export function readAnalysis(id: string | null) {
  if (!id) return readLatest();
  return state.unsaved?.id === id ? state.unsaved : state.records.find((entry) => entry.id === id) ?? null;
}

function readStoredPending(): GeoTiffAnalysis | null {
  try {
    const value = localStorage.getItem(pendingKey);
    return value ? JSON.parse(value) as GeoTiffAnalysis : null;
  } catch {
    return null;
  }
}

export function readPending(): GeoTiffAnalysis | null {
  const pending = readStoredPending();
  return pending?.saved_filename === readLatest()?.metadata.saved_filename ? null : pending;
}

export function writePending(metadata: GeoTiffAnalysis) {
  localStorage.setItem(pendingKey, JSON.stringify(metadata));
  changed();
}

/** Adds a finished analysis to the history. Returns false when the database could not store it. */
export function saveCompleted(metadata: GeoTiffAnalysis, detection: DetectionResult) {
  const saved = Boolean(detection.history_saved && detection.analysis_id);
  const record: AnalysisRecord = {
    id: detection.analysis_id
      ?? (typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`),
    analyzed_at: detection.analyzed_at ?? new Date().toISOString(),
    metadata,
    detection,
    computed: {},
  };
  if (saved) {
    state.records = [record, ...state.records.filter(({ id }) => id !== record.id)];
    state.unsaved = null;
  } else {
    state.unsaved = record;
  }
  try {
    if (readStoredPending()?.saved_filename === metadata.saved_filename) localStorage.removeItem(pendingKey);
  } catch {
    // The pending upload is only a convenience; the result is already in memory.
  }
  changed();
  return saved;
}
