"use client";

import { useState, type FormEvent } from "react";
import {
  aspectLabel, defaultSettings, settingLimits, useSettings, writeSettings, type AnalysisSettings,
} from "@/lib/analysis/settings";

type NumberKey = keyof Omit<AnalysisSettings, "tiltMode">;

const groups: { title: string; description: string; fields: { key: NumberKey; label: string; unit: string; hint?: string }[] }[] = [
  {
    title: "ระบบแผงโซลาร์",
    description: "ใช้แปลงพื้นที่ที่ตรวจพบเป็นกำลังติดตั้ง และส่งให้ PVGIS คำนวณผลผลิต",
    fields: [
      { key: "areaPerKwp", label: "พื้นที่ต่อกำลังติดตั้ง", unit: "ตร.ม./kWp", hint: "แผงทั่วไปประมาณ 5–7 ตร.ม. ต่อ 1 kWp" },
      { key: "aspect", label: "ทิศที่แผงหัน", unit: "องศา", hint: "0 = ใต้, -90 = ตะวันออก, 90 = ตะวันตก" },
      { key: "loss", label: "การสูญเสียของระบบ", unit: "%", hint: "ค่าที่ PVGIS แนะนำคือ 14%" },
    ],
  },
  {
    title: "ค่าไฟและความคุ้มค่า",
    description: "ใช้ประมาณเงินลงทุน ค่าไฟที่ประหยัด และระยะคืนทุน",
    fields: [
      { key: "installCostPerKwp", label: "ราคาติดตั้ง", unit: "บาท/kWp", hint: "รวมแผง อินเวอร์เตอร์ และค่าแรง ควรใช้ราคาจากใบเสนอราคาจริง" },
      { key: "unitRate", label: "ค่าไฟต่อหน่วย", unit: "บาท/kWh", hint: "รวมค่า Ft ค่าเริ่มต้นคืออัตราเฉลี่ยงวด พ.ค.–ส.ค. 2569" },
      { key: "selfUsePercent", label: "สัดส่วนไฟโซลาร์ที่ใช้เอง", unit: "%", hint: "บ้านที่ใช้ไฟกลางวันน้อยควรใส่ค่าต่ำลง" },
      { key: "co2PerKwh", label: "ค่าการปล่อย CO₂ ของไฟฟ้า", unit: "kgCO₂e/kWh", hint: "ค่า Grid Emission Factor ของประเทศไทย ตรวจค่าล่าสุดจาก อบก." },
    ],
  },
  {
    title: "การตรวจทานผล",
    description: "บริเวณที่คะแนนโมเดลต่ำกว่าเกณฑ์จะไม่ถูกนับรวม แต่ยังเห็นในรายการ",
    fields: [
      { key: "minConfidence", label: "คะแนนโมเดลขั้นต่ำที่นับรวม", unit: "%", hint: "25% คือเกณฑ์เดียวกับที่โมเดลใช้ จึงนับทุกบริเวณ" },
    ],
  },
];

const inputClass = "min-h-11 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-base tabular-nums";

export default function SettingsForm() {
  const current = useSettings();
  // The form remounts with the saved values, so the confirmation lives out here.
  const [status, setStatus] = useState("");
  return <Form key={JSON.stringify(current)} current={current} status={status} setStatus={setStatus} />;
}

