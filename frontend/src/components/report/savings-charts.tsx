import type { savingsByMonth } from "@/lib/analysis/electricity-savings";
import { formatBaht } from "@/lib/analysis/formatters";
import { pvgisMonths } from "@/lib/analysis/pvgis";

const compactNumber = new Intl.NumberFormat("th-TH", { notation: "compact", maximumFractionDigits: 1 });
const shortNumber = new Intl.NumberFormat("th-TH", { notation: "compact", maximumFractionDigits: 0 });
const compact = (value: number) => (Math.abs(value) < 10_000 ? compactNumber : shortNumber).format(value);
const series = [
  { key: "estimated", label: "คาดว่าลดได้", color: "bg-[var(--accent)]" },
  { key: "actual", label: "ลดได้จริงจากบิล", color: "bg-emerald-600" },
] as const;

/** Expected and billed savings for each month, side by side. */
export default function SavingsChart({ values }: { values: ReturnType<typeof savingsByMonth>["values"] }) {
  const hasActual = values.some(({ actual }) => actual !== null);
  const shown = hasActual ? series : series.slice(0, 1);
  // Headroom keeps the tallest bar's label inside the chart.
  const maximum = 1.15 * Math.max(1, ...values.flatMap(({ estimated, actual }) => [estimated ?? 0, actual ?? 0]));

  return (
    <figure className="space-y-3 rounded-xl border border-[var(--line)] p-4" aria-label="กราฟค่าไฟที่ลดได้รายเดือน">
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">ค่าไฟที่ลดได้แต่ละเดือน (บาท)</h3>
        <span className="flex flex-wrap gap-4 text-xs text-[var(--muted)]">
          {shown.map(({ key, label, color }) => (
            <span key={key} className="inline-flex items-center gap-2"><span aria-hidden="true" className={`size-2.5 rounded-sm ${color}`} />{label}</span>
          ))}
        </span>
      </figcaption>
      <div className="overflow-x-auto">
        <ul className={`grid grid-cols-12 items-end gap-1.5 pt-4 ${hasActual ? "min-w-[60rem]" : "min-w-[44rem]"}`}>
          {values.map(({ month, estimated, actual }) => (
            <li key={month} className="grid gap-1 text-center">
              <div className="flex h-40 items-end justify-center gap-1">
                {shown.map(({ key, label, color }) => {
                  const value = key === "estimated" ? estimated : actual;
                  if (key === "actual" && value === null) return null;
                  const height = value !== null && value > 0 ? value / maximum * 100 : 0;
                  return (
                    <div key={key} className="relative flex h-full w-full max-w-9 items-end">
                      {value !== null && (
                        <span className="absolute inset-x-0 -translate-y-full whitespace-nowrap text-xs font-semibold tabular-nums text-slate-700" style={{ bottom: `${height}%` }}>
                          {compact(value)}
                        </span>
                      )}
                      <span title={value === null ? undefined : `${label} ${formatBaht(value)} บาท`} className={`w-full rounded-t ${color}`} style={{ height: `${height}%` }} />
                    </div>
                  );
                })}
              </div>
              <span className="text-xs font-semibold">{pvgisMonths[month - 1]}</span>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}
