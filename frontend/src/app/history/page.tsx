"use client";

import { useState } from "react";
import Link from "next/link";
import UIcon from "@/components/ui/uicon";

import { formatAnalysisDate, formatKwh, formatNumber } from "@/lib/analysis/formatters";
import { clearHistory, deleteAnalysis, historyError, readHistory, useStorageReady } from "@/lib/analysis/storage";
import { analysisView } from "@/lib/analysis/view";

export default function HistoryPage() {
  const ready = useStorageReady();
  const history = ready ? readHistory() : [];
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase();
  const results = history.filter(({ metadata }) => metadata.filename.toLocaleLowerCase().includes(query));

  const loadError = ready ? historyError() : "";

  async function updateHistory(change: () => Promise<void>) {
    try {
      await change();
      setError("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "ลบรายการจากฐานข้อมูลไม่สำเร็จ กรุณาลองใหม่");
    }
  }

  return (
    <div className="workspace space-y-5 sm:space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-heading">ประวัติการวิเคราะห์</h1>
          <p className="mt-2 text-sm leading-7 text-[var(--muted)] sm:text-base">ผลวิเคราะห์ รายละเอียดแต่ละบริเวณ และค่าที่คำนวณเก็บในฐานข้อมูล PostgreSQL</p>
        </div>
        <Link href="/upload" className="action action--primary">วิเคราะห์ภาพใหม่ <UIcon name="arrow-right" /></Link>
      </header>

      {(error || loadError) && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error || `โหลดประวัติไม่ได้: ${loadError}`}</p>}

      {!ready ? (
        <p role="status" className="text-sm text-[var(--muted)]">กำลังโหลดประวัติ…</p>
      ) : history.length === 0 ? (
        <section className="surface px-5 py-10 text-center sm:py-14">
          <span className="mx-auto mb-4 grid size-12 place-items-center rounded-xl bg-[var(--wash)] text-[var(--accent)]">
            <UIcon name="time-past" size={24} />
          </span>
          <h2 className="text-xl font-bold">ยังไม่มีประวัติการวิเคราะห์</h2>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">เมื่อวิเคราะห์ภาพเสร็จ รายงานจะปรากฏที่นี่</p>
        </section>
      ) : (
        <section aria-label="รายการวิเคราะห์" className="surface overflow-hidden">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--line)] p-4 sm:p-5">
            <label className="w-full max-w-sm text-sm font-semibold text-[var(--ink)]">
              ค้นหาด้วยชื่อไฟล์
              <span className="relative mt-1.5 block">
                <UIcon name="search" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="เช่น sample.tif"
                  className="min-h-11 w-full rounded-lg border border-[var(--line)] bg-white py-2 pr-3 pl-9 font-normal text-[var(--ink)] placeholder:text-[var(--muted)]"
                />
              </span>
            </label>
            <button type="button" className="action action--secondary text-red-800"
              onClick={() => { if (window.confirm("ลบประวัติทั้งหมดจากฐานข้อมูลหรือไม่?")) void updateHistory(clearHistory); }}>
              <UIcon name="trash" />ล้างประวัติ
            </button>
          </div>
          <p role="status" className="border-b border-[var(--line)] bg-[var(--canvas)] px-4 py-2 text-sm text-[var(--muted)] sm:px-5">
            แสดง {results.length} จาก {history.length} รายการ
          </p>

          {results.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-[var(--muted)]">ไม่พบไฟล์ที่ตรงกับคำค้น</p>
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              {results.map((item) => {
                const view = analysisView(item.detection);
                return (
                <li key={item.id} className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
                  <div className="min-w-0">
                    <div className="flex items-start gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--wash)] text-[var(--accent)]">
                        <UIcon name="document" size={20} />
                      </span>
                      <div className="min-w-0">
                        <h2 className="break-all font-bold text-[var(--ink)]">{item.metadata.filename}</h2>
                        <p className="text-sm text-[var(--muted)]">วิเคราะห์เมื่อ {formatAnalysisDate(item.analyzed_at)}</p>
                      </div>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                      {[
                        ["บริเวณที่นับรวม", formatNumber(view.totals.count, 0)],
                        ["พื้นที่ที่นับรวม", `${formatNumber(view.totals.areaM2, 1)} ตร.ม.`],
                        ["กำลังติดตั้งโดยประมาณ", `${formatNumber(view.totals.capacityKwp, 1)} kWp`],
                        ["พลังงานจาก PVGIS", yearlyProduction(view)],
                      ].map(([label, value]) => (
                        <div key={label} className="min-w-0">
                          <dt className="text-xs text-[var(--muted)]">{label}</dt>
                          <dd className="mt-0.5 font-semibold tabular-nums text-[var(--ink)]">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/report?id=${encodeURIComponent(item.id)}`} className="action action--secondary" aria-label={`เปิดรายงาน ${item.metadata.filename}`}>
                      เปิดรายงาน <UIcon name="arrow-right" />
                    </Link>
                    <button type="button" className="action action--secondary" aria-label={`ลบ ${item.metadata.filename} จากประวัติ`}
                      onClick={() => void updateHistory(() => deleteAnalysis(item.id))}>
                      <UIcon name="trash" />
                    </button>
                  </div>
                </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function yearlyProduction({ production, totals }: ReturnType<typeof analysisView>) {
  if (!production) return "เปิดรายงานเพื่อคำนวณ";
  const coverage = production.count < totals.count ? ` · ${production.count}/${totals.count} บริเวณ` : "";
  return `${formatKwh(production.yearlyKwh)} kWh/ปี${coverage}`;
}
