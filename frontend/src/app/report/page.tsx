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
      <div className="surface px-5 py-10 text-center sm:py-14">
        <UIcon name="triangle-warning" size={40} className="mx-auto text-amber-600" />

        <h2 className="mt-4 text-xl font-bold">
          ไม่พบรายงานนี้
        </h2>

        <p className="mx-auto mt-2 max-w-2xl text-[var(--muted)]">
          รายการอาจถูกลบจากประวัติแล้ว หรือระบบยังเชื่อมต่อฐานข้อมูลไม่ได้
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
