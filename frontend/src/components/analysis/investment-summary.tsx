import Link from "next/link";
import { formatBaht, formatNumber } from "@/lib/analysis/formatters";
import { regionCapacity } from "@/lib/analysis/pvgis-run";
import { investment, panelLifetimeYears, type AnalysisView } from "@/lib/analysis/view";

/** Payback and CO2 from the reviewed regions, using the editable assumptions in Settings. */
export default function InvestmentSummary({ view }: { view: AnalysisView }) {
  const { production, totals, settings } = view;
  if (!production || totals.capacityKwp <= 0) return null;
  // Price only the capacity whose output PVGIS has returned, so cost and savings match.
  const calculatedKwp = view.included.reduce((sum, location) =>
    sum + (view.pvgis.regions[location.region_id] ? regionCapacity(location, settings.areaPerKwp) ?? 0 : 0), 0);
  const result = investment(calculatedKwp, production.yearlyKwh, settings);
  const partial = production.count < view.included.filter((location) => regionCapacity(location, settings.areaPerKwp) !== null).length;
  const items = [
    ["เงินลงทุนโดยประมาณ", `${formatBaht(result.costBaht)} บาท`, `${formatNumber(calculatedKwp, 1)} kWp × ${formatBaht(settings.installCostPerKwp)} บาท/kWp`],
    ["ค่าไฟที่ประหยัดได้ต่อปี", `${formatBaht(result.yearlySavingBaht)} บาท`, `ใช้เอง ${settings.selfUsePercent}% × ${formatNumber(settings.unitRate)} บาท/หน่วย`],
    ["ระยะคืนทุน", result.paybackYears === null ? "—" : `${formatNumber(result.paybackYears, 1)} ปี`, `ผลตอบแทนสุทธิ ${panelLifetimeYears} ปี ≈ ${formatBaht(result.lifetimeNetBaht)} บาท`],
    ["ลดการปล่อย CO₂ ต่อปี", `${formatNumber(result.yearlyCo2Tonnes, 1)} ตัน`, `${settings.co2PerKwh} kgCO₂e ต่อหน่วยไฟฟ้า`],
  ] as const;

  return (
    <section aria-labelledby="investment-title" className="rounded-xl border border-[var(--line)] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="investment-title" className="font-semibold text-[var(--ink)]">ความคุ้มค่าโดยประมาณ</h3>
        <Link href="/settings" className="text-sm font-semibold text-[var(--accent)] underline underline-offset-2">ปรับราคา ค่าไฟ และสมมติฐาน</Link>
      </div>
      {partial && <p className="mt-1 text-xs text-[var(--muted)]">คิดจาก {production.count} บริเวณที่ PVGIS คำนวณเสร็จแล้ว ตัวเลขจะอัปเดตเมื่อคำนวณครบ</p>}
      <dl className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {items.map(([label, value, note]) => (
          <div key={label} className="min-w-0 rounded-lg bg-[var(--canvas)] p-3">
            <dt className="text-sm text-[var(--muted)]">{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-[var(--navy)]">{value}</dd>
            <dd className="text-xs leading-5 text-[var(--muted)]">{note}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs leading-5 text-[var(--muted)]">ไม่รวมรายได้จากการขายไฟส่วนเกิน ค่าบำรุงรักษา และการเสื่อมของแผง ใช้เพื่อประเมินเบื้องต้นเท่านั้น</p>
    </section>
  );
}
