"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import SavingsCharts from "@/components/report/savings-charts";
import { blankCosts, electricitySavings, savingsByMonth, type ElectricityCosts, type MonthlyElectricityCosts } from "@/lib/analysis/electricity-savings";
import { formatNumber } from "@/lib/analysis/formatters";
import type { PvgisEstimate } from "@/lib/analysis/pvgis";
import { readSettings } from "@/lib/analysis/settings";
import { readElectricityCosts, saveElectricityCosts } from "@/lib/analysis/storage";

const inputClass = "min-h-11 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-base tabular-nums";
const monthFormatter = new Intl.DateTimeFormat("th-TH", { month: "long", timeZone: "UTC" });
const monthNames = Array.from({ length: 12 }, (_, index) => monthFormatter.format(new Date(Date.UTC(2000, index, 1))));

export default function ElectricitySavingsPanel({ resultImage, months, calculatedCount, detectedRegionCount }: {
  resultImage: string;
  months?: PvgisEstimate["monthly"];
  calculatedCount: number;
  detectedRegionCount: number;
}) {
  const [month, setMonth] = useState(1);
  const [costsByMonth, setCostsByMonth] = useState(() => readElectricityCosts(resultImage));
  const [drafts, setDrafts] = useState<MonthlyElectricityCosts>({});
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    const view = new URLSearchParams(window.location.search).get("view");
    if (view === "electricity-savings" || window.location.hash === "#electricity-savings") {
      section.current?.scrollIntoView();
    }
  }, []);

  const monthlyKwh = months?.find((entry) => entry.month === month)?.kwh;
  const complete = calculatedCount === detectedRegionCount;
  const settings = readSettings();
  // Months not filled in yet start from the rate and self-use share in Settings.
  const defaults: ElectricityCosts = { ...blankCosts, unitRate: settings.unitRate, selfUsePercent: settings.selfUsePercent };
  const saved = costsByMonth[month] ?? defaults;
  const draft = drafts[month] ?? saved;

  return (
    <section id="electricity-savings" ref={section} aria-labelledby="electricity-savings-title" className="surface scroll-mt-4 space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 id="electricity-savings-title" className="text-xl font-semibold sm:text-2xl">เปรียบเทียบค่าประหยัดไฟฟ้า</h2>
          <p className="text-sm leading-6 text-[var(--muted)]">เลือกเดือนแล้วกรอกข้อมูลฝั่งใดฝั่งหนึ่ง หรือกรอกทั้งสองฝั่งเพื่อเทียบยอด</p>
        </div>
        <label className="grid w-full gap-1 text-sm font-semibold sm:w-44">
          เดือนที่เปรียบเทียบ
          <select className={inputClass} value={month} onChange={(event) => setMonth(Number(event.target.value))}>
            {monthNames.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
          </select>
        </label>
      </header>
      <nav aria-label="ไปยังกราฟค่าประหยัด" className="flex flex-wrap gap-2">
        <a className="action action--secondary" href="#electricity-monthly">กราฟรายเดือน</a>
        <a className="action action--secondary" href="#electricity-yearly">กราฟทั้งปี</a>
      </nav>
      <SavingsMonth
        key={month}
        resultImage={resultImage}
        month={month}
        monthlyKwh={monthlyKwh}
        calculatedCount={calculatedCount}
        detectedRegionCount={detectedRegionCount}
        draft={draft}
        saved={saved}
        onEdit={(name, value) => setDrafts((current) => ({ ...current, [month]: { ...(current[month] ?? saved), [name]: value } }))}
        onSave={() => setCostsByMonth((current) => ({ ...current, [month]: draft }))}
      />
      <SavingsCharts summary={savingsByMonth(costsByMonth, months, defaults)} completeProduction={complete} />
    </section>
  );
}

