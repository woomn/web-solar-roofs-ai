import { solarRequest } from "./api";
import type { PvgisEstimate } from "./pvgis";
import { pvgisMountKey, type AnalysisSettings } from "./settings";
import { readPvgis, writePvgis } from "./storage";
import type { DetectedLocation } from "./types";

const running = new Map<string, Promise<number>>();

export function regionCapacity({ latitude, longitude, area_m2 }: DetectedLocation, areaPerKwp: number) {
  const capacity = area_m2 / areaPerKwp;
  if (typeof latitude !== "number" || !Number.isFinite(latitude) || Math.abs(latitude) > 90
    || typeof longitude !== "number" || !Number.isFinite(longitude) || Math.abs(longitude) > 180
    || !Number.isFinite(capacity) || capacity < 0.01) return null;
  return capacity;
}

export function runPvgis(resultImage: string, locations: DetectedLocation[], settings: AnalysisSettings) {
  const key = `${resultImage}|${pvgisMountKey(settings)}`;
  const existing = running.get(key);
  if (existing) return existing;

  const request = calculateProduction(resultImage, locations, settings).finally(() => running.delete(key));
  running.set(key, request);
  return request;
}

async function calculateProduction(resultImage: string, locations: DetectedLocation[], settings: AnalysisSettings) {
  const saved = readPvgis(resultImage, settings);
  const mount = pvgisMountKey(settings);
  const targets = locations.flatMap((location) => {
    const capacity = regionCapacity(location, settings.areaPerKwp);
    return capacity === null || saved.regions[location.region_id] ? [] : [{ location, capacity }];
  });

  let failures = 0;
  // A small batch keeps the report responsive without sending every region at once.
  for (let index = 0; index < targets.length; index += 2) {
    const rows = await Promise.allSettled(targets.slice(index, index + 2).map(async ({ location, capacity }) => {
      const regionSettings = {
        aspect: String(settings.aspect), loss: String(settings.loss),
        lat: String(location.latitude), lon: String(location.longitude), peakpower: String(capacity),
        ...(settings.tiltMode === "fixed" ? { angle: String(settings.tilt) } : {}),
      };
      const query = new URLSearchParams(settings.tiltMode === "fixed" ? regionSettings : { ...regionSettings, optimalinclination: "1" });
      const estimate = await solarRequest<PvgisEstimate>(`pvgis?${query}`);
      return [location.region_id, { settings: { ...regionSettings, mount }, estimate }] as const;
    }));
    const completed = rows.flatMap((row) => row.status === "fulfilled" ? [row.value] : []);
    failures += rows.length - completed.length;
    if (completed.length) {
      writePvgis(resultImage, (current) => ({
        ...current, regions: { ...current.regions, ...Object.fromEntries(completed) },
      }));
    }
  }
  return failures;
}
