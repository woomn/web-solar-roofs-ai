"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import UIcon from "@/components/ui/uicon";

import PvgisSeasonalChart from "@/components/analysis/pvgis-seasonal-chart";
import ElectricitySavingsPanel from "@/components/report/electricity-savings-panel";
import PrintReport from "@/components/report/print-report";
import DetailPanel from "@/components/ui/detail-panel";
import { outputUrl } from "@/lib/analysis/api";
import { formatAnalysisDate, formatNumber } from "@/lib/analysis/formatters";
import { regionalProduction } from "@/lib/analysis/pvgis";
import { readPvgis } from "@/lib/analysis/storage";
import type { AnalysisRecord } from "@/lib/analysis/types";

export default function ReportView({ record }: { record: AnalysisRecord }) {
  const [imageStatus, setImageStatus] = useState<"loading" | "ready" | "error">("loading");
  const { metadata, detection: result, analyzed_at: analyzedAt } = record;
  const detectedRegionCount = result.region_count ?? result.panel_count;
  const locations = result.detected_locations ?? [];
  const pvgis = readPvgis(result.result_image);
  const production = regionalProduction(locations, pvgis.regions);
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
        detectedRegionCount={detectedRegionCount}
        locations={locations}
        analyzedAt={analyzedAt}
        imageStatus={imageStatus}
        pvgis={pvgis}
      />

      <div className="no-print workspace space-y-5 sm:space-y-6">
        <header className="surface p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="page-heading">รายงานผลตรวจจับแผงโซลาร์เซลล์</h1>
              <p className="mt-2 break-all text-sm font-medium text-slate-700">{metadata.filename}</p>
              <p className="mt-1 text-sm text-slate-600">วิเคราะห์เมื่อ {formatAnalysisDate(analyzedAt)}</p>
            </div>
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <a href="#electricity-savings" className="action action--secondary">
                  <UIcon name="bolt" /> เปรียบเทียบค่าไฟ
                </a>
                <Link href={reviewHref} className="action action--secondary">
                  <UIcon name="arrow-left" /> กลับไปหน้าผลตรวจจับ
                </Link>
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
              {detectedRegionCount > 0 && <p role="status" className="max-w-64 text-xs leading-5 text-[var(--muted)]">
                ผล PVGIS พร้อม {calculatedCount} จาก {detectedRegionCount} บริเวณ
                {calculatedCount < detectedRegionCount && " · ฉบับพิมพ์ใช้ผลที่พร้อมในขณะพิมพ์"}
              </p>}
            </div>
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-4">
            {[
              ["บริเวณที่พบ", formatNumber(detectedRegionCount, 0)],
              ["คะแนนโมเดลเฉลี่ย", detectedRegionCount ? `${formatNumber(result.confidence)}%` : "—"],
              ["พื้นที่ที่ตรวจพบ", `${formatNumber(result.detected_area_m2, 1)} ตร.ม.`],
              ["พลังงานโดยประมาณต่อปี", production ? `${formatNumber(production.yearlyKwh)} kWh` : "—"],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-slate-600">{label}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums text-slate-950">{value}</dd>
              </div>
            ))}
          </dl>
          {detectedRegionCount === 0 && <p className="mt-3 text-sm text-slate-600">โมเดลไม่พบผลที่ผ่านเกณฑ์ในภาพนี้</p>}
        </header>

        {detectedRegionCount > 0 && (
          <PvgisSeasonalChart resultImage={result.result_image} locations={locations} estimate={production} />
        )}

        <ElectricitySavingsPanel
          key={result.result_image}
          resultImage={result.result_image}
          months={production?.monthly}
          calculatedCount={calculatedCount}
          detectedRegionCount={detectedRegionCount}
        />

        <figure className="surface space-y-3 p-4 sm:p-6">
          <figcaption>
            <h2 className="font-semibold">ภาพสรุปผลตรวจจับ</h2>
          </figcaption>
          {imageStatus === "error"
            ? <p className="rounded-xl bg-[var(--canvas)] p-4 text-sm text-[var(--muted)]">เปิดภาพผลตรวจจับไม่ได้</p>
            : <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--canvas)]">
              <Image
                unoptimized
                loading="eager"
                src={outputUrl(result.result_image)}
                alt="ภาพสรุปขอบเขตแผงโซลาร์เซลล์ที่ตรวจพบ"
                width={result.image_width ?? metadata.metadata.width}
                height={result.image_height ?? metadata.metadata.height}
                onLoad={() => setImageStatus("ready")}
                onError={() => setImageStatus("error")}
                className="mx-auto block h-auto max-h-72 w-full object-contain"
              />
            </div>}
        </figure>

        <DetailPanel
          title="ข้อมูลไฟล์และระบบพิกัด"
          description={`ขนาดภาพ ${imageSize}${epsg ? ` · ${epsg}` : ""}`}
          icon="document"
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
