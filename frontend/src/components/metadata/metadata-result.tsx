"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Notice from "@/components/ui/notice";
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
  const [historyWarning, setHistoryWarning] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!loading) return;
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [loading]);

  async function detect() {
    if (!pending || loading) return;
    setLoading(true);
    setElapsed(0);
    setError("");
    controller.current = new AbortController();
    try {
      const result = await runAnalysis(pending, controller.current.signal);
      if (result.history_saved) router.push("/analysis");
      else setHistoryWarning(result.history_error ?? "บันทึกผลลงฐานข้อมูลไม่สำเร็จ");
    } catch (failure) {
      if (failure instanceof Error && failure.name === "AbortError") setError("ยกเลิกการตรวจจับแล้ว กดเริ่มตรวจจับเพื่อลองใหม่");
      else setError(failure instanceof Error ? failure.message : "ตรวจจับไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setLoading(false);
      controller.current = null;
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
  // Mirrors the backend tiling: 1024 px tiles that overlap by 128 px.
  const tilesAcross = (size: number) => Math.max(1, Math.ceil((size - 128) / 896));
  const tileCount = tilesAcross(metadata.width) * tilesAcross(metadata.height);
  return (
    <div className="space-y-4" aria-busy={loading}>
      <section className="surface space-y-5 p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${validation.is_valid ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>
            {validation.is_valid ? <UIcon name="check-circle" size={24} /> : <UIcon name="triangle-warning" size={24} />}
          </span>
          <div className="min-w-0">
            <h2 className="text-xl font-bold">{validation.is_valid ? "ไฟล์ผ่านการตรวจสอบ" : "ไฟล์ไม่ผ่านการตรวจสอบ"}</h2>
            <p className="break-all text-[var(--muted)]">{data.filename}</p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-[var(--line)] py-4 lg:grid-cols-4">
          {[
            ["ขนาดภาพ", `${formatNumber(metadata.width, 0)} × ${formatNumber(metadata.height, 0)}`, "px"],
            ["ความละเอียด (GSD)", formatNumber(metadata.gsd_x, 2), "ม./พิกเซล"],
            ["พื้นที่ในภาพ", metadata.image_area_m2 === undefined ? "—" : formatNumber(metadata.image_area_m2, 0), "ตร.ม."],
            ["ขนาดไฟล์", formatNumber(data.file_size_mb, 1), "MB"],
          ].map(([label, value, unit]) => (
            <div key={label}>
              <dt className="text-sm text-[var(--muted)]">{label}</dt>
              <dd className="text-xl font-bold tabular-nums text-[var(--ink)] sm:text-2xl">{value} <span className="text-base font-medium">{unit}</span></dd>
            </div>
          ))}
        </dl>
        {validation.errors.map((message) => <Notice key={message} title={message} tone="error" />)}
        {validation.warnings.map((message) => message.startsWith("GSD ต่ำกว่า") ? (
          <Notice key={message} title="ภาพละเอียดกว่าช่วงที่แนะนำ">
            <p>ตรวจจับได้ตามปกติ แต่อาจพบแผงน้อยลง ควรดูผลเทียบกับภาพ</p>
            <details>
              <summary className="w-fit cursor-pointer font-medium text-[var(--accent)]">เพราะอะไร</summary>
              <p className="mt-1">{message}</p>
              <p className="mt-1">GSD คือพื้นที่จริงที่ 1 พิกเซลครอบคลุม เช่น 0.3 คือกว้าง 30 ซม. ภาพที่ละเอียดกว่าตอนฝึกโมเดลทำให้แผงดูใหญ่กว่าที่โมเดลคุ้นเคย</p>
            </details>
          </Notice>
        ) : <Notice key={message} title={message} />)}
        <div className="flex flex-wrap items-center gap-4">
          {validation.is_valid && (pending ? (
            <button type="button" onClick={detect} disabled={loading} className="action action--primary">
              {loading ? <UIcon name="spinner" className="motion-safe:animate-spin" /> : <UIcon name="arrow-right" />}
              {loading ? "กำลังตรวจจับ…" : error ? "ลองตรวจจับอีกครั้ง" : "เริ่มตรวจจับ"}
            </button>
          ) : (
            <Link href="/analysis" className="action action--primary">ดูผลตรวจจับ</Link>
          ))}
          {loading
            ? <button type="button" onClick={() => controller.current?.abort()} className="action action--secondary">ยกเลิก</button>
            : <Link href="/upload" className="action action--secondary">เลือกไฟล์อื่น</Link>}
        </div>
        {validation.is_valid && pending && !loading && (
          <p className="text-sm text-[var(--muted)]">ระบบจะแบ่งภาพตรวจ {tileCount} ส่วน แล้วส่งพิกัดแผงที่พบไปคำนวณพลังงานกับ PVGIS</p>
        )}
        {loading && (
          <div role="status" className="space-y-1 text-sm text-[var(--accent)]">
            <p>กำลังตรวจจับ {tileCount} ส่วนภาพและสร้างภาพผลลัพธ์ · ผ่านไป {elapsed} วินาที</p>
            <p className="text-xs text-[var(--muted)]">ปิดหน้านี้ได้ถ้ารอนาน แต่ผลจะไม่ถูกบันทึก ต้องกดเริ่มตรวจจับใหม่</p>
          </div>
        )}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error}</p>}
        {historyWarning && (
          <Notice role="alert" title="ผลพร้อมแล้ว แต่ยังไม่ถูกบันทึกในประวัติ">
            <p>{historyWarning} <Link href="/analysis" className="font-semibold text-[var(--accent)] underline underline-offset-2">ดูผลตรวจจับ</Link></p>
          </Notice>
        )}
      </section>
      <details className="surface p-4 sm:p-6">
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
