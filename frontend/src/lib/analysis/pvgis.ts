import type { DetectedLocation } from "./types";

export const pvgisFields = [
  { key: "lat", label: "ละติจูด", min: -90, max: 90 },
  { key: "lon", label: "ลองจิจูด", min: -180, max: 180 },
  { key: "peakpower", label: "กำลังติดตั้ง (kWp)", min: 0.01, max: undefined },
  { key: "angle", label: "มุมเอียงจากแนวราบ (°)", min: 0, max: 90 },
  { key: "aspect", label: "ทิศทางแผง (°)", min: -180, max: 180 },
  { key: "loss", label: "การสูญเสียของระบบ (%)", min: 0, max: 100 },
] as const;

export type PvgisEstimate = {
  monthly: { month: number; kwh: number }[];
  dailyKwh: number;
  averageMonthlyKwh: number;
  yearlyKwh: number;
  recommendedInclination?: number;
  period: { from: number; to: number } | null;
  database: string | null;
};

type PvgisField = (typeof pvgisFields)[number]["key"];
export type PvgisSettings = Record<Exclude<PvgisField, "angle">, string> & { angle?: string };
/** `mount` names the settings used (see pvgisMountKey); results from older versions have none. */
export type PvgisRun = { settings: PvgisSettings & { mount?: string }; estimate: PvgisEstimate };
export type PvgisResults = { site?: PvgisRun; regions: Record<number, PvgisRun> };

export const defaultMount = { aspect: "0", loss: "14" };
export const pvgisMonths = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

export function regionalProduction(locations: DetectedLocation[], regions: PvgisResults["regions"]) {
  const estimates = locations.flatMap(({ region_id }) => {
    const estimate = regions[region_id]?.estimate;
    return estimate ? [estimate] : [];
  });
  if (!estimates.length) return null;

  const firstPeriod = estimates[0].period;
  const samePeriod = estimates.every(({ period }) => period?.from === firstPeriod?.from && period?.to === firstPeriod?.to);
  const databases = [...new Set(estimates.flatMap(({ database }) => database ? [database] : []))];
  const monthly = pvgisMonths.map((_, index) => ({
    month: index + 1,
    kwh: estimates.reduce((total, estimate) => total + estimate.monthly[index].kwh, 0),
  }));
  return {
    count: estimates.length,
    monthly,
    dailyKwh: estimates.reduce((total, estimate) => total + estimate.dailyKwh, 0),
    averageMonthlyKwh: estimates.reduce((total, estimate) => total + estimate.averageMonthlyKwh, 0),
    yearlyKwh: estimates.reduce((total, estimate) => total + estimate.yearlyKwh, 0),
    period: samePeriod ? firstPeriod : null,
    database: databases.length ? databases.join(" / ") : null,
  };
}

export function pvgisTotals(estimate: PvgisEstimate | undefined) {
  if (!estimate) return [];
  return [
    { period: "วัน", label: "เฉลี่ยต่อวัน", kwh: estimate.dailyKwh },
    { period: "เดือน", label: "เฉลี่ยต่อเดือน", kwh: estimate.averageMonthlyKwh },
    { period: "ปี", label: "ต่อปี", kwh: estimate.yearlyKwh },
  ];
}
