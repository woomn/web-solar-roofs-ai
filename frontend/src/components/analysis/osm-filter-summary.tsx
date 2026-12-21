"use client";

import { useState } from "react";
import { formatNumber } from "@/lib/analysis/formatters";
import { rerunOsmFilter } from "@/lib/analysis/storage";
import type { DetectionResult } from "@/lib/analysis/types";

const stateText = {
  applied: "เทียบกับแผนที่อาคารจาก OpenStreetMap แล้ว",
  unavailable: "เชื่อมต่อแผนที่อาคาร OpenStreetMap ไม่สำเร็จ (เซิร์ฟเวอร์ภายนอกไม่ตอบ) จึงยังไม่นับพื้นที่ใดเลย กดลองอีกครั้งได้ที่ด้านบนโดยไม่ต้องตรวจจับใหม่",
  no_buildings: "แผนที่ OpenStreetMap ยังไม่มีอาคารในพื้นที่นี้ จึงยังไม่นับพื้นที่ใดเลย",
  disabled: "ปิดการเทียบกับแผนที่อาคารไว้ จึงยังไม่นับพื้นที่ใดเลย",
  not_needed: "ไม่มีบริเวณให้ตรวจ",
} as const;

/** True when the OSM step could not decide and a retry might help. */
export function osmRetryable(result: DetectionResult, recordId?: string) {
  const state = result.osm_filter?.state;
  return Boolean(recordId && result.history_saved !== false) && (state === "unavailable" || state === "no_buildings");
}

/** Runs the OSM building filter again for a saved analysis, without repeating detection. */
export function OsmRetryButton({ recordId }: { recordId: string }) {
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");

  async function retry() {
    setRetrying(true);
    setRetryError("");
    try {
      const updated = await rerunOsmFilter(recordId);
      if (updated.detection.osm_filter?.state === "unavailable") setRetryError("ยังเชื่อมต่อไม่ได้ ลองใหม่อีกครั้งในอีกสักครู่");
    } catch (error) {
      setRetryError(error instanceof Error ? error.message : "ลองใหม่ไม่สำเร็จ");
    } finally {
      setRetrying(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-3">
      <button type="button" onClick={retry} disabled={retrying} className="action action--primary">
        {retrying ? "กำลังเชื่อมต่อแผนที่อาคาร…" : "ลองเทียบกับแผนที่อาคารอีกครั้ง"}
      </button>
      {retryError && <span role="status" className="text-sm text-amber-900">{retryError}</span>}
    </span>
  );
}

/** Region counts before and after the OSM building filter (report scope 4.6-4.8). */
export default function OsmFilterSummary({ result, recordId }: { result: DetectionResult; recordId?: string }) {
  const counts = result.region_counts;
  const filter = result.osm_filter;
  if (!counts || !filter) return null;
  const decided = filter.state === "applied";
  const threshold = formatNumber(filter.overlap_threshold * 100, 0);
  const items = [
    ["โมเดลเจอทั้งหมด", "ก่อนคัดกรอง", counts.before_filter, "text-[var(--ink)]"],
    ["อยู่บนอาคาร · นับรวม", "accepted", counts.accepted, "text-emerald-800"],
    ["ไม่อยู่บนอาคาร · ไม่นับ", "rejected", counts.rejected, "text-red-800"],
    ["ยังตรวจไม่ได้ · ไม่นับ", "needs_review", counts.needs_review, "text-amber-800"],
  ] as const;

  return (
    <section aria-label="ผลการคัดกรองด้วยขอบเขตอาคาร" className="surface space-y-3 p-4 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">ตรวจว่าอยู่บนหลังคาอาคารจริงหรือไม่</h2>
        <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
          ระบบเทียบแต่ละบริเวณกับแผนที่อาคารจาก OpenStreetMap (OSM) ถ้าทับอาคารตั้งแต่ {threshold}% ขึ้นไปจึงนับรวม
          เพื่อตัดสิ่งที่ไม่ใช่หลังคา เช่น ลานจอดรถหรือพื้นดิน
        </p>
        <p className={`mt-2 text-sm ${decided ? "text-[var(--muted)]" : "rounded-lg bg-amber-50 px-3 py-2 font-medium text-amber-900"}`} role={decided ? undefined : "alert"}>
          {stateText[filter.state] ?? filter.message}
        </p>
        {/* With regions waiting, the notice beside the totals carries the retry button. */}
        {osmRetryable(result, recordId) && counts.needs_review === 0 && <div className="mt-2"><OsmRetryButton recordId={recordId!} /></div>}
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map(([label, term, value, color]) => (
          <div key={label} className="rounded-lg bg-[var(--canvas)] px-3 py-2">
            <dt className="text-xs text-[var(--muted)]">{label} <span className="opacity-70">({term})</span></dt>
            <dd className={`text-lg font-bold tabular-nums ${color}`}>{formatNumber(value, 0)} <span className="text-sm font-medium">บริเวณ</span></dd>
          </div>
        ))}
      </dl>
      <p className="text-xs leading-5 text-[var(--muted)]">
        พื้นที่รวม กำลังติดตั้ง และพลังงาน คิดจากบริเวณที่อยู่บนอาคารเท่านั้น
        แผนที่ OSM อาจยังไม่มีอาคารบางหลัง จึงควรดูบนภาพประกอบด้วย
        {filter.building_count !== null && filter.building_count > 0 && ` · พบอาคารในแผนที่ ${formatNumber(filter.building_count, 0)} หลัง`}
        {" · "}ข้อมูลอาคาร {filter.attribution}
      </p>
    </section>
  );
}

/** Explains near the totals why they are zero when the OSM step could not run, so it does not look broken. */
export function OsmPendingNotice({ result, recordId }: { result: DetectionResult; recordId?: string }) {
  const state = result.osm_filter?.state;
  const waiting = result.region_counts?.needs_review ?? 0;
  if (!state || state === "applied" || state === "not_needed" || waiting === 0) return null;
  return (
    <div role="alert" className="mt-3 space-y-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-950">
      <p>
        <strong>ตัวเลขยังเป็น 0 เพราะยังตรวจกับแผนที่อาคารไม่ได้ ไม่ใช่ระบบเสีย</strong>
        {" "}โมเดลเจอแล้ว {formatNumber(waiting, 0)} บริเวณ แต่จะนับรวมเมื่อยืนยันได้ว่าอยู่บนอาคาร
        {state === "unavailable" ? " ตอนนี้เซิร์ฟเวอร์แผนที่ OpenStreetMap ไม่ตอบ" : ""}
      </p>
      {osmRetryable(result, recordId) && <OsmRetryButton recordId={recordId!} />}
    </div>
  );
}