function Form({ current, status, setStatus }: { current: AnalysisSettings; status: string; setStatus: (status: string) => void }) {
  const [draft, setDraft] = useState<Record<NumberKey, string>>(() =>
    Object.fromEntries(Object.keys(settingLimits).map((key) => [key, String(current[key as NumberKey])])) as Record<NumberKey, string>);
  const [tiltMode, setTiltMode] = useState(current.tiltMode);

  const parsed = Object.fromEntries(Object.entries(draft).map(([key, raw]) => {
    const value = Number(raw);
    const { min, max } = settingLimits[key as NumberKey];
    return [key, raw.trim() !== "" && Number.isFinite(value) && value >= min && (max === undefined || value <= max) ? value : null];
  })) as Record<NumberKey, number | null>;
  const invalid = (Object.keys(parsed) as NumberKey[]).filter((key) => parsed[key] === null);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (invalid.length) return;
    try {
      writeSettings({ ...(parsed as Record<NumberKey, number>), tiltMode });
      setStatus("บันทึกแล้ว รายงานทุกฉบับจะใช้ค่าใหม่");
    } catch {
      setStatus("เบราว์เซอร์บันทึกค่าไม่ได้ กรุณาลองใหม่");
    }
  }

  const field = ({ key, label, unit, hint }: (typeof groups)[number]["fields"][number]) => {
    const { min, max, step } = settingLimits[key];
    return (
      <label key={key} className="grid content-start gap-1 text-sm font-medium">
        {label} ({unit})
        <input
          type="number" inputMode="decimal" min={min} max={max} step={step} value={draft[key]}
          aria-invalid={parsed[key] === null}
          onChange={(event) => { setStatus(""); setDraft((previous) => ({ ...previous, [key]: event.currentTarget.value })); }}
          className={`${inputClass} ${parsed[key] === null ? "border-red-500" : ""}`}
        />
        {parsed[key] === null
          ? <span className="text-xs text-red-800">ใส่ตัวเลข{max === undefined ? `ตั้งแต่ ${min}` : ` ${min}–${max}`}</span>
          : hint && <span className="text-xs font-normal leading-5 text-[var(--muted)]">{key === "aspect" && parsed.aspect !== null ? `${aspectLabel(parsed.aspect)} · ` : ""}{hint}</span>}
      </label>
    );
  };

  return (
    <form onSubmit={save} className="space-y-4">
      {groups.map((group) => (
        <fieldset key={group.title} className="surface min-w-0 p-4 sm:p-6">
          <legend className="sr-only">{group.title}</legend>
          <div className="grid gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10">
          <div>
            <h2 className="text-lg font-bold">{group.title}</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">{group.description}</p>
          </div>
          <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
            {group.fields.map(field)}
            {group.title === "ระบบแผงโซลาร์" && (
              <div className="grid content-start gap-2 text-sm font-medium">
                มุมเอียงของแผง
                <label className="flex items-center gap-2 font-normal">
                  <input type="radio" name="tiltMode" checked={tiltMode === "optimal"} onChange={() => { setStatus(""); setTiltMode("optimal"); }} className="accent-[var(--accent)]" />
                  ให้ PVGIS หามุมที่ดีที่สุด
                </label>
                <label className="flex items-center gap-2 font-normal">
                  <input type="radio" name="tiltMode" checked={tiltMode === "fixed"} onChange={() => { setStatus(""); setTiltMode("fixed"); }} className="accent-[var(--accent)]" />
                  กำหนดเอง
                </label>
                {tiltMode === "fixed" && field({ key: "tilt", label: "มุมเอียงจากแนวราบ", unit: "องศา", hint: "หลังคาบ้านในไทยมักเอียง 15–30°" })}
              </div>
            )}
          </div>
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={invalid.length > 0} className="action action--primary">บันทึกการตั้งค่า</button>
        <button type="button" className="action action--secondary" onClick={() => {
          writeSettings(null);
          setStatus("คืนค่าเริ่มต้นแล้ว");
        }}>คืนค่าเริ่มต้น</button>
        <p role="status" className="text-sm text-[var(--muted)]">{status || "การเปลี่ยนทิศ มุม หรือการสูญเสีย จะทำให้ PVGIS คำนวณใหม่เมื่อเปิดรายงาน"}</p>
      </div>
      <p className="text-xs text-[var(--muted)]">ค่าเริ่มต้น: {defaultSettings.areaPerKwp} ตร.ม./kWp · ทิศใต้ · loss {defaultSettings.loss}% · {defaultSettings.installCostPerKwp.toLocaleString("en-US")} บาท/kWp · {defaultSettings.unitRate} บาท/หน่วย · ใช้เอง {defaultSettings.selfUsePercent}% · {defaultSettings.co2PerKwh} kgCO₂e/kWh</p>
    </form>
  );
}
