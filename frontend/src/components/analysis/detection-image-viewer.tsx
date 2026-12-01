"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, type ComponentType } from "react";
import EnergyEstimatePanel from "@/components/analysis/energy-estimate-panel";
import { outputUrl } from "@/lib/analysis/api";
import { formatNumber } from "@/lib/analysis/formatters";
import type { DetectedLocation, DetectionResult, GeoTiffAnalysis } from "@/lib/analysis/types";

type RegionShapes = Record<string, [number, number][]>;
type LabelBounds = NonNullable<DetectedLocation["label_bbox_pixel"]>;

export type RegionControls = {
  locations: DetectedLocation[];
  selectedId: number | null;
  viewerId: string;
  selectRegion: (id: number, trigger: HTMLButtonElement) => void;
};

export default function DetectionImageViewer({
  metadata,
  result,
  LocationTable,
  showEnergy,
  onResultImageStatus,
}: {
  metadata: GeoTiffAnalysis;
  result: DetectionResult;
  LocationTable?: ComponentType<RegionControls & { resultImage: string }>;
  showEnergy?: boolean;
  onResultImageStatus?: (status: "ready" | "error") => void;
}) {
  const [showOriginal, setShowOriginal] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [selection, setSelection] = useState<{ id: number; fromOutsideImage: boolean } | null>(null);
  const [imageError, setImageError] = useState(false);
  const [shapes, setShapes] = useState<RegionShapes>({});
  const [legacyLabels, setLegacyLabels] = useState<Record<string, LabelBounds>>({});
  const viewerId = useId();
  const labelFilterId = useId();
  const labelClipId = useId();
  const regionTrigger = useRef<HTMLButtonElement>(null);
  const imageSection = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const visual = useRef<HTMLDivElement>(null);
  const width = result.image_width ?? metadata.metadata.width;
  const height = result.image_height ?? metadata.metadata.height;
  const locations = result.detected_locations ?? [];
  const location = locations.find(({ region_id }) => region_id === selection?.id);

  const shape = location && shapes[location.region_id];
  const bbox = location?.bbox_pixel;
  const label = location && (location.label_bbox_pixel ?? legacyLabels[location.region_id]);
  const outline = shape?.length && shape.length >= 3
    ? `M ${shape.map(([x, y]) => `${x},${y}`).join(" L ")} Z`
    : bbox ? `M ${bbox[0]},${bbox[1]} H ${bbox[2]} V ${bbox[3]} H ${bbox[0]} Z` : null;
  const overlayUrl = outputUrl(result.result_image);
  const geometryUrl = result.region_geometry ? outputUrl(result.region_geometry)
    : overlayUrl.startsWith("/api/solar/outputs/")
      ? overlayUrl.replace(/_result\.jpg(?:\?.*)?$/, "_regions.json")
      : undefined;
  const needsShapes = locations.length > 0;
  const needsLegacyLabels = locations.some((item) => !item.label_bbox_pixel);
  const outputId = overlayUrl.match(/\/outputs\/([a-f0-9-]{36})_result\.jpg(?:\?|$)/i)?.[1];

  useEffect(() => {
    if (!needsShapes || !geometryUrl || geometryUrl === overlayUrl) return;
    const controller = new AbortController();
    fetch(geometryUrl, { signal: controller.signal })
      .then((response) => response.ok ? response.json() as Promise<RegionShapes> : null)
      .then((data) => { if (data) setShapes(data); })
      .catch(() => {});
    return () => controller.abort();
  }, [geometryUrl, needsShapes, overlayUrl]);

  useEffect(() => {
    if (!needsLegacyLabels || !outputId) return;
    const controller = new AbortController();
    fetch(`/api/solar/region-labels/${outputId}?width=${width}&height=${height}`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() as Promise<Record<string, LabelBounds>> : null)
      .then((data) => { if (data) setLegacyLabels(data); })
      .catch(() => {});
    return () => controller.abort();
  }, [needsLegacyLabels, outputId, width, height]);

  useEffect(() => {
    const frame = viewport.current;
    const image = visual.current;
    if (!location || !frame || !image) return;
    frame.scrollTo({
      left: image.offsetLeft + image.clientWidth * location.center_pixel.x / width - frame.clientWidth / 2,
      top: image.offsetTop + image.clientHeight * location.center_pixel.y / height - frame.clientHeight / 2,
    });
  }, [selection, location, width, height, zoom, imageError]);

  function selectRegion(id: number, trigger: HTMLButtonElement) {
    setShowOriginal(false);
    setImageError(false);
    const fromOutsideImage = !imageSection.current?.contains(trigger);
    setSelection({ id, fromOutsideImage });
    setZoom((current) => Math.max(2, current));
    regionTrigger.current = trigger;
    if (fromOutsideImage) viewport.current?.focus({ preventScroll: true });
    imageSection.current?.scrollIntoView({ block: "start", inline: "nearest" });
  }

  function handleImageError() {
    setImageError(true);
    if (!showOriginal) onResultImageStatus?.("error");
  }

  return (
    <>
      <section ref={imageSection} className="surface scroll-mt-4 space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">ตรวจทานภาพและตำแหน่ง</h2>
          <div className="flex flex-wrap gap-2 text-sm">
            <button type="button" aria-pressed={showOriginal} onClick={() => { setShowOriginal(!showOriginal); setImageError(false); }} className="action action--secondary">
              {showOriginal ? "แสดงผลตรวจจับ" : "ดูภาพต้นฉบับ"}
            </button>
            <button type="button" onClick={() => setZoom(Math.max(1, zoom - 1))} disabled={zoom === 1} aria-label="ซูมออก" className="action action--secondary min-w-11">−</button>
            <span className="min-w-8 self-center text-center font-semibold tabular-nums text-[var(--muted)]" aria-live="polite">{zoom}×</span>
            <button type="button" onClick={() => setZoom(Math.min(4, zoom + 1))} disabled={zoom === 4} aria-label="ซูมเข้า" className="action action--secondary min-w-11">+</button>
          </div>
        </div>
        {!showOriginal && locations.length > 0 && !imageError && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600">
            <span className="inline-flex items-center gap-2"><span className="h-3 w-4 rounded-sm border border-teal-700 bg-teal-200/70" aria-hidden="true" />ขอบเขตที่ตรวจพบ</span>
            {location && <span role="status" className="font-medium text-teal-900">เลือกบริเวณ #{location.region_id}</span>}
            {location && selection?.fromOutsideImage && (
              <button type="button" onClick={() => regionTrigger.current?.focus()} className="rounded font-medium text-[var(--green)] underline underline-offset-4 focus-visible:outline-2">
                กลับไปยังรายการ #{location.region_id}
              </button>
            )}
          </div>
        )}
        <div className={locations.length > 0 ? "grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_16rem]" : undefined}>
          {imageError ? (
            <p role="status" className="rounded-xl bg-slate-100 p-4 text-slate-700">เปิดภาพไม่ได้ ข้อมูลสรุปและพิกัดยังอ่านได้ด้านล่าง</p>
          ) : (
            <div id={viewerId} ref={viewport} tabIndex={0} role="region" aria-label="ภาพวิเคราะห์ เลื่อนเพื่อดูรายละเอียด" className="relative max-h-[calc(var(--viewer-height)+2px)] scroll-mt-4 overflow-auto rounded-xl border border-[var(--line)] bg-[var(--canvas)] [--viewer-height:clamp(15rem,58vh,39rem)]">
              <div ref={visual} className="relative mx-auto" style={{ width: `min(${zoom * 100}%, var(--viewer-height) * ${zoom * width / height})` }}>
                <Image unoptimized loading="eager" src={showOriginal ? outputUrl(result.input_preview) : overlayUrl} width={width} height={height} alt={showOriginal ? "ภาพ GeoTIFF ก่อนตรวจจับ" : "ภาพแสดงขอบเขตที่โมเดลตรวจพบ"} onLoad={() => { if (!showOriginal) onResultImageStatus?.("ready"); }} onError={handleImageError} className="h-auto w-full" />
                {!showOriginal && location && (
                  <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
                    {outline ? (
                      <>
                        <path d={outline} fill={shape ? "#9ff5e0" : "none"} fillOpacity="0.18" stroke="#082f2b" strokeWidth="4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                        <path d={outline} fill="none" stroke="#e2fff3" strokeWidth="2" strokeLinejoin="round" strokeDasharray={shape ? undefined : "5 4"} vectorEffect="non-scaling-stroke" />
                      </>
                    ) : (
                      <circle cx={location.center_pixel.x} cy={location.center_pixel.y} r={Math.min(width, height) / 110} fill="#e2fff3" stroke="#082f2b" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                    )}
                    {label && (
                      <>
                        <defs>
                          <clipPath id={labelClipId}>
                            <rect x={label[0]} y={label[1]} width={label[2] - label[0]} height={label[3] - label[1]} rx={(label[3] - label[1]) / 5} />
                          </clipPath>
                          <filter id={labelFilterId} x={label[0]} y={label[1]} width={label[2] - label[0]} height={label[3] - label[1]} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
                            {/* Map the dark badge to red and the light lettering to white. */}
                            <feColorMatrix type="saturate" values="0" />
                            <feComponentTransfer>
                              <feFuncR type="table" tableValues=".66 .68 .73 .82 .93 1 1" />
                              <feFuncG type="table" tableValues=".07 .11 .26 .50 .93 1 1" />
                              <feFuncB type="table" tableValues=".10 .14 .28 .51 .93 1 1" />
                            </feComponentTransfer>
                          </filter>
                        </defs>
                        <image href={overlayUrl} width={width} height={height} preserveAspectRatio="none" filter={`url(#${labelFilterId})`} clipPath={`url(#${labelClipId})`} />
                      </>
                    )}
                  </svg>
                )}
              </div>
            </div>
          )}
          {locations.length > 0 && (
            <aside aria-label="รายการบริเวณที่ตรวจพบ" className="min-w-0 overflow-hidden rounded-xl border border-[var(--line)]">
              <div className="border-b border-[var(--line)] bg-[var(--canvas)] px-4 py-3">
                <h3 className="text-sm font-semibold text-slate-900">บริเวณที่พบ · {formatNumber(locations.length, 0)}</h3>
                <p className="mt-1 text-xs text-slate-600">เลือกบริเวณเพื่อดูบนภาพ</p>
              </div>
              <ul aria-label="บริเวณที่ตรวจพบ" className="max-h-64 divide-y divide-slate-100 overflow-y-auto p-1 xl:max-h-[min(55vh,32rem)]">
                {locations.map((item) => (
                  <li key={item.region_id}>
                    <button
                      type="button"
                      onClick={(event) => selectRegion(item.region_id, event.currentTarget)}
                      aria-controls={viewerId}
                      aria-pressed={item.region_id === selection?.id}
                      className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-800 hover:bg-[var(--canvas)] focus-visible:outline-offset-[-2px] aria-pressed:bg-[var(--wash)] aria-pressed:text-[var(--pine)]"
                    >
                      <span><span className="font-semibold">บริเวณ #{item.region_id}</span><span className="block text-xs text-slate-600">{formatNumber(item.area_m2, 1)} ตร.ม.</span></span>
                      <span className="shrink-0 text-xs font-medium" aria-label={`คะแนนโมเดล ${formatNumber(item.confidence)}%`}>{formatNumber(item.confidence)}%</span>
                    </button>
                  </li>
                ))}
              </ul>
            </aside>
          )}
        </div>
        {location && location.latitude !== null && location.longitude !== null && (
          <p className="text-sm text-slate-600">พิกัดบริเวณ #{location.region_id} <span className="font-medium tabular-nums">{formatNumber(location.latitude, 6)}, {formatNumber(location.longitude, 6)}</span></p>
        )}
      </section>
      {LocationTable && <LocationTable resultImage={result.result_image} locations={locations} selectedId={selection?.id ?? null} viewerId={viewerId} selectRegion={selectRegion} />}
      {showEnergy && <EnergyEstimatePanel result={result} locations={locations} selectedId={selection?.id ?? null} viewerId={viewerId} selectRegion={selectRegion} />}
    </>
  );
}