function SavingsMonth({ resultImage, month, monthlyKwh, calculatedCount, detectedRegionCount, draft, saved, onEdit, onSave }: {
  resultImage: string;
  month: number;
  monthlyKwh?: number;
  calculatedCount: number;
  detectedRegionCount: number;
  draft: ElectricityCosts;
  saved: ElectricityCosts;
  onEdit: (name: keyof ElectricityCosts, value: number | null) => void;
  onSave: () => void;
}) {
  const [status, setStatus] = useState("");
  const complete = calculatedCount === detectedRegionCount;
  const { estimated, actual, difference } = electricitySavings(draft, monthlyKwh, complete);
  const hasDraft = draft.unitRate !== saved.unitRate || draft.selfUsePercent !== saved.selfUsePercent
    || draft.billBefore !== saved.billBefore || draft.billAfter !== saved.billAfter;
  const differenceLabel = difference == null ? "รอค่าประมาณและบิลจริง"
    : difference === 0 ? "ตรงกับค่าประมาณ"
    : `${difference > 0 ? "ประหยัดมากกว่าที่คาด" : "ประหยัดน้อยกว่าที่คาด"} ${formatNumber(Math.abs(difference))} บาท`;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      saveElectricityCosts(resultImage, month, draft);
      onSave();
      setStatus("บันทึกแล้ว กราฟอัปเดตตามตัวเลขเดือนนี้");
    } catch {
      setStatus("บันทึกข้อมูลไม่ได้ กรุณาลองอีกครั้ง");
    }
  }

  return (
    <>
      <div className="rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-3 sm:p-4">
        <h3 className="font-semibold">สรุปเดือน{monthNames[month - 1]}</h3>
        <dl aria-live="polite" className="mt-2 grid gap-2 sm:grid-cols-3">
          {[
            ["คาดว่าจะประหยัด", estimated == null ? (monthlyKwh == null ? "รอข้อมูลพลังงานจาก PVGIS" : "รอค่าไฟต่อหน่วยและสัดส่วนที่ใช้เอง") : `${formatNumber(estimated)} บาท`, estimated != null],
            ["ประหยัดจากบิลจริง", actual == null ? "รอยอดบิลก่อนและหลังติดตั้ง" : actual < 0 ? `ค่าไฟเพิ่มขึ้น ${formatNumber(Math.abs(actual))} บาท` : `${formatNumber(actual)} บาท`, actual != null],
            ["เทียบกับค่าประมาณ", difference == null && !complete && estimated != null && actual != null ? "รอผล PVGIS ให้ครบทุกบริเวณ" : differenceLabel, difference != null],
          ].map(([label, value, available]) => (
            <div key={String(label)} className="rounded-lg bg-white p-3">
              <dt className="text-sm text-[var(--muted)]">{label}</dt>
              <dd className={`mt-1 break-words tabular-nums ${available ? "text-base font-semibold text-[var(--navy)]" : "text-xs leading-5 text-[var(--muted)]"}`}>{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <form onSubmit={save} onChange={() => setStatus("")} className="space-y-3">
        <div className="grid gap-3 md:grid-cols-2">
          <fieldset className="min-w-0 rounded-xl border border-[var(--line)] px-4 pb-4">
            <legend className="px-1 font-semibold">ข้อมูลสำหรับประมาณค่าไฟ</legend>
            <p className="mb-3 text-sm text-[var(--muted)]">
              {monthlyKwh == null ? "ยังไม่มีผลผลิตจาก PVGIS สำหรับเดือนนี้"
                : `PVGIS คาดว่าจะผลิตได้ ${formatNumber(monthlyKwh)} kWh${complete ? "" : ` จาก ${calculatedCount}/${detectedRegionCount} บริเวณ`}`}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <CostInput name="unitRate" label="ค่าไฟต่อหน่วย (บาท/kWh)" value={draft.unitRate} onEdit={onEdit} />
              <CostInput name="selfUsePercent" label="ไฟโซลาร์ที่ใช้เอง (%)" value={draft.selfUsePercent} onEdit={onEdit} max={100} />
            </div>
            <p className="mt-3 text-xs leading-5 text-[var(--muted)]">เช่น ผลิตได้ 100 หน่วยและใช้เอง 60 หน่วย ให้กรอก 60% · ค่าเริ่มต้นมาจากหน้าตั้งค่า</p>
          </fieldset>
          <fieldset className="min-w-0 rounded-xl border border-[var(--line)] px-4 pb-4">
            <legend className="px-1 font-semibold">ยอดจากบิลจริง</legend>
            <p className="mb-3 text-sm leading-5 text-[var(--muted)]">ใช้บิลของเดือนเดียวกันในช่วงก่อนและหลังติดตั้ง และเลือกรอบบิลที่มีจำนวนวันใกล้กัน</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <CostInput name="billBefore" label="ก่อนติดตั้ง (บาท)" value={draft.billBefore} onEdit={onEdit} />
              <CostInput name="billAfter" label="หลังติดตั้ง (บาท)" value={draft.billAfter} onEdit={onEdit} />
            </div>
          </fieldset>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="submit" className="action action--primary w-full sm:w-auto" disabled={!hasDraft}>บันทึกเดือน{monthNames[month - 1]}</button>
          <p role="status" className="text-sm text-[var(--muted)]">
            {status || (hasDraft ? "กำลังแสดงตัวอย่างผล กดบันทึกเพื่ออัปเดตกราฟ" : "ตัวเลขที่บันทึกจะเก็บไว้กับผลวิเคราะห์นี้ในฐานข้อมูล")}
          </p>
        </div>
      </form>
      <p className="text-xs leading-5 text-[var(--muted)]">ส่วนต่างบิลสะท้อนการเปลี่ยนแปลงของปริมาณการใช้ไฟและอัตราค่าไฟด้วย</p>
    </>
  );
}

function CostInput({ name, label, value, max, onEdit }: {
  name: keyof ElectricityCosts;
  label: string;
  value: number | null;
  max?: number;
  onEdit: (name: keyof ElectricityCosts, value: number | null) => void;
}) {
  return (
    <label className="grid content-start gap-1 text-sm font-medium">
      {label}
      <input
        name={name}
        type="number"
        inputMode="decimal"
        min={0}
        max={max}
        step="any"
        defaultValue={value ?? ""}
        onChange={(event) => {
          const input = event.currentTarget;
          onEdit(name, input.validity.valid && Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : null);
        }}
        className={inputClass}
      />
    </label>
  );
}
