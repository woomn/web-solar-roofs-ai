import { useState } from "react";
import type { savingsByMonth } from "@/lib/analysis/electricity-savings";
import { formatNumber } from "@/lib/analysis/formatters";
import { pvgisMonths } from "@/lib/analysis/pvgis";

const axisNumber = new Intl.NumberFormat("th-TH", { notation: "compact", maximumFractionDigits: 1 });
const compactBaht = new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB", notation: "compact", maximumFractionDigits: 1 });
const series = [
  { key: "estimated", label: "ค่าประมาณ", color: "bg-[var(--accent)]", textColor: "text-[var(--accent)]" },
  { key: "actual", label: "บิลจริง", color: "bg-slate-600", textColor: "text-slate-700" },
] as const;

type ChartGroup = { label: string; estimated: number | null; actual: number | null };

function SavingsColumns({ groups, monthly = false }: { groups: ChartGroup[]; monthly?: boolean }) {
  const amounts = groups.flatMap(({ estimated, actual }) => [estimated, actual])
    .filter((value): value is number => value != null);
  const minimum = Math.min(0, ...amounts);
  const maximum = Math.max(0, ...amounts);
  const range = maximum - minimum || 1;
  const floor = minimum < 0 ? minimum - range * 0.14 : 0;
  const ceiling = maximum + range * 0.14;
  const percent = (value: number) => (value - floor) / (ceiling - floor) * 100;
  const ticks = [...new Set([minimum, 0, maximum])];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--muted)]">
        {series.map(({ key, label, color }) => (
          <span key={key} className="inline-flex items-center gap-2">
            <span aria-hidden="true" className={`size-2.5 rounded-sm ${color}`} />{label}
          </span>
        ))}
      </div>
      {monthly && <p className="text-xs text-[var(--muted)] lg:hidden">เลื่อนกราฟไปทางขวาเพื่อดูครบ 12 เดือน</p>}
      <div
        className={`overflow-x-auto rounded-md ${monthly ? "" : "max-w-xl"}`}
        tabIndex={monthly ? 0 : undefined}
        role={monthly ? "region" : undefined}
        aria-label={monthly ? "กราฟแท่งค่าประหยัด 12 เดือน" : undefined}
      >
        <div className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 px-1 pt-3 ${monthly ? "min-w-[69rem]" : ""}`}>
          <div aria-hidden="true" className="relative col-start-1 row-start-1 h-36 min-w-10 sm:h-44">
            {ticks.map((value) => (
              <span key={value} className="absolute right-0 translate-y-1/2 text-xs tabular-nums text-[var(--muted)]" style={{ bottom: `${percent(value)}%` }}>
                {axisNumber.format(value)}
              </span>
            ))}
          </div>
          <div aria-hidden="true" className="relative col-start-2 row-start-1 h-36 sm:h-44">
            {ticks.map((value) => (
              <span key={value} className={`absolute inset-x-0 border-t ${value === 0 ? "border-slate-500" : "border-dashed border-[var(--line)]"}`} style={{ bottom: `${percent(value)}%` }} />
            ))}
          </div>
          <ul
            className="relative col-start-2 row-start-1 grid gap-2"
            style={{ gridTemplateColumns: `repeat(${groups.length}, minmax(0, 1fr))` }}
          >
            {groups.map((group) => (
              <li key={group.label} className="min-w-0">
                <div aria-hidden="true" className={`mx-auto grid h-36 grid-cols-2 gap-1.5 sm:h-44 ${monthly ? "w-4/5 max-w-20" : "w-3/4 max-w-52 sm:gap-4"}`}>
                  {series.map(({ key, label, color, textColor }) => {
                    const value = group[key];
                    return (
                      <div key={key} className="relative">
                        {value != null && value !== 0 && (
                          <span
                            title={`${label} ${formatNumber(value)} บาท`}
                            className={`absolute inset-x-0 ${value > 0 ? "rounded-t" : "rounded-b"} ${color}`}
                            style={{ bottom: `${percent(Math.min(0, value))}%`, height: `${Math.abs(percent(value) - percent(0))}%` }}
                          />
                        )}
                        {value != null && (
                          <span
                            className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-sm bg-white/90 px-0.5 text-[10px] font-semibold tabular-nums ${value < 0 ? "translate-y-full pt-0.5" : "-translate-y-0.5"} ${textColor}`}
                            style={{ bottom: `${percent(value)}%` }}
                          >
                            {monthly ? compactBaht.format(value) : `฿${formatNumber(value)}`}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-2 text-center">
                  <p className="text-sm font-semibold">{group.label}</p>
                  {series.map(({ key, label, textColor }) => (
                    <p key={key} className={`text-xs font-medium tabular-nums ${textColor}`}>
                      <span className={monthly ? "sr-only" : undefined}>{label} </span>
                      {group[key] == null ? "—" : `${formatNumber(group[key])} บาท`}
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export default function SavingsCharts({ summary, completeProduction }: {
  summary: ReturnType<typeof savingsByMonth>;
  completeProduction: boolean;
}) {
  const [quarter, setQuarter] = useState("all");
  const { values, referenceMonth, estimate, bills } = summary;
  const displayedMonths = quarter === "all" ? values : values.slice(Number(quarter), Number(quarter) + 3);
  const showYearActual = bills.count === 12;
  const annualActual = showYearActual ? bills.total : null;
  const annualEstimate = completeProduction && estimate.count === 12 ? estimate.total : null;
  const annualDifference = annualActual != null && annualEstimate != null
    ? Number((annualActual - annualEstimate).toFixed(2))
    : null;

  return (
    <div className="space-y-4 border-t border-[var(--line)] pt-4">
      <figure id="electricity-monthly" className="scroll-mt-4 space-y-3 rounded-xl border border-[var(--line)] p-4" aria-label="กราฟค่าประหยัดรายเดือน">
        <figcaption>
          <h3 className="font-semibold">ค่าประหยัดรายเดือน (บาท)</h3>
          {referenceMonth !== undefined && (
            <p className="mt-1 text-xs text-[var(--muted)]">
              เดือนที่ยังไม่ได้ตั้งค่าประมาณ ใช้ค่าไฟและสัดส่วนใช้เองของเดือน {pvgisMonths[referenceMonth - 1]}
            </p>
          )}
          {!completeProduction && estimate.count > 0 && (
            <p className="mt-1 text-xs text-[var(--muted)]">ค่าประมาณรวมเฉพาะบริเวณที่ PVGIS คำนวณเสร็จแล้ว</p>
          )}
        </figcaption>
        {estimate.count || bills.count ? (
          <>
            <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
              ช่วงเดือนในกราฟ
              <select className="min-h-10 rounded-lg border border-[var(--line)] bg-white px-3 text-base" value={quarter} onChange={(event) => setQuarter(event.target.value)}>
                <option value="all">ครบ 12 เดือน</option>
                {[0, 3, 6, 9].map((offset) => <option value={offset} key={offset}>{pvgisMonths[offset]}–{pvgisMonths[offset + 2]}</option>)}
              </select>
            </label>
            <SavingsColumns
              monthly={quarter === "all"}
              groups={displayedMonths.map(({ month, estimated, actual }) => ({ label: pvgisMonths[month - 1], estimated, actual }))}
            />
          </>
        ) : <p className="text-sm text-[var(--muted)]">กรอกและบันทึกตัวเลขด้านบนเพื่อดูกราฟรายเดือน</p>}
      </figure>

      <figure id="electricity-yearly" className="scroll-mt-4 space-y-3 rounded-xl border border-[var(--line)] p-4" aria-label="กราฟค่าประหยัดรายปี">
        <figcaption>
          <h3 className="font-semibold">ค่าประหยัดทั้งปี (บาท)</h3>
          <p className="mt-1 text-xs text-[var(--muted)]">รวมเดือน ม.ค.–ธ.ค. · มีบิลจริงแล้ว {bills.count}/12 เดือน</p>
        </figcaption>
        {(annualEstimate != null || annualActual != null) && (
          <SavingsColumns groups={[{ label: "รวมทั้งปี", estimated: annualEstimate, actual: annualActual }]} />
        )}
        {annualDifference != null && (
          <p className="rounded-lg bg-[var(--wash)] px-3 py-2 text-sm font-semibold text-[var(--navy)]">
            {annualDifference === 0 ? "ค่าประหยัดจริงทั้งปีเท่ากับค่าประมาณ"
              : `ทั้งปีประหยัด${annualDifference > 0 ? "มากกว่า" : "น้อยกว่า"}ค่าประมาณ ${formatNumber(Math.abs(annualDifference))} บาท`}
          </p>
        )}
        {annualEstimate == null && (
          <p className="text-xs text-[var(--muted)]">ค่าประมาณทั้งปีจะแสดงเมื่อมีผล PVGIS ครบและตั้งค่าประมาณแล้ว</p>
        )}
        {!showYearActual && (
          <p className="text-xs text-[var(--muted)]">
            {bills.total == null ? "บิลจริงทั้งปีจะแสดงเมื่อบันทึกบิลครบ 12 เดือน"
              : `ส่วนต่างบิลที่บันทึกแล้ว ${formatNumber(bills.total)} บาท จาก ${bills.count} เดือน`}
          </p>
        )}
      </figure>
    </div>
  );
}
