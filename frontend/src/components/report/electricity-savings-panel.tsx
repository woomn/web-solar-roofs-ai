"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import SavingsChart from "@/components/report/savings-charts";
import { blankCosts, savingsByMonth, type ElectricityCosts, type MonthlyElectricityCosts } from "@/lib/analysis/electricity-savings";
import { formatBaht, formatKwh, formatNumber } from "@/lib/analysis/formatters";
import type { PvgisEstimate } from "@/lib/analysis/pvgis";
import { readSettings } from "@/lib/analysis/settings";
import { readElectricityCosts, writeElectricityCosts } from "@/lib/analysis/storage";

const inputClass = "min-h-11 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-base tabular-nums";
const monthFormatter = new Intl.DateTimeFormat("th-TH", { month: "long", timeZone: "UTC" });
const monthNames = Array.from({ length: 12 }, (_, index) => monthFormatter.format(new Date(Date.UTC(2000, index, 1))));
const months = Array.from({ length: 12 }, (_, index) => index + 1);

type Rates = { unitRate: string; selfUsePercent: string };
type Bills = Record<number, { billBefore: string; billAfter: string }>;

const text = (value: number | null | undefined) => value == null ? "" : String(value);
const parse = (value: string) => {
  if (value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
};

/** Monthly savings in three steps: what the roof should save, the figures behind it, then real bills to check it. */
export default function ElectricitySavingsPanel({ resultImage, months: production, calculatedCount, detectedRegionCount }: {
  resultImage: string;
  months?: PvgisEstimate["monthly"];
  calculatedCount: number;
  detectedRegionCount: number;
}) {
  const section = useRef<HTMLElement>(null);
  const settings = readSettings();
  const [saved, setSaved] = useState<MonthlyElectricityCosts>(() => readElectricityCosts(resultImage));
  const reference = savingsByMonth(saved, production).referenceMonth;
  const savedRates = reference === undefined
    ? { unitRate: settings.unitRate, selfUsePercent: settings.selfUsePercent }
    : { unitRate: saved[reference]?.unitRate ?? settings.unitRate, selfUsePercent: saved[reference]?.selfUsePercent ?? settings.selfUsePercent };
  const [rates, setRates] = useState<Rates>({ unitRate: text(savedRates.unitRate), selfUsePercent: text(savedRates.selfUsePercent) });
  const [bills, setBills] = useState<Bills>(() => Object.fromEntries(months.map((month) => [month, {
    billBefore: text(saved[month]?.billBefore), billAfter: text(saved[month]?.billAfter),
  }])));
  const [status, setStatus] = useState("");

  useEffect(() => {
    const view = new URLSearchParams(window.location.search).get("view");
    if (view === "electricity-savings" || window.location.hash === "#electricity-savings") {
      section.current?.scrollIntoView();
    }
  }, []);

  const unitRate = parse(rates.unitRate);
  const selfUse = parse(rates.selfUsePercent);
  const ratesValid = unitRate !== null && selfUse !== null && selfUse <= 100;
  // Preview what is typed, so the headline follows the inputs before anything is saved.
  const draft: MonthlyElectricityCosts = Object.fromEntries(months.map((month) => [month, {
    unitRate, selfUsePercent: selfUse, billBefore: parse(bills[month].billBefore), billAfter: parse(bills[month].billAfter),
  } satisfies ElectricityCosts]));
  const summary = savingsByMonth(draft, production);
  const complete = calculatedCount === detectedRegionCount;
  const yearlyKwh = production?.reduce((sum, { kwh }) => sum + kwh, 0) ?? 0;
  const yearlyEstimate = summary.estimate.count === 12 ? summary.estimate.total : null;
  const billMonths = summary.values.filter(({ actual }) => actual !== null);
  const comparedEstimate = billMonths.reduce((sum, { estimated }) => sum + (estimated ?? 0), 0);
  const comparedActual = billMonths.reduce((sum, { actual }) => sum + (actual ?? 0), 0);
  const changed = months.some((month) => {
    // Months never saved use the default rates, so they only count as changed when the inputs differ.
    const before = { ...blankCosts, unitRate: savedRates.unitRate, selfUsePercent: savedRates.selfUsePercent, ...saved[month] };
    const after = draft[month]!;
    return before.unitRate !== after.unitRate || before.selfUsePercent !== after.selfUsePercent
      || before.billBefore !== after.billBefore || before.billAfter !== after.billAfter;
  });

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ratesValid) return;
    try {
      writeElectricityCosts(resultImage, draft);
      setSaved(draft);
      setStatus("บันทึกแล้ว");
    } catch {
      setStatus("บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง");
    }
  }

  return (
    <section id="electricity-savings" ref={section} aria-labelledby="electricity-savings-title" className="surface scroll-mt-4 space-y-5 p-4 sm:p-6">
      <header className="space-y-1">
        <h2 id="electricity-savings-title" className="text-xl font-semibold sm:text-2xl">เปรียบเทียบค่าไฟ</h2>
        <p className="max-w-3xl text-sm leading-6 text-[var(--muted)]">
          ดูว่าแผงโซลาร์บนหลังคานี้น่าจะช่วยลดค่าไฟได้เท่าไร และถ้าติดตั้งแล้ว ค่าไฟจริงลดลงตามที่คาดหรือไม่
        </p>
      </header>

      {production == null || yearlyKwh <= 0 ? (
        <p className="rounded-xl bg-[var(--canvas)] p-4 text-sm text-[var(--muted)]">
          ยังคำนวณไม่ได้ เพราะยังไม่มีพลังงานที่ผลิตได้จาก PVGIS ต้องมีบริเวณที่นับรวมอย่างน้อย 1 บริเวณก่อน
        </p>
      ) : (
        <div className="rounded-xl bg-[var(--wash)] p-4 sm:p-5" aria-live="polite">
          <p className="text-sm font-semibold text-[var(--navy)]">คาดว่าจะช่วยลดค่าไฟได้</p>
          {unitRate !== null && selfUse !== null && selfUse <= 100 && yearlyEstimate !== null ? (
            <>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[var(--navy)]">
                <span className="text-2xl font-bold tabular-nums sm:text-3xl">เดือนละ ~{formatBaht(yearlyEstimate / 12)} บาท</span>
                <span className="text-base font-semibold tabular-nums">หรือปีละ {formatBaht(yearlyEstimate)} บาท</span>
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-700">
                มาจาก ไฟที่ผลิตได้ {formatKwh(yearlyKwh)} หน่วย/ปี × ใช้เอง {formatNumber(selfUse, 0)}% × ค่าไฟ {formatNumber(unitRate)} บาท/หน่วย
              </p>
              {!complete && (
                <p className="mt-1 text-xs text-slate-600">คิดจาก {calculatedCount} ใน {detectedRegionCount} บริเวณที่ PVGIS คำนวณเสร็จแล้ว ตัวเลขจะเพิ่มขึ้นเมื่อคำนวณครบ</p>
              )}
            </>
          ) : (
            <p className="mt-1 text-sm text-slate-700">กรอกค่าไฟต่อหน่วยและสัดส่วนที่ใช้เองด้านล่างให้ครบ (สัดส่วนต้องอยู่ระหว่าง 0–100%)</p>
          )}
        </div>
      )}

      <form onSubmit={save} className="space-y-5">
        <fieldset className="min-w-0 rounded-xl border border-[var(--line)] p-4">
          <legend className="px-1 font-semibold">1. ตัวเลขที่ใช้คำนวณ</legend>
          <p className="mb-3 text-sm text-[var(--muted)]">ค่าเริ่มต้นมาจากหน้าตั้งค่า แก้ให้ตรงกับอาคารนี้ได้ ใช้กับทุกเดือน</p>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid content-start gap-1 text-sm font-medium">
              ค่าไฟต่อหน่วย (บาท)
              <input type="number" inputMode="decimal" min={0} step="any" required value={rates.unitRate}
                onChange={(event) => { setRates({ ...rates, unitRate: event.target.value }); setStatus(""); }} className={inputClass} />
              <span className="text-xs font-normal leading-5 text-[var(--muted)]">ดูจากบิลค่าไฟ: ยอดเงินรวม ÷ จำนวนหน่วย (kWh) ที่ใช้ในเดือนนั้น</span>
            </label>
            <label className="grid content-start gap-1 text-sm font-medium">
              ไฟจากโซลาร์ที่ได้ใช้เอง (%)
              <input type="number" inputMode="decimal" min={0} max={100} step="any" required value={rates.selfUsePercent}
                onChange={(event) => { setRates({ ...rates, selfUsePercent: event.target.value }); setStatus(""); }} className={inputClass} />
              <span className="text-xs font-normal leading-5 text-[var(--muted)]">
                ไฟที่ผลิตแล้วไม่ได้ใช้ไม่ช่วยลดค่าไฟ เช่น ผลิตได้ 100 หน่วย ใช้เองตอนกลางวัน 60 หน่วย ให้กรอก 60
              </span>
            </label>
          </div>
        </fieldset>

        <fieldset className="min-w-0 rounded-xl border border-[var(--line)] p-4">
          <legend className="px-1 font-semibold">2. เทียบกับบิลจริง <span className="font-normal text-[var(--muted)]">(ไม่บังคับ ใช้เมื่อติดตั้งแล้ว)</span></legend>
          <p className="mb-3 text-sm leading-6 text-[var(--muted)]">
            กรอกยอดเงินในบิลของเดือนเดียวกัน ก่อนติดตั้ง (เช่น ม.ค. ปีที่แล้ว) และหลังติดตั้ง (ม.ค. ปีนี้) กรอกเฉพาะเดือนที่มีบิลก็พอ
          </p>
          <div className="overflow-x-auto rounded-lg border border-[var(--line)]">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="bg-[var(--canvas)] text-left text-xs text-[var(--muted)]">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">เดือน</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">คาดว่าลดได้</th>
                  <th scope="col" className="px-3 py-2 font-semibold">บิลก่อนติดตั้ง (บาท)</th>
                  <th scope="col" className="px-3 py-2 font-semibold">บิลหลังติดตั้ง (บาท)</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">ลดได้จริง</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {summary.values.map(({ month, estimated, actual }) => (
                  <tr key={month}>
                    <th scope="row" className="px-3 py-1.5 text-left font-medium">{monthNames[month - 1]}</th>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--navy)]">{estimated === null ? "—" : `${formatBaht(estimated)} บาท`}</td>
                    {(["billBefore", "billAfter"] as const).map((key) => (
                      <td key={key} className="px-3 py-1.5">
                        <input type="number" inputMode="decimal" min={0} step="any" value={bills[month][key]}
                          aria-label={`${key === "billBefore" ? "บิลก่อนติดตั้ง" : "บิลหลังติดตั้ง"} เดือน${monthNames[month - 1]}`}
                          onChange={(event) => { setBills({ ...bills, [month]: { ...bills[month], [key]: event.target.value } }); setStatus(""); }}
                          className="min-h-10 w-full rounded-md border border-[var(--line)] bg-white px-2 text-base tabular-nums" />
                      </td>
                    ))}
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {actual === null ? <span className="text-[var(--muted)]">—</span> : <ActualSaving actual={actual} estimated={estimated} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {billMonths.length > 0 && (
            <p className="mt-3 rounded-lg bg-[var(--canvas)] px-3 py-2 text-sm">
              {billMonths.length} เดือนที่มีบิล: ลดได้จริง <strong className="tabular-nums">{formatBaht(comparedActual)} บาท</strong>
              {" "}จากที่คาดไว้ <span className="tabular-nums">{formatBaht(comparedEstimate)} บาท</span>
              {comparedEstimate > 0 && ` (${formatNumber(comparedActual / comparedEstimate * 100, 0)}% ของที่คาด)`}
            </p>
          )}
          <p className="mt-2 text-xs leading-5 text-[var(--muted)]">ค่าไฟจริงอาจต่างจากที่คาด เพราะปริมาณการใช้ไฟ จำนวนวันในรอบบิล และอัตราค่าไฟแต่ละเดือนเปลี่ยนได้</p>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="action action--primary w-full sm:w-auto" disabled={!changed || !ratesValid}>บันทึกตัวเลข</button>
          <p role="status" className="text-sm text-[var(--muted)]">
            {status || (changed ? "ยังไม่ได้บันทึก ตัวเลขด้านบนเป็นตัวอย่างจากที่กรอก" : "ตัวเลขที่บันทึกจะเก็บไว้กับผลวิเคราะห์นี้")}
          </p>
        </div>
      </form>

      {summary.estimate.count > 0 && <SavingsChart values={summary.values} />}
    </section>
  );
}

function ActualSaving({ actual, estimated }: { actual: number; estimated: number | null }) {
  const verdict = estimated === null || estimated <= 0 ? null
    : actual >= estimated ? { label: "ได้ตามที่คาด", color: "text-emerald-800" }
    : { label: `น้อยกว่าที่คาด ${formatBaht(estimated - actual)}`, color: "text-amber-800" };
  return (
    <span className="grid justify-items-end">
      <span className="font-semibold">{actual < 0 ? `ค่าไฟเพิ่ม ${formatBaht(-actual)} บาท` : `${formatBaht(actual)} บาท`}</span>
      {verdict && <span className={`text-xs ${verdict.color}`}>{verdict.label}</span>}
    </span>
  );
}
