"use client";

import { useEffect, useRef, useState } from "react";
import { formatKwh } from "@/lib/analysis/formatters";
import { pvgisMonths, type regionalProduction } from "@/lib/analysis/pvgis";
import { regionCapacity, runPvgis } from "@/lib/analysis/pvgis-run";
import { aspectLabel, pvgisMountKey } from "@/lib/analysis/settings";
import type { AnalysisView } from "@/lib/analysis/view";

const axisNumber = new Intl.NumberFormat("th-TH", { notation: "compact", maximumFractionDigits: 1 });

export default function PvgisSeasonalChart({ view }: { view: AnalysisView }) {
  const { settings, production: estimate, totals } = view;
  const { resultImage } = view;
  const mount = pvgisMountKey(settings);
  // Calculate every region, including ones the user left out, so ticking one back is instant.
  // Regions that did not pass the OSM building filter never count, so PVGIS is not asked about them.
  const eligible = view.allLocations.filter((location) => location.osm_status === "accepted"
    && regionCapacity(location, settings.areaPerKwp) !== null);
  const missing = eligible.filter(({ region_id }) => !view.pvgis.regions[region_id]).length;
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const pending = missing > 0 && !error;
  const hasMissing = missing > 0;
  const latest = useRef({ eligible, settings });
  useEffect(() => { latest.current = { eligible, settings }; });

  // Runs once per image, settings and retry; results arrive through storage and re-render the view.
  useEffect(() => {
    if (!resultImage || !hasMissing) return;
    let mounted = true;
    runPvgis(resultImage, latest.current.eligible, latest.current.settings)
      .then((failures) => { if (mounted && failures) setError(`PVGIS ยังให้ผลไม่ได้ ${failures} บริเวณ`); })
      .catch(() => { if (mounted) setError("ดึงข้อมูล PVGIS ไม่สำเร็จ"); });
    return () => { mounted = false; };
  }, [attempt, hasMissing, mount, resultImage]);

  const mountText = settings.tiltMode === "optimal" ? "มุมเอียงแนะนำรายบริเวณ" : `มุมเอียง ${settings.tilt}°`;

  return (
    <figure className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-4 sm:p-5">
      <figcaption>
        <h3 className="font-semibold">พลังงานที่คาดว่าจะผลิตได้รายเดือน (kWh)</h3>
        {estimate && <p className="mt-1 text-sm text-[var(--muted)]">
          {mountText} · หัน{aspectLabel(settings.aspect)} · รวมผล PVGIS จาก {estimate.count} ใน {totals.count} บริเวณที่นับรวม
          {estimate.period ? ` · ข้อมูลเฉลี่ย ค.ศ. ${estimate.period.from}–${estimate.period.to}` : ""}
          {estimate.database ? ` · ${estimate.database}` : ""}
        </p>}
      </figcaption>

      {estimate && <ProductionBars months={estimate.monthly} />}
      {pending && <p role="status" className="mt-3 text-sm text-[var(--muted)]">กำลังคำนวณผลรายบริเวณ {eligible.length - missing} / {eligible.length}</p>}
      {!eligible.length && <p className="mt-3 text-sm text-[var(--muted)]">{view.allLocations.some(({ osm_status }) => osm_status === "accepted")
        ? "ไม่มีบริเวณที่มีพิกัดและกำลังติดตั้งเพียงพอสำหรับคำนวณ"
        : "ยังไม่มีบริเวณที่ผ่านการคัดกรองด้วยขอบเขตอาคาร OSM จึงยังประเมินพลังงานไม่ได้"}</p>}
      {error && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <p role="alert" className="text-[var(--muted)]">{error}</p>
          <button type="button" className="action action--secondary" onClick={() => {
            setError("");
            setAttempt((previous) => previous + 1);
          }}>ลองอีกครั้ง</button>
        </div>
      )}
    </figure>
  );
}

function ProductionBars({ months }: { months: NonNullable<ReturnType<typeof regionalProduction>>["monthly"] }) {
  const max = Math.max(...months.map(({ kwh }) => kwh)) || 1;
  const step = 10 ** Math.floor(Math.log10(max));
  const scale = Math.ceil(max / step) * step;

  return (
    <>
      <p className="mt-2 text-xs text-[var(--muted)] lg:hidden">เลื่อนกราฟเพื่อดูครบ 12 เดือน</p>
      <div tabIndex={0} role="region" aria-label="กราฟประมาณการผลิตพลังงานรายเดือน" className="mt-4 overflow-x-auto rounded-sm">
        <div className="grid min-w-[52rem] grid-cols-[auto_1fr] gap-x-2">
          <div aria-hidden="true" className="col-start-1 row-start-1 flex h-32 flex-col justify-between text-right text-xs tabular-nums text-[var(--muted)] sm:h-40">
            {[scale, scale / 2, 0].map((value) => <span key={value}>{axisNumber.format(value)}</span>)}
          </div>
          <div aria-hidden="true" className="col-start-2 row-start-1 h-32 border-y border-[var(--line)] sm:h-40">
            <div className="h-1/2 border-b border-dashed border-[var(--line)]" />
          </div>
          <ul className="relative col-start-2 row-start-1 grid grid-cols-12 gap-1.5">
            {months.map(({ month, kwh }) => (
              <li key={month} className="min-w-0 text-center text-xs">
                <div aria-hidden="true" className="flex h-32 items-end justify-center sm:h-40">
                  <span className="w-1/2 max-w-12 rounded-t bg-[var(--accent)]" style={{ height: `${100 * (kwh / scale)}%` }} />
                </div>
                <p className="mt-1.5 font-medium">{pvgisMonths[month - 1]}</p>
                <p className="mt-0.5 break-words font-semibold tabular-nums">{formatKwh(kwh)}<span className="sr-only"> kWh</span></p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}
