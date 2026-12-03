"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import UIcon from "@/components/ui/uicon";
import { runAnalysis } from "@/lib/analysis/api";
import { formatNumber } from "@/lib/analysis/formatters";
import { readLatest, readPending, useStorageReady } from "@/lib/analysis/storage";

export default function MetadataResult() {
  const router = useRouter();
  const ready = useStorageReady();
  const pending = ready ? readPending() : null;
  const data = ready ? pending ?? readLatest()?.metadata ?? null : null;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [historyWarning, setHistoryWarning] = useState(false);

  async function detect() {
    if (!pending || loading) return;
    setLoading(true);
    setError("");
    try {
      const historySaved = await runAnalysis(pending);
      if (historySaved) router.push("/analysis");
      else setHistoryWarning(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "ตรวจจับไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setLoading(false);
    }
  }

  if (!ready) return <p role="status" className="text-[var(--muted)]">กำลังโหลดข้อมูลภาพ…</p>;
  if (!data) return (
    <section className="surface space-y-3 p-6 sm:p-8">
      <h2 className="text-xl font-bold">ยังไม่มีข้อมูลภาพ</h2>
      <p className="text-sm text-[var(--muted)]">เลือกไฟล์ GeoTIFF เพื่อเริ่มตรวจข้อมูลภาพ</p>
      <Link href="/upload" className="action action--primary">เลือกไฟล์ GeoTIFF <UIcon name="arrow-right" /></Link>
    </section>
  );

  const { metadata, validation } = data;
  return (
    <div className="space-y-4" aria-busy={loading}>
      <section className="surface space-y-4 p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${validation.is_valid ? "bg-[var(--wash)] text-[var(--accent)]" : "bg-red-50 text-red-800"}`}>
            {validation.is_valid ? <UIcon name="check-circle" size={24} /> : <UIcon name="triangle-warning" size={24} />}
          </span>
          <div className="min-w-0">
            <h2 className="text-xl font-bold">{validation.is_valid ? "ไฟล์ผ่านการตรวจสอบ" : "ไฟล์ไม่ผ่านการตรวจสอบ"}</h2>
            <p className="mt-1 break-all text-sm font-medium text-[var(--ink)]">{data.filename}</p>
            <p className="text-sm text-[var(--muted)]">{metadata.width} × {metadata.height} px · {formatNumber(data.file_size_mb)} MB</p>
          </div>
        </div>
        {[...validation.errors, ...validation.warnings].length > 0 && (
          <ul className="list-disc space-y-1 rounded-xl bg-amber-50 p-4 pl-8 text-sm text-amber-950">
            {[...validation.errors, ...validation.warnings].map((message) => <li key={message}>{message}</li>)}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-4">
          {validation.is_valid && (pending ? (
            <button type="button" onClick={detect} disabled={loading} className="action action--primary">
              {loading ? <UIcon name="spinner" className="motion-safe:animate-spin" /> : <UIcon name="arrow-right" />}
              {loading ? "กำลังตรวจจับ…" : error ? "ลองตรวจจับอีกครั้ง" : "เริ่มตรวจจับ"}
            </button>
          ) : (
            <Link href="/analysis" className="action action--primary">ดูผลตรวจจับ</Link>
          ))}
          <Link href="/upload" className="action action--secondary">เลือกไฟล์อื่น</Link>
        </div>
        {validation.is_valid && pending && (
          <p className="text-xs leading-5 text-[var(--muted)]">เมื่อพบแผง ระบบจะส่งพิกัดและกำลังติดตั้งโดยประมาณไปยัง PVGIS เพื่อคำนวณผลผลิตโดยอัตโนมัติ</p>
        )}
        {loading && <p role="status" className="text-sm text-[var(--accent)]">กำลังตรวจจับและสร้างภาพผลลัพธ์ เวลาที่ใช้ขึ้นอยู่กับขนาดภาพ</p>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error}</p>}
        {historyWarning && <p role="alert" className="text-sm text-amber-900">ผลล่าสุดพร้อมเปิดดูแล้ว แต่เบราว์เซอร์บันทึกประวัติไม่ได้</p>}
      </section>
      <details open className="surface p-4 sm:p-6">
        <summary className="cursor-pointer font-semibold">รายละเอียด GeoTIFF</summary>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          {[
            ["ชนิดข้อมูล", `${metadata.driver} · ${metadata.dtype} · ${metadata.bands} bands`],
            ["ระบบพิกัด", metadata.crs ?? "ไม่มีข้อมูล"],
            ["หน่วยของ CRS", metadata.crs_unit ?? "ไม่มีข้อมูล"],
            ["ความละเอียดในระบบพิกัดภาพ (GSD)", `${formatNumber(metadata.gsd_x, 4)} × ${formatNumber(metadata.gsd_y, 4)} เมตร/พิกเซล`],
            ["พื้นที่ภาพบนพื้นดินโดยประมาณ", metadata.image_area_m2 === undefined ? "ไม่มีข้อมูล" : `${formatNumber(metadata.image_area_m2, 1)} ตร.ม.`],
            ["ขอบเขตภาพ (ซ้าย ล่าง ขวา บน)", [metadata.bounds.left, metadata.bounds.bottom, metadata.bounds.right, metadata.bounds.top].map((value) => formatNumber(value, 3)).join(" · ")],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl bg-slate-50 p-3">
              <dt className="text-slate-600">{label}</dt>
              <dd className="mt-1 break-words font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}
