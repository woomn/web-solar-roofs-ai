"use client";

import { useState } from "react";
import UIcon from "@/components/ui/uicon";
import { downloadCsv, downloadGeoJson } from "@/lib/analysis/export";
import type { AnalysisRecord } from "@/lib/analysis/types";
import type { AnalysisView } from "@/lib/analysis/view";

export default function ExportButtons({ record, view }: { record: AnalysisRecord; view: AnalysisView }) {
  const [status, setStatus] = useState("");
  if (!view.allLocations.length) return null;

  async function geoJson() {
    setStatus("กำลังเตรียมไฟล์…");
    const polygons = await downloadGeoJson(record.detection, record.metadata.saved_filename, view);
    setStatus(polygons ? "" : "ดึงขอบเขตจริงไม่ได้ ไฟล์จึงมีเฉพาะจุดกึ่งกลางของแต่ละบริเวณ");
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="action action--secondary" onClick={() => downloadCsv(record.detection, view)}>
        <UIcon name="table-list" /> ดาวน์โหลด CSV
      </button>
      <button type="button" className="action action--secondary" onClick={geoJson} title="เปิดได้ใน QGIS หรือ Google Earth">
        <UIcon name="marker" /> ดาวน์โหลด GeoJSON
      </button>
      {status && <p role="status" className="text-xs text-[var(--muted)]">{status}</p>}
    </div>
  );
}
