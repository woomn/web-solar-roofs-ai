"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDropzone, type FileRejection } from "react-dropzone";
import UIcon from "@/components/ui/uicon";
import { solarRequest, uploadGeoTiff } from "@/lib/analysis/api";
import { formatNumber } from "@/lib/analysis/formatters";
import { readPending, useStorageReady, writePending } from "@/lib/analysis/storage";
import type { GeoTiffAnalysis, UploadRequirements } from "@/lib/analysis/types";

export default function UploadBox() {
  const router = useRouter();
  const storageReady = useStorageReady();
  const pending = storageReady ? readPending() : null;
  const [file, setFile] = useState<File | null>(null);
  const [requirements, setRequirements] = useState<UploadRequirements | null>(null);
  const [loading, setLoading] = useState<"upload" | "sample" | null>(null);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    solarRequest<UploadRequirements>("requirements", { signal: controller.signal })
      .then(setRequirements)
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const onDrop = useCallback((files: File[], rejected: FileRejection[]) => {
    if (rejected.length) {
      setFile(null);
      setError(rejected.some(({ errors }) => errors.some(({ code }) => code === "too-many-files"))
        ? "เลือกได้ครั้งละหนึ่งไฟล์"
        : "กรุณาเลือกไฟล์ GeoTIFF ที่ลงท้ายด้วย .tif หรือ .tiff");
      return;
    }
    if (files[0]) {
      setFile(files[0]);
      setError("");
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive, inputRef } = useDropzone({
    onDrop,
    accept: { "image/tiff": [".tif", ".tiff"], "application/octet-stream": [".tif", ".tiff"] },
    multiple: false,
    disabled: Boolean(loading),
    noClick: true,
    noKeyboard: true,
  });

  function clearFile() {
    setFile(null);
    setError("");
    if (inputRef.current) inputRef.current.value = "";
  }

  async function checkFile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    await loadMetadata("upload", form);
  }

  async function loadMetadata(source: "upload" | "sample", body?: FormData) {
    if (loading) return;
    setLoading(source);
    setError("");
    try {
      const data = source === "sample" || !body
        ? await solarRequest<GeoTiffAnalysis>("sample-geotiff", { method: "POST" })
        : await uploadGeoTiff<GeoTiffAnalysis>(body, setProgress);
      try {
        writePending(data);
      } catch {
        throw new Error("เบราว์เซอร์บันทึกงานนี้ไม่ได้ กรุณาตรวจการตั้งค่าพื้นที่จัดเก็บแล้วลองใหม่");
      }
      router.push("/metadata");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "ตรวจไฟล์ไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setLoading(null);
      setProgress(null);
    }
  }

  return (
    <form onSubmit={checkFile} className="space-y-4" aria-busy={Boolean(loading)}>
      {pending && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--wash)] px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-[var(--navy)]">มีงานที่ยังไม่ได้ตรวจจับ</p>
            <p className="break-all text-sm text-[var(--muted)]">{pending.filename}</p>
          </div>
          <Link href="/metadata" className="action action--secondary">ทำงานต่อ <UIcon name="arrow-right" /></Link>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-label="อัปโหลดไฟล์ GeoTIFF" className="surface flex flex-col p-4 sm:p-6">
          <div {...getRootProps()} className={`flex flex-1 flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-10 text-center transition sm:px-6 sm:py-16 ${isDragActive ? "border-[var(--accent)] bg-[var(--wash)]" : "border-[var(--line)] bg-[var(--canvas)]"}`}>
            <div className="mb-4 grid size-16 place-items-center rounded-full bg-[var(--navy)] text-[var(--sun)]">
              {file ? <UIcon name="check-circle" size={30} /> : <UIcon name="cloud-upload" size={30} />}
            </div>
            <p className="break-all text-xl font-bold text-[var(--ink)] sm:text-2xl">{file ? file.name : "ลากไฟล์ GeoTIFF มาวางที่นี่"}</p>
            <p className="mt-1 text-[var(--muted)]">
              {file ? `${formatNumber(file.size / 1024 / 1024, 2)} MB` : "รองรับ .tif และ .tiff ครั้งละหนึ่งไฟล์"}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <label className={`action ${file ? "action--secondary" : "action--primary"} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--accent)] ${loading ? "cursor-not-allowed opacity-50" : ""}`}>
                {file ? "เลือกไฟล์อื่น" : "เลือกไฟล์ GeoTIFF"}
                <input {...getInputProps({ style: undefined, className: "sr-only", disabled: Boolean(loading), "aria-describedby": "file-requirements" })} />
              </label>
              {file && (
                <button type="button" disabled={Boolean(loading)} onClick={clearFile} className="action action--secondary" aria-label="ล้างไฟล์ที่เลือก">
                  <UIcon name="cross-small" />
                </button>
              )}
              {!file && requirements?.sample_available && (
                <button type="button" onClick={() => loadMetadata("sample")} disabled={Boolean(loading)} className="action action--secondary">
                  <UIcon name="picture" />
                  {loading === "sample" ? "กำลังเปิดภาพตัวอย่าง…" : "ลองด้วยภาพตัวอย่าง"}
                </button>
              )}
            </div>
          </div>
          {error && <p role="alert" className="mt-4 whitespace-pre-line rounded-xl bg-red-50 p-3 text-sm leading-6 font-medium text-red-900">{error}</p>}
          {(file || loading) && <div className="mt-4 flex flex-wrap items-center gap-3">
            {file && <button type="submit" disabled={Boolean(loading)} className="action action--primary">
              {loading === "upload" ? <UIcon name="spinner" className="motion-safe:animate-spin" /> : <UIcon name="arrow-right" />}
              {loading === "upload" ? "กำลังตรวจไฟล์…" : "ตรวจข้อมูลภาพ"}
            </button>}
            {loading && <span role="status" className="text-sm text-[var(--muted)]">
              {progress !== null && progress < 1 ? `กำลังอัปโหลด ${Math.round(progress * 100)}%` : "กำลังตรวจข้อมูลภาพ กรุณารอ"}
            </span>}
          </div>}
          {loading === "upload" && progress !== null && (
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--line)]" role="progressbar" aria-label="ความคืบหน้าการอัปโหลด" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
              <div className="h-full rounded-full bg-[var(--accent)] transition-[width]" style={{ width: `${progress * 100}%` }} />
            </div>
          )}
        </section>

        <aside className="surface p-4 sm:p-6">
          <div id="file-requirements">
            <h2 className="text-lg font-bold text-[var(--ink)]">ไฟล์ที่รองรับ</h2>
            {requirements ? (
              <>
                <dl className="mt-3 divide-y divide-[var(--line)]">
                  {[
                    ["ขนาดภาพ", `${formatNumber(requirements.min_size, 0)}–${formatNumber(requirements.max_size, 0)} พิกเซลต่อด้าน`],
                    ["สี", `RGB อย่างน้อย ${requirements.min_bands} แถบ`],
                    ["ระบบพิกัด", "แบบฉาย เช่น UTM"],
                    ["ความละเอียด (GSD)", `ไม่เกิน ${requirements.max_gsd} เมตร/พิกเซล`],
                  ].map(([label, value]) => (
                    <div key={label} className="py-2.5"><dt className="text-sm text-[var(--muted)]">{label}</dt><dd className="font-semibold text-[var(--ink)]">{value}</dd></div>
                  ))}
                </dl>
                <details className="mt-2 text-sm text-[var(--muted)]">
                  <summary className="w-fit cursor-pointer font-medium text-[var(--accent)]">GSD คืออะไร</summary>
                  <p className="mt-1">พื้นที่จริงที่ 1 พิกเซลครอบคลุม เช่น 0.3 คือกว้าง 30 ซม. ค่ายิ่งน้อยภาพยิ่งละเอียด ค่าต่ำกว่า {requirements.recommended_min_gsd} ใช้ได้แต่จะมีคำเตือน</p>
                </details>
              </>
            ) : <p className="mt-2 text-sm leading-6 text-[var(--muted)]">ระบบตรวจขนาดภาพ ระบบพิกัด และความละเอียดหลังส่งไฟล์</p>}
          </div>
        </aside>
      </div>
    </form>
  );
}
