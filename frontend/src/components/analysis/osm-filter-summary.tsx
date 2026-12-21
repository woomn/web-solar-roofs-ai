"use client";

import { useState } from "react";
import { formatNumber } from "@/lib/analysis/formatters";
import { rerunOsmFilter } from "@/lib/analysis/storage";
import type { DetectionResult } from "@/lib/analysis/types";

const stateText = {
  applied: "คัดกรองด้วยขอบเขตอาคารจาก OpenStreetMap แล้ว",
  unavailable: "ดึงข้อมูล OpenStreetMap ไม่ได้ ผลยังไม่ผ่านการคัดกรอง",
  no_buildings: "OpenStreetMap ไม่มีขอบเขตอาคารในพื้นที่นี้ ผลยังไม่ผ่านการคัดกรอง",
  disabled: "ปิดการคัดกรองด้วย OpenStreetMap ไว้ ผลยังไม่ผ่านการคัดกรอง",
  not_needed: "ไม่มีบริเวณให้คัดกรอง",
} as const;

/** Region counts before and after the OSM building filter (report scope 4.6-4.8). */
export default function OsmFilterSummary({ result, recordId }: { result: DetectionResult; recordId?: string }) {
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");
  const counts = result.region_counts;
  const filter = result.osm_filter;
  if (!counts || !filter) return null;
  const decided = filter.state === "applied";
  const threshold = formatNumber(filter.overlap_threshold * 100, 0);
  const items = [
    ["ก่อนคัดกรอง", counts.before_filter, "text-[var(--ink)]"],
    ["ผ่าน (accepted)", counts.accepted, "text-emerald-800"],
    ["ไม่ผ่าน (rejected)", counts.rejected, "text-red-800"],
    ["รอตรวจทาน (needs_review)", counts.needs_review, "text-amber-800"],
  ] as const;
  const canRetry = Boolean(recordId && result.history_saved !== false) && (filter.state === "unavailable" || filter.state === "no_buildings");

  async function retry() {
    if (!recordId) return;
    setRetrying(true);
    setRetryError("");
    try {
      const updated = await rerunOsmFilter(recordId);
      if (updated.detection.osm_filter?.state === "unavailable") setRetryError("ยังดึงข้อมูล OpenStreetMap ไม่ได้ ลองใหม่ภายหลัง");
    } catch (error) {
      setRetryError(error instanceof Error ? error.message : "คัดกรองใหม่ไม่สำเร็จ");
    } finally {
      setRetrying(false);
    }
  }

  return (
    <section aria-label="ผลการคัดกรองด้วยขอบเขตอาคาร" className="surface space-y-3 p-4 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">การคัดกรองด้วยขอบเขตอาคาร</h2>
        <p className={`mt-1 text-sm ${decided ? "text-[var(--muted)]" : "font-medium text-amber-900"}`} role={decided ? undefined : "alert"}>
          {stateText[filter.state] ?? filter.message}
        </p>
        {canRetry && (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button type="button" onClick={retry} disabled={retrying} className="action action--secondary">
              {retrying ? "กำลังดึงขอบเขตอาคาร…" : "ลองคัดกรองด้วย OSM อีกครั้ง"}
            </button>
            {retryError && <span role="status" className="text-sm text-amber-900">{retryError}</span>}
          </div>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map(([label, value, color]) => (
          <div key={label} className="rounded-lg bg-[var(--canvas)] px-3 py-2">
            <dt className="text-xs text-[var(--muted)]">{label}</dt>
            <dd className={`text-lg font-bold tabular-nums ${color}`}>{formatNumber(value, 0)} <span className="text-sm font-medium">บริเวณ</span></dd>
          </div>
        ))}
      </dl>
      <p className="text-xs leading-5 text-[var(--muted)]">
        บริเวณที่ Mask ทับขอบเขตอาคารตั้งแต่ {threshold}% ขึ้นไปถือว่าผ่าน พื้นที่รวม กำลังติดตั้ง และพลังงานคิดจากบริเวณที่ผ่านเท่านั้น
        บริเวณที่รอตรวจทานไม่ถูกนับรวม เพราะข้อมูล OSM ยังไม่พอตัดสิน
        OSM เป็นข้อมูลประกอบการคัดกรอง ไม่ใช่คำตอบที่ถูกต้องเสมอไป
        {filter.building_count !== null && filter.building_count > 0 && ` · พบอาคารใน OSM ${formatNumber(filter.building_count, 0)} หลัง`}
        {" · "}ข้อมูลอาคาร {filter.attribution}
      </p>
    </section>
  );
}
