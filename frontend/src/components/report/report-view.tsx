"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import UIcon from "@/components/ui/uicon";

import InvestmentSummary from "@/components/analysis/investment-summary";
import KeyFigures from "@/components/analysis/key-figures";
import OsmFilterSummary, { OsmPendingNotice } from "@/components/analysis/osm-filter-summary";
import PvgisSeasonalChart from "@/components/analysis/pvgis-seasonal-chart";
import ElectricitySavingsPanel from "@/components/report/electricity-savings-panel";
import PrintReport from "@/components/report/print-report";
import DetailPanel from "@/components/ui/detail-panel";
import ExportButtons from "@/components/ui/export-buttons";
import ScoreHelp from "@/components/ui/score-help";
import { outputUrl } from "@/lib/analysis/api";
import { formatAnalysisDate, formatNumber } from "@/lib/analysis/formatters";
import type { AnalysisRecord } from "@/lib/analysis/types";
import { analysisView, notCountedSummary } from "@/lib/analysis/view";

export default function ReportView({ record }: { record: AnalysisRecord }) {
  const [imageStatus, setImageStatus] = useState<"loading" | "ready" | "error">("loading");
  const { metadata, detection: result, analyzed_at: analyzedAt } = record;
  const view = analysisView(result);
  const { production, totals } = view;
  const detectedRegionCount = totals.count;
  const calculatedCount = production?.count ?? 0;
  const reviewHref = record.id ? `/analysis?id=${encodeURIComponent(record.id)}` : "/analysis";
  const imageSize = `${formatNumber(metadata.metadata.width, 0)} × ${formatNumber(metadata.metadata.height, 0)} px`;
  const epsg = metadata.metadata.crs_epsg ? `EPSG:${metadata.metadata.crs_epsg}` : null;
  const crs = epsg ?? metadata.metadata.crs ?? "ไม่มีข้อมูล";

  return (
    <>
      <PrintReport
        metadata={metadata}
        result={result}
        view={view}
        analyzedAt={analyzedAt}
        imageStatus={imageStatus}
      />

      <div className="no-print workspace space-y-5 sm:space-y-6">
        <header className="surface overflow-hidden">
          <div className="p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <h1 className="page-heading">รายงานผลตรวจจับแผงโซลาร์เซลล์</h1>
              <p className="mt-1 break-all text-[var(--muted)]">{metadata.filename} วิเคราะห์เมื่อ {formatAnalysisDate(analyzedAt)}</p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={imageStatus === "loading"}
              className="action action--primary"
            >
              <UIcon name="print" />
              {imageStatus === "loading" ? "กำลังโหลดภาพ…" : "พิมพ์ / บันทึกเป็น PDF"}
            </button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={reviewHref} className="action action--secondary">
              <UIcon name="arrow-left" /> กลับไปหน้าผลตรวจจับ
            </Link>
            <a href="#electricity-savings" className="action action--secondary">
              <UIcon name="bolt" /> เปรียบเทียบค่าไฟ
            </a>
            <ExportButtons record={record} view={view} />
          </div>
          {calculatedCount < detectedRegionCount && <p role="status" className="mt-3 text-sm text-[var(--muted)]">
            PVGIS คำนวณแล้ว {calculatedCount} จาก {detectedRegionCount} บริเวณ ฉบับพิมพ์ใช้ผลที่พร้อมในขณะพิมพ์
          </p>}
          <div className="mt-4 empty:hidden"><OsmPendingNotice result={result} recordId={record.id} /></div>
          {detectedRegionCount > 0 && <ScoreHelp className="mt-3" />}
          {view.allLocations.length > detectedRegionCount && (
            <p className="mt-2 text-sm text-slate-600">ไม่นับ {view.allLocations.length - detectedRegionCount} บริเวณ ({notCountedSummary(view)}) <Link href={reviewHref} className="font-semibold text-[var(--accent)] underline underline-offset-2">แก้ไขการตรวจทาน</Link></p>
          )}
          {detectedRegionCount === 0 && <p className="mt-3 text-sm text-slate-600">ไม่มีบริเวณที่นับรวมในรายงานนี้</p>}
          </div>
          <KeyFigures view={view} />
        </header>

        <figure className="surface space-y-3 p-4 sm:p-6">
          <figcaption>
            <h2 className="text-lg font-semibold">ภาพสรุปผลตรวจจับ</h2>
          </figcaption>
          {imageStatus === "error"
            ? <p className="rounded-xl bg-[var(--canvas)] p-4 text-sm text-[var(--muted)]">เปิดภาพผลตรวจจับไม่ได้</p>
            : <div className="overflow-hidden rounded-xl bg-[var(--navy)]">
              <Image
                unoptimized
                loading="eager"
                src={outputUrl(result.result_image)}
                alt="ภาพสรุปขอบเขตแผงโซลาร์เซลล์ที่ตรวจพบ"
                width={result.image_width ?? metadata.metadata.width}
                height={result.image_height ?? metadata.metadata.height}
                onLoad={() => setImageStatus("ready")}
                onError={() => setImageStatus("error")}
                className="mx-auto block h-auto max-h-[30rem] w-full object-contain"
              />
            </div>}
        </figure>

        <OsmFilterSummary result={record.detection} recordId={record.id} />

        {detectedRegionCount > 0 && (
          <>
            <InvestmentSummary view={view} />
            <PvgisSeasonalChart view={view} />
          </>
        )}

        <ElectricitySavingsPanel
          key={result.result_image}
          resultImage={result.result_image}
          months={production?.monthly}
          calculatedCount={calculatedCount}
          detectedRegionCount={detectedRegionCount}
        />

        <DetailPanel
          title="ข้อมูลไฟล์และระบบพิกัด"
          description={`ขนาดภาพ ${imageSize}${epsg ? ` · ${epsg}` : ""}`}
          icon="document"
          defaultOpen={false}
        >
          <div className="grid gap-4 lg:grid-cols-2">
            <InfoSection title="ข้อมูลไฟล์">
              <InfoRow label="ขนาดไฟล์" value={`${formatNumber(metadata.file_size_mb)} MB`} />
              <InfoRow label="ขนาดภาพ" value={imageSize} />
              <InfoRow label="จำนวนแถบข้อมูล" value={metadata.metadata.bands === undefined ? "ไม่มีข้อมูล" : String(metadata.metadata.bands)} />
              <InfoRow label="ชนิดข้อมูล" value={metadata.metadata.dtype ?? "ไม่มีข้อมูล"} />
            </InfoSection>
            <InfoSection title="ข้อมูล GeoTIFF">
              <InfoRow label="ระบบพิกัด (CRS)" value={crs} />
              <InfoRow label="ระบบพิกัดแบบฉาย" value={metadata.metadata.crs_is_projected === undefined ? "ไม่มีข้อมูล" : metadata.metadata.crs_is_projected ? "ใช่" : "ไม่ใช่"} />
              <InfoRow label="ความละเอียด (GSD)" value={`${formatNumber(metadata.metadata.gsd_x, 4)} × ${formatNumber(metadata.metadata.gsd_y, 4)} เมตร/พิกเซล`} />
              <InfoRow label="พื้นที่ต่อพิกเซล" value={metadata.metadata.pixel_area_m2 === null ? "ไม่มีข้อมูล" : `${formatNumber(metadata.metadata.pixel_area_m2, 4)} ตร.ม./พิกเซล`} />
              <InfoRow label="ขนาดส่วนภาพ" value={result.tile_size ? `${result.tile_size} × ${result.tile_size} px` : "ไม่มีข้อมูล"} />
            </InfoSection>
          </div>
        </DetailPanel>

      </div>
    </>
  );
}

function InfoSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[var(--line)] p-4 sm:p-5">
      <h2 className="text-lg font-bold text-[var(--ink)]">{title}</h2>

      <div className="mt-3 space-y-3">{children}</div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-slate-100 pb-4 last:border-b-0 last:pb-0 md:flex-row md:items-start md:justify-between">
      <div className="text-sm font-medium text-slate-500">{label}</div>

      <div className="break-words text-sm font-semibold text-slate-900 md:max-w-[65%] md:text-right">
        {value}
      </div>
    </div>
  );
}
