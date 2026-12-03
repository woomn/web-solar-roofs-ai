"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import UIcon from "@/components/ui/uicon";

import ReportView from "@/components/report/report-view";
import { readAnalysis, useStorageReady } from "@/lib/analysis/storage";

export default function ReportPage() {
  return <Suspense fallback={<p role="status">กำลังเปิดรายงาน…</p>}><ReportSelection /></Suspense>;
}

function ReportSelection() {
  const params = useSearchParams();
  const ready = useStorageReady();
  if (!ready) return <p role="status">กำลังเปิดรายงาน…</p>;
  const id = params.get("id");
  const record = readAnalysis(id);

  if (!record) {
    const latest = id ? readAnalysis(null) : null;
    return (
      <div className="rounded-[32px] border border-slate-200 bg-white p-10 text-center shadow-sm">
        <UIcon name="triangle-warning" size={56} className="mx-auto text-amber-500" />

        <h2 className="mt-5 text-2xl font-bold text-slate-900">
          ไม่พบรายงานในเบราว์เซอร์นี้
        </h2>

        <p className="mx-auto mt-3 max-w-2xl text-slate-500">
          หากเปิดจากลิงก์ประวัติ รายการอาจอยู่ในเบราว์เซอร์อื่นหรือถูกลบแล้ว
        </p>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {latest && <Link href="/report?view=electricity-savings" className="action action--primary">เปรียบเทียบค่าไฟจากรายงานล่าสุด</Link>}
          <Link href="/history" className="action action--secondary">ดูประวัติการวิเคราะห์</Link>
          <Link href="/upload" className="action action--secondary">อัปโหลดภาพใหม่</Link>
        </div>
      </div>
    );
  }

  return <ReportView key={record.detection.result_image} record={record} />;
}
