"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import UIcon from "@/components/ui/uicon";
import DetectionImageViewer from "@/components/analysis/detection-image-viewer";
import OsmFilterSummary, { OsmPendingNotice } from "@/components/analysis/osm-filter-summary";
import ReportLocationTable from "@/components/report/report-location-table";
import ExportButtons from "@/components/ui/export-buttons";
import ScoreHelp from "@/components/ui/score-help";
import { formatNumber } from "@/lib/analysis/formatters";
import { readAnalysis, useStorageReady } from "@/lib/analysis/storage";
import { analysisView, notCountedSummary } from "@/lib/analysis/view";

export default function AnalysisResult() {
  const id = useSearchParams().get("id");
  const ready = useStorageReady();
  if (!ready) return <p role="status" className="text-[var(--muted)]">กำลังโหลดผลการวิเคราะห์…</p>;
  const record = readAnalysis(id);

  if (!record) {
    return (
      <div className="surface px-5 py-10 text-center sm:py-14">
        <span className="mx-auto mb-4 grid size-12 place-items-center rounded-xl bg-[var(--wash)] text-[var(--accent)]">
          <UIcon name="chart-histogram" size={24} />
        </span>
        <h2 className="text-xl font-bold">{id ? "ไม่พบผลของรายการนี้" : "ยังไม่มีผลการวิเคราะห์"}</h2>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{id ? "รายการอาจถูกลบจากประวัติแล้ว หรือระบบยังเชื่อมต่อฐานข้อมูลไม่ได้" : "เลือกไฟล์ของคุณหรือใช้ภาพตัวอย่างเพื่อเริ่มต้น"}</p>
        <Link href={id ? "/history" : "/upload"} className="action action--primary mt-4">{id ? "เปิดประวัติ" : "เลือกภาพเพื่อวิเคราะห์"} <UIcon name="arrow-right" /></Link>
      </div>
    );
  }

  const { metadata, detection: result } = record;
  const count = result.region_count ?? result.panel_count;
  const locations = result.detected_locations ?? [];
  const view = analysisView(result);
  const { totals } = view;
  const reportHref = record.id ? `/report?id=${encodeURIComponent(record.id)}` : "/report";

  return (
    <div className="space-y-4 sm:space-y-6">
      <section className="surface overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 p-4 sm:p-6">
          <div className="min-w-0">
            <p className="break-all text-sm font-semibold text-[var(--accent)]">{metadata.filename}</p>
            <h2 className="mt-1 text-xl font-bold text-[var(--ink)] sm:text-2xl" aria-live="polite">
              {count ? `โมเดลเจอ ${formatNumber(count, 0)} บริเวณที่อาจเป็นแผงโซลาร์` : "โมเดลไม่พบผลที่ผ่านเกณฑ์ในภาพนี้"}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">
              {count
                ? "ระบบนับรวมเฉพาะบริเวณที่อยู่บนหลังคาอาคาร ดูแต่ละบริเวณบนภาพด้านล่าง ถ้าอันไหนไม่ใช่แผง ให้เอาเครื่องหมายถูกออก"
                : "ลองตรวจว่าภาพครอบคลุมตำแหน่งที่ต้องการและเห็นรายละเอียดของแผงชัดเจน"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={reportHref} className="action action--primary"><UIcon name="document" />เปิดรายงาน</Link>
            <Link href={`${reportHref}#electricity-savings`} className="action action--secondary">
              <UIcon name="bolt" /> เปรียบเทียบค่าไฟ
            </Link>
          </div>
        </div>
        {count > 0 && (
          <div className="border-t border-[var(--line)] bg-[var(--canvas)] px-4 py-3 sm:px-6">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-5">
              <div><dt className="text-xs text-[var(--muted)]">บริเวณที่นับรวม</dt><dd className="text-lg font-bold tabular-nums">{formatNumber(totals.count, 0)} <span className="text-sm font-medium">/ {formatNumber(count, 0)}</span></dd></div>
              <div><dt className="text-xs text-[var(--muted)]">คะแนนโมเดลเฉลี่ย</dt><dd className="text-lg font-bold tabular-nums">{totals.averageConfidence === null ? "—" : `${formatNumber(totals.averageConfidence, 0)}%`}</dd></div>
              <div><dt className="text-xs text-[var(--muted)]">พื้นที่ที่นับรวม</dt><dd className="text-lg font-bold tabular-nums">{formatNumber(totals.areaM2, 1)} <span className="text-sm font-medium">ตร.ม.</span></dd></div>
              <div><dt className="text-xs text-[var(--muted)]">ขนาดระบบโซลาร์โดยประมาณ</dt><dd className="text-lg font-bold tabular-nums">{formatNumber(totals.capacityKwp, 1)} <span className="text-sm font-medium">kWp</span></dd></div>
            </dl>
            <OsmPendingNotice result={result} recordId={record.id} />
            {notCountedSummary(view) && <p className="mt-2 text-xs text-[var(--muted)]">ไม่นับ: {notCountedSummary(view)}</p>}
            <ScoreHelp className="mt-2" />
          </div>
        )}
      </section>

      <OsmFilterSummary result={result} recordId={record.id} />

      <DetectionImageViewer key={result.result_image} metadata={metadata} result={result} view={view} LocationTable={ReportLocationTable} showEnergy={count > 0} />

      <div className="flex flex-wrap items-center gap-3">
        <ExportButtons record={record} view={view} />
        <Link href="/upload" className="action action--secondary">วิเคราะห์ไฟล์ใหม่</Link>
        {locations.length === 0 && count > 0 && <p className="text-sm text-[var(--muted)]">ผลเดิมไม่มีพิกัดรายบริเวณ</p>}
      </div>
    </div>
  );
}
