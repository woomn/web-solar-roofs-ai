import { formatKwh, formatNumber } from "@/lib/analysis/formatters";
import type { AnalysisView } from "@/lib/analysis/view";

/** The numbers people come for: system size and yearly energy first, the figures behind them second. */
export default function KeyFigures({ view, className = "" }: { view: AnalysisView; className?: string }) {
  const { totals, production, allLocations, legacy } = view;
  const calculated = production?.count ?? 0;
  const energyNote = totals.count === 0 ? "ยังไม่มีบริเวณที่นับรวม"
    : !production ? "รอผลคำนวณจาก PVGIS"
      : calculated < totals.count ? `คำนวณแล้ว ${calculated} จาก ${totals.count} บริเวณ` : "ประมาณการจาก PVGIS";
  const details = [
    ["นับรวม", legacy ? formatNumber(totals.count, 0) : `${formatNumber(totals.count, 0)} จาก ${formatNumber(allLocations.length, 0)}`, "บริเวณ"],
    ["พื้นที่แผง", formatNumber(totals.areaM2, 1), "ตร.ม."],
    ["คะแนนโมเดลเฉลี่ย", totals.averageConfidence === null ? "—" : `${formatNumber(totals.averageConfidence, 0)}%`, ""],
  ];

  return (
    <dl className={`grid gap-x-10 gap-y-6 bg-[var(--navy)] px-4 py-5 text-white sm:grid-cols-2 sm:px-6 sm:py-6 lg:grid-cols-[auto_auto_minmax(0,1fr)] lg:gap-x-14 ${className}`}>
      <div>
        <dt className="font-medium text-[var(--highlight)]">พลังงานที่ผลิตได้ต่อปี</dt>
        <dd className="mt-1 whitespace-nowrap text-[var(--sun)]">
          <span className="key-figure">{production ? formatKwh(production.yearlyKwh) : "—"}</span> <span className="text-xl font-semibold">kWh</span>
        </dd>
        <dd className="mt-1 text-sm text-[var(--highlight)]">{energyNote}</dd>
      </div>
      <div>
        <dt className="font-medium text-[var(--highlight)]">ขนาดระบบโซลาร์</dt>
        <dd className="mt-1 whitespace-nowrap">
          <span className="key-figure">{formatNumber(totals.capacityKwp, 1)}</span> <span className="text-xl font-semibold">kWp</span>
        </dd>
        <dd className="mt-1 text-sm text-[var(--highlight)]">ประมาณจากพื้นที่แผง</dd>
      </div>
      <div className="grid content-center gap-2 border-t border-white/20 pt-4 sm:col-span-2 lg:col-span-1 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
        {details.map(([label, value, unit]) => (
          <div key={label} className="flex items-baseline justify-between gap-4">
            <dt className="text-[var(--highlight)]">{label}</dt>
            <dd className="whitespace-nowrap text-lg font-semibold tabular-nums">{value} {unit && <span className="text-base font-normal">{unit}</span>}</dd>
          </div>
        ))}
      </div>
    </dl>
  );
}
