import UIcon from "@/components/ui/uicon";

import type { RegionControls } from "@/components/analysis/detection-image-viewer";
import InvestmentSummary from "@/components/analysis/investment-summary";
import MonthlyEnergyRegions from "@/components/analysis/monthly-energy-regions";
import PvgisSeasonalChart from "@/components/analysis/pvgis-seasonal-chart";
import DetailPanel from "@/components/ui/detail-panel";
import { pvgisTotals } from "@/lib/analysis/pvgis";
import { formatKwh } from "@/lib/analysis/formatters";
import type { AnalysisView } from "@/lib/analysis/view";

export default function EnergyEstimatePanel({ view, ...regionControls }: RegionControls & { view: AnalysisView }) {
  const { production: estimate, totals, settings } = view;
  // The yearly total is already the headline figure under the image.
  const energy = pvgisTotals(estimate ?? undefined).filter(({ period }) => period !== "ปี");
  const energySummary = estimate
    ? `${formatKwh(estimate.yearlyKwh)} kWh/ปี · ${estimate.count} / ${totals.count} บริเวณ`
    : "คำนวณผลผลิตตามพิกัดด้วย PVGIS";
  const measurements = [
    {
      label: "พื้นที่ที่นับรวม",
      formula: "ผลรวมพื้นที่ของบริเวณที่นับรวม คิดบนระบบพิกัดรักษาพื้นที่",
    },
    {
      label: "กำลังติดตั้งโดยประมาณ",
      formula: `พื้นที่ที่นับรวม ÷ ${settings.areaPerKwp} ตร.ม./kWp (แก้ได้ในหน้าตั้งค่า)`,
    },
  ];

  return (
    <DetailPanel title="พื้นที่ ประมาณการพลังงาน และความคุ้มค่า" description={energySummary} icon="bolt">
      <div className="space-y-4">
        {energy.length > 0 && <section className="rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-4 sm:p-5">
          <div>
            <h3 className="font-semibold text-[var(--ink)]">พลังงานเฉลี่ยจาก PVGIS</h3>
          </div>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {energy.map(({ period, label, kwh }) => (
                <li key={period} className="min-w-0 rounded-lg border border-[var(--line)] bg-white p-3 sm:p-4">
                  <p className="text-sm font-semibold text-[var(--accent)]">{label}</p>
                  <p className="my-1 flex flex-wrap items-baseline gap-x-1.5 text-[var(--ink)]">
                    <span className="min-w-0 break-words text-2xl font-bold tabular-nums lg:text-3xl">{formatKwh(kwh)}</span>
                    <span className="text-base font-medium text-[var(--muted)]">kWh</span>
                  </p>
                </li>
            ))}
          </ul>
        </section>}
        <InvestmentSummary view={view} />
        <PvgisSeasonalChart view={view} />
        <MonthlyEnergyRegions estimates={view.pvgis.regions} {...regionControls} locations={view.included} />

        <details className="group/method rounded-xl border border-slate-200">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-2 text-sm font-semibold text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[var(--accent)] [&::-webkit-details-marker]:hidden">
            วิธีคำนวณพื้นที่และกำลังติดตั้ง
            <UIcon name="angle-down" className="text-slate-600 group-open/method:rotate-180" />
          </summary>
          <dl className="space-y-2 border-t border-slate-100 px-4 py-3 text-sm">
            {measurements.map(({ label, formula }) => (
              <div key={label} className="grid gap-0.5 sm:grid-cols-[minmax(10rem,1fr)_2fr] sm:gap-4">
                <dt className="font-medium text-slate-800">{label}</dt>
                <dd className="text-slate-600">{formula}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </DetailPanel>
  );
}
