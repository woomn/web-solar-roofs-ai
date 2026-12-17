"use client";

import UIcon from "@/components/ui/uicon";

import type { RegionControls } from "@/components/analysis/detection-image-viewer";
import DetailPanel from "@/components/ui/detail-panel";
import { formatKwh, formatNumber } from "@/lib/analysis/formatters";
import { pvgisMonths } from "@/lib/analysis/pvgis";
import { regionCapacity } from "@/lib/analysis/pvgis-run";
import { aspectLabel } from "@/lib/analysis/settings";
import type { DetectedLocation } from "@/lib/analysis/types";
import { googleMapsUrl, type AnalysisView } from "@/lib/analysis/view";

const statusText = { included: "นับรวม", excluded: "ตัดออก", "low-score": "คะแนนต่ำ" } as const;

export default function ReportLocationTable({ locations, selectedId, viewerId, selectRegion, view }: RegionControls & { view: AnalysisView }) {
  if (!locations.length) return null;
  const { settings } = view;

  return (
    <DetailPanel
      title="ตารางพิกัดและคะแนนโมเดล"
      description={`${formatNumber(locations.length, 0)} บริเวณ · พิกัด ลิงก์แผนที่ และผลผลิตรายบริเวณ`}
      icon="table-list"
      defaultOpen={false}
    >
      <p className="mb-3 text-sm text-[var(--muted)]">
        กดหมายเลขบริเวณเพื่อซูมไปยังตำแหน่งบนภาพ
        <span className="mt-1 block">ระบบทยอยคำนวณด้วย PVGIS โดยประมาณกำลังติดตั้งจากพื้นที่ ÷ {settings.areaPerKwp} ตร.ม./kWp {settings.tiltMode === "optimal" ? "ใช้มุมเอียงที่ PVGIS แนะนำตามพิกัดของแต่ละบริเวณ" : `มุมเอียง ${settings.tilt}°`} หัน{aspectLabel(settings.aspect)} และการสูญเสีย {settings.loss}%</span>
        <span className="mt-1 block md:hidden">เลื่อนตารางไปทางขวาเพื่อดูค่าพลังงาน</span>
      </p>
      <div className="overflow-hidden rounded-xl border border-[var(--line)]">
        <div role="region" aria-label="ตารางตำแหน่งที่ตรวจพบ" tabIndex={0} className="overflow-x-auto focus-visible:outline-offset-[-3px]">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-5 py-4 font-semibold">บริเวณ</th>
                <th className="px-5 py-4 font-semibold">สถานะ</th>
                <th className="px-5 py-4 font-semibold">คะแนนโมเดล</th>
                <th className="px-5 py-4 font-semibold">พื้นที่</th>
                <th className="px-5 py-4 font-semibold">พิกัด (ละติจูด, ลองจิจูด)</th>
                <th className="px-5 py-4 font-semibold">ผลผลิต PVGIS (kWh/ปี)</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200 bg-white">
              {locations.map((location) => (
                <tr
                  key={location.region_id}
                  className={location.region_id === selectedId ? "bg-[var(--wash)]" : "transition hover:bg-slate-50"}
                >
                  <td className="px-5 py-4 font-semibold text-slate-900">
                    <button
                      type="button"
                      onClick={(event) => selectRegion(location.region_id, event.currentTarget)}
                      aria-controls={viewerId}
                      aria-label={`ดูบริเวณ #${location.region_id} ในภาพ`}
                      aria-pressed={location.region_id === selectedId}
                      className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 font-semibold text-[var(--accent)] hover:bg-[var(--canvas)] aria-pressed:bg-[var(--wash)] aria-pressed:text-[var(--navy)]"
                    >
                      <UIcon name="marker" />
                      #{location.region_id}
                    </button>
                  </td>

                  <td className="px-5 py-4 text-slate-700">{statusText[view.status(location.region_id)]}</td>

                  <td className="px-5 py-4">
                    <ConfidenceBadge value={location.confidence} />
                  </td>

                  <td className="px-5 py-4 text-slate-700">
                    {formatNumber(location.area_m2, 2)} ตร.ม.
                  </td>

                  <td className="px-5 py-4 text-slate-700 tabular-nums">
                    {location.latitude !== null && location.longitude !== null ? (
                      <a href={googleMapsUrl(location) ?? undefined} target="_blank" rel="noreferrer" className="text-[var(--accent)] underline underline-offset-2" aria-label={`เปิดบริเวณ #${location.region_id} ใน Google Maps`}>
                        {formatNumber(location.latitude, 6)}, {formatNumber(location.longitude, 6)}
                      </a>
                    ) : "—"}
                  </td>
                  <td className="px-5 py-4"><RegionProduction location={location} view={view} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </DetailPanel>
  );
}

function RegionProduction({ location, view }: { location: DetectedLocation; view: AnalysisView }) {
  const production = view.pvgis.regions[location.region_id]?.estimate;

  if (regionCapacity(location, view.settings.areaPerKwp) === null) return <span>พิกัดหรือกำลังติดตั้งไม่เพียงพอ</span>;
  if (production) {
    return (
      <div>
        <strong className="tabular-nums">{formatKwh(production.yearlyKwh)}</strong>
        {production.recommendedInclination !== undefined && (
          <p className="mt-1 text-xs text-[var(--muted)]">มุมเอียงแนะนำ {formatNumber(production.recommendedInclination, 1)}°</p>
        )}
        <details className="mt-1">
          <summary className="cursor-pointer rounded text-xs font-semibold text-[var(--accent)]">ดูรายเดือน (kWh)</summary>
          <dl className="mt-2 grid gap-1 text-xs tabular-nums">
            {production.monthly.map(({ month, kwh }) => (
              <div key={month} className="flex justify-between gap-2">
                <dt>{pvgisMonths[month - 1]}</dt><dd>{formatKwh(kwh)}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    );
  }

  return <span className="text-[var(--muted)]">ยังไม่มีผล PVGIS</span>;
}

function ConfidenceBadge({ value }: { value: number }) {
  const badgeClass =
    value >= 70
      ? "bg-[var(--wash)] text-[var(--accent)]"
      : value >= 40
        ? "bg-amber-50 text-amber-700"
        : "bg-red-50 text-red-700";

  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${badgeClass}`}
    >
      {formatNumber(value, 0)}%
    </span>
  );
}
