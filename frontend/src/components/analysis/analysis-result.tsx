"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import UIcon from "@/components/ui/uicon";
import DetectionImageViewer from "@/components/analysis/detection-image-viewer";
import KeyFigures from "@/components/analysis/key-figures";
import OsmFilterSummary, { OsmPendingNotice } from "@/components/analysis/osm-filter-summary";
import ReportLocationTable from "@/components/report/report-location-table";
import ExportButtons from "@/components/ui/export-buttons";
import { readAnalysis, useStorageReady } from "@/lib/analysis/storage";
import { analysisView } from "@/lib/analysis/view";

const title = "ผลตรวจจับแผงโซลาร์เซลล์";

export default function AnalysisResult() {
  const id = useSearchParams().get("id");
  const ready = useStorageReady();
  if (!ready) return <p role="status" className="text-[var(--muted)]">กำลังโหลดผลการวิเคราะห์…</p>;
  const record = readAnalysis(id);

  if (!record) {
    return (
      <>
        <h1 className="page-heading">{title}</h1>
        <div className="surface px-5 py-10 text-center sm:py-14">
          <span className="mx-auto mb-4 grid size-12 place-items-center rounded-xl bg-[var(--wash)] text-[var(--accent)]">
            <UIcon name="chart-histogram" size={24} />
          </span>
          <h2 className="text-xl font-bold">{id ? "ไม่พบผลของรายการนี้" : "ยังไม่มีผลการวิเคราะห์"}</h2>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{id ? "รายการอาจถูกลบจากประวัติแล้ว หรือระบบยังเชื่อมต่อฐานข้อมูลไม่ได้" : "เลือกไฟล์ของคุณหรือใช้ภาพตัวอย่างเพื่อเริ่มต้น"}</p>
          <Link href={id ? "/history" : "/upload"} className="action action--primary mt-4">{id ? "เปิดประวัติ" : "เลือกภาพเพื่อวิเคราะห์"} <UIcon name="arrow-right" /></Link>
        </div>
      </>
    );
  }

  const { metadata, detection: result } = record;
  const count = result.region_count ?? result.panel_count;
  const locations = result.detected_locations ?? [];
  const view = analysisView(result);
  const reportHref = record.id ? `/report?id=${encodeURIComponent(record.id)}` : "/report";

  return (
    <div className="space-y-4 sm:space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="page-heading">{title}</h1>
          <p className="break-all text-[var(--muted)]">{metadata.filename}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`${reportHref}#electricity-savings`} className="action action--secondary"><UIcon name="bolt" />เปรียบเทียบค่าไฟ</Link>
          <Link href={reportHref} className="action action--primary"><UIcon name="document" />เปิดรายงาน</Link>
        </div>
      </header>

      <OsmPendingNotice result={result} recordId={record.id} />

      <DetectionImageViewer key={result.result_image} metadata={metadata} result={result} view={view} LocationTable={ReportLocationTable} showEnergy={count > 0}
        summary={count > 0 && <KeyFigures view={view} />}
        afterImage={<OsmFilterSummary result={result} recordId={record.id} />} />

      <div className="flex flex-wrap items-center gap-3">
        <ExportButtons record={record} view={view} />
        <Link href="/upload" className="action action--secondary">วิเคราะห์ไฟล์ใหม่</Link>
        {locations.length === 0 && count > 0 && <p className="text-sm text-[var(--muted)]">ผลเดิมไม่มีพิกัดรายบริเวณ</p>}
      </div>
    </div>
  );
}
