"use client";

import { useState } from "react";
import Notice from "@/components/ui/notice";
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
      {retryError && <span role="status" className="text-sm font-medium text-[var(--ink)]">{retryError}</span>}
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
    ["โมเดลเจอทั้งหมด", "before_filter", counts.before_filter, "text-[var(--ink)]"],
    ["อยู่บนอาคาร นับรวม", "accepted", counts.accepted, "text-emerald-800"],
    ["ไม่อยู่บนอาคาร ไม่นับ", "rejected", counts.rejected, "text-red-800"],
    ["ยังตรวจไม่ได้ ไม่นับ", "needs_review", counts.needs_review, "text-amber-800"],
  ] as const;

  return (
    <section aria-label="ผลการคัดกรองด้วยขอบเขตอาคาร" className="surface space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-lg font-semibold">อยู่บนหลังคาอาคารจริงหรือไม่</h2>
        <p className="text-sm text-[var(--muted)]">
          {filter.building_count !== null && filter.building_count > 0 && `อาคารในแผนที่ ${formatNumber(filter.building_count, 0)} หลัง `}
          {filter.attribution}
        </p>
      </div>
      {!decided && counts.needs_review === 0 && <Notice role="alert" title={stateText[filter.state] ?? filter.message} />}
      {/* With regions waiting, the notice beside the totals carries the retry button. */}
      {osmRetryable(result, recordId) && counts.needs_review === 0 && <OsmRetryButton recordId={recordId!} />}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        {items.map(([label, term, value, color]) => (
          <div key={term}>
            <dt className="text-sm text-[var(--muted)]">{label}</dt>
            <dd className={`text-2xl font-bold tabular-nums ${color}`}>{formatNumber(value, 0)}</dd>
          </div>
        ))}
      </dl>
      <details className="text-sm text-[var(--muted)]">
        <summary className="w-fit cursor-pointer font-medium text-[var(--accent)]">ระบบตรวจอย่างไร</summary>
        <p className="mt-1 max-w-3xl">
          เทียบแต่ละบริเวณกับแผนที่อาคารจาก OpenStreetMap (OSM) ถ้าทับอาคารตั้งแต่ {threshold}% ขึ้นไปจึงนับรวม (accepted)
          ไม่ถึงเกณฑ์จะไม่นับ (rejected) และถ้ายังตรวจไม่ได้จะรอตรวจทาน (needs_review)
          พื้นที่ กำลังติดตั้ง และพลังงานคิดจากบริเวณที่นับรวมเท่านั้น แผนที่ OSM อาจยังไม่มีอาคารบางหลัง จึงควรดูภาพประกอบ
        </p>
      </details>
    </section>
  );
}

/** Explains near the totals why they are zero when the OSM step could not run, so it does not look broken. */
export function OsmPendingNotice({ result, recordId }: { result: DetectionResult; recordId?: string }) {
  const state = result.osm_filter?.state;
  const waiting = result.region_counts?.needs_review ?? 0;
  if (!state || state === "applied" || state === "not_needed" || waiting === 0) return null;
  return (
    <Notice role="alert" title="ยังไม่ได้เทียบกับแผนที่อาคาร ตัวเลขจึงยังเป็น 0">
      <p>
        โมเดลเจอแล้ว {formatNumber(waiting, 0)} บริเวณ จะนับรวมเมื่อยืนยันได้ว่าอยู่บนอาคาร{" "}
        {state === "unavailable" ? "ตอนนี้เซิร์ฟเวอร์ OpenStreetMap ไม่ตอบ"
          : state === "no_buildings" ? "แต่แผนที่ยังไม่มีอาคารในพื้นที่นี้"
          : "แต่ปิดการเทียบกับแผนที่ไว้"}
      </p>
      {osmRetryable(result, recordId) && <OsmRetryButton recordId={recordId!} />}
    </Notice>
  );
}
