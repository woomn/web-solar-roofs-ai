import type { PvgisEstimate } from "./pvgis";

export type ElectricityCosts = {
  unitRate: number | null;
  selfUsePercent: number | null;
  billBefore: number | null;
  billAfter: number | null;
};

export type MonthlyElectricityCosts = Partial<Record<number, ElectricityCosts>>;

export const blankCosts: ElectricityCosts = { unitRate: null, selfUsePercent: null, billBefore: null, billAfter: null };

const roundBaht = (value: number) => Number.isFinite(value) ? Number(value.toFixed(2)) : null;

export function electricitySavings(costs: ElectricityCosts, monthlyKwh: number | undefined, complete: boolean) {
  const { unitRate, selfUsePercent, billBefore, billAfter } = costs;
  const estimated = monthlyKwh != null && unitRate != null && selfUsePercent != null
    ? roundBaht(monthlyKwh * (selfUsePercent / 100) * unitRate)
    : null;
  const actual = billBefore != null && billAfter != null ? roundBaht(billBefore - billAfter) : null;
  const difference = complete && estimated != null && actual != null ? roundBaht(actual - estimated) : null;
  return { estimated, actual, difference };
}


export function savingsByMonth(costsByMonth: MonthlyElectricityCosts, production?: PvgisEstimate["monthly"], fallback?: ElectricityCosts) {
  const energyByMonth = new Map(production?.map(({ month, kwh }) => [month, kwh]));
  const months = Array.from({ length: 12 }, (_, index) => index + 1);
  const hasEstimateInputs = (costs: ElectricityCosts | undefined): costs is ElectricityCosts =>
    costs?.unitRate != null && costs.selfUsePercent != null;
  const referenceMonth = months.find((month) => hasEstimateInputs(costsByMonth[month]));
  const reference = referenceMonth === undefined ? (hasEstimateInputs(fallback) ? fallback : undefined) : costsByMonth[referenceMonth];

  const values = months.map((month) => {
    const saved = costsByMonth[month] ?? blankCosts;
    const estimateInputs = hasEstimateInputs(saved) ? saved : reference;
    const { estimated, actual } = electricitySavings({
      ...saved,
      unitRate: estimateInputs?.unitRate ?? null,
      selfUsePercent: estimateInputs?.selfUsePercent ?? null,
    }, energyByMonth.get(month), false);
    return { month, estimated, actual };
  });
  const summarize = (key: "estimated" | "actual") => {
    const amounts = values.flatMap((entry) => entry[key] === null ? [] : [entry[key]]);
    return {
      count: amounts.length,
      total: amounts.length ? roundBaht(amounts.reduce((sum, value) => sum + value, 0)) : null,
    };
  };
  return { values, referenceMonth, estimate: summarize("estimated"), bills: summarize("actual") };
}
