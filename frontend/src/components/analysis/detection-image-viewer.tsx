"use client";

import Image from "next/image";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import EnergyEstimatePanel from "@/components/analysis/energy-estimate-panel";
import ScoreHelp from "@/components/ui/score-help";
import { outputUrl } from "@/lib/analysis/api";
import { formatNumber } from "@/lib/analysis/formatters";
import { writeSettings } from "@/lib/analysis/settings";
import { writeExcluded } from "@/lib/analysis/storage";
import type { DetectedLocation, DetectionResult, GeoTiffAnalysis } from "@/lib/analysis/types";
import { googleMapsUrl, regionStatusLabel, type AnalysisView, type RegionStatus } from "@/lib/analysis/view";

type RegionShapes = Record<string, [number, number][]>;
type LabelBounds = NonNullable<DetectedLocation["label_bbox_pixel"]>;

const maxZoom = 32;

/** Outline colour for each region status, so the image shows at a glance what counts. */
const statusStyle: Record<RegionStatus, { stroke: string; label: string; swatch: string }> = {
  included: { stroke: "#16a34a", label: "นับรวม", swatch: "border-green-700 bg-green-400/60" },
  "osm-rejected": { stroke: "#dc2626", label: "ไม่อยู่บนอาคาร", swatch: "border-red-700 bg-red-400/60" },
  "osm-review": { stroke: "#f59e0b", label: "ยังตรวจกับแผนที่ไม่ได้", swatch: "border-amber-600 bg-amber-300/70" },
  excluded: { stroke: "#94a3b8", label: "ตัดออกเอง / คะแนนต่ำ", swatch: "border-slate-500 bg-slate-300/70" },
  "low-score": { stroke: "#94a3b8", label: "ตัดออกเอง / คะแนนต่ำ", swatch: "border-slate-500 bg-slate-300/70" },
};
const maxRegionZoom = 26;

function boundedZoom(value: number) {
  return Math.min(maxZoom, Math.max(1, value));
}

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
  view,
  summary,
  afterImage,
}: {
  metadata: GeoTiffAnalysis;
  result: DetectionResult;
  LocationTable?: ComponentType<RegionControls & { view: AnalysisView }>;
  view: AnalysisView;
  showEnergy?: boolean;
  /** Shown attached to the bottom of the image. */
  summary?: ReactNode;
  /** Shown between the image and the energy panel. */
  afterImage?: ReactNode;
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
  const currentZoom = useRef(1);
  const zoomAnchor = useRef<{ x: number; y: number; frameX: number; frameY: number } | null>(null);
  const displayedZoom = Math.round(zoom * 10) / 10;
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
    if (!frame || !image) return;

    function zoomAt(clientX: number, clientY: number, factor: number, event: WheelEvent | TouchEvent) {
      if (!frame || !image || !event.cancelable) return;
      const next = boundedZoom(currentZoom.current * factor);
      if (next === currentZoom.current) {
        if (event.type !== "wheel" || (event as WheelEvent).ctrlKey) event.preventDefault();
        return;
      }

      const imageRect = image.getBoundingClientRect();
      const frameRect = frame.getBoundingClientRect();
      if (imageRect.width === 0 || imageRect.height === 0) return;
      event.preventDefault();
      zoomAnchor.current = {
        x: Math.max(0, Math.min(1, (clientX - imageRect.left) / imageRect.width)),
        y: Math.max(0, Math.min(1, (clientY - imageRect.top) / imageRect.height)),
        frameX: clientX - frameRect.left - frame.clientLeft,
        frameY: clientY - frameRect.top - frame.clientTop,
      };
      currentZoom.current = next;
      setZoom(next);
    }

    function onWheel(event: WheelEvent) {
      if (!event.deltaY || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 160 : 1;
      const delta = Math.max(-160, Math.min(160, event.deltaY * units));
      zoomAt(event.clientX, event.clientY, Math.exp(-delta * (event.ctrlKey ? 0.012 : 0.002)), event);
    }

    let pinchDistance = 0;
    function onTouch(event: TouchEvent) {
      if (event.touches.length !== 2 || event.type === "touchcancel") {
        pinchDistance = 0;
        return;
      }
      const [first, second] = Array.from(event.touches);
      const distance = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
      if (event.type === "touchmove" && pinchDistance > 0 && distance > 0) {
        zoomAt((first.clientX + second.clientX) / 2, (first.clientY + second.clientY) / 2, distance / pinchDistance, event);
      }
      pinchDistance = distance;
    }

    frame.addEventListener("wheel", onWheel, { passive: false });
    const touchEvents = ["touchstart", "touchmove", "touchend", "touchcancel"] as const;
    for (const type of touchEvents) frame.addEventListener(type, onTouch, { passive: false });
    return () => {
      frame.removeEventListener("wheel", onWheel);
      for (const type of touchEvents) frame.removeEventListener(type, onTouch);
    };
  }, [imageError]);

  useLayoutEffect(() => {
    const frame = viewport.current;
    const image = visual.current;
    currentZoom.current = zoom;
    const anchor = zoomAnchor.current;
    zoomAnchor.current = null;
    if (!frame || !image) return;
    if (anchor) {
      frame.scrollTo({
        left: image.offsetLeft + image.clientWidth * anchor.x - anchor.frameX,
        top: image.offsetTop + image.clientHeight * anchor.y - anchor.frameY,
      });
      return;
    }
    if (!location) return;
    const bounds = location.bbox_pixel;
    const centerX = bounds ? (bounds[0] + bounds[2]) / 2 : location.center_pixel.x;
    const centerY = bounds ? (bounds[1] + bounds[3]) / 2 : location.center_pixel.y;
    frame.scrollTo({
      left: image.offsetLeft + image.clientWidth * centerX / width - frame.clientWidth / 2,
      top: image.offsetTop + image.clientHeight * centerY / height - frame.clientHeight / 2,
    });
  }, [selection, location, width, height, zoom, imageError]);

  function selectRegion(id: number, trigger: HTMLButtonElement) {
    setShowOriginal(false);
    setImageError(false);
    const fromOutsideImage = !imageSection.current?.contains(trigger);
    setSelection({ id, fromOutsideImage });
    const bounds = locations.find(({ region_id }) => region_id === id)?.bbox_pixel;
    const frame = viewport.current;
    const image = visual.current;
    if (bounds && frame && image && image.clientWidth > 0) {
      const overviewScale = image.clientWidth / (width * zoom);
      const regionWidth = (bounds[2] - bounds[0]) * overviewScale;
      const regionHeight = (bounds[3] - bounds[1]) * overviewScale;
      const availableHeight = Number.parseFloat(getComputedStyle(frame).maxHeight) || frame.clientHeight;
      // Fit both axes with enough surrounding imagery to keep the region in context.
      const fit = 0.47 * Math.min(frame.clientWidth / regionWidth, availableHeight / regionHeight);
      setZoom(Math.min(maxRegionZoom, boundedZoom(Math.round(fit * 10) / 10)));
    } else {
      setZoom(2);
    }
    regionTrigger.current = trigger;
    if (fromOutsideImage) viewport.current?.focus({ preventScroll: true });
    imageSection.current?.scrollIntoView({ block: "start", inline: "nearest" });
  }

  const regionCount = result.region_count ?? result.panel_count;
  const statusTotals = new Map<string, number>();
  for (const { region_id } of locations) {
    const { label } = statusStyle[view.status(region_id)];
    statusTotals.set(label, (statusTotals.get(label) ?? 0) + 1);
  }
  const legend = [...new Map(Object.values(statusStyle).map((style) => [style.label, style])).values()]
    .filter(({ label }) => statusTotals.has(label));

  function handleImageError() {
    setImageError(true);
    if (!showOriginal) onResultImageStatus?.("error");
  }

  return (
    <>
      <section ref={imageSection} className="surface scroll-mt-4 overflow-hidden">
        <div className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <h2 className="text-xl font-bold" aria-live="polite">{regionCount ? `โมเดลเจอ ${formatNumber(regionCount, 0)} บริเวณ` : "โมเดลไม่พบแผงโซลาร์ในภาพนี้"}</h2>
              {!regionCount && <p className="w-full text-sm text-[var(--muted)]">ลองใช้ภาพที่เห็นแผงชัดกว่านี้ หรือตรวจว่าภาพครอบคลุมพื้นที่ที่ต้องการ</p>}
              {!showOriginal && locations.length > 0 && !imageError && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-slate-700">
                  {legend.map(({ label, swatch }) => (
                    <span key={label} className="inline-flex items-center gap-2"><span className={`h-3 w-4 rounded-sm border-2 ${swatch}`} aria-hidden="true" />{label} <strong className="tabular-nums">{formatNumber(statusTotals.get(label) ?? 0, 0)}</strong></span>
                  ))}
                  {location && <span role="status" className="font-medium text-[var(--navy)]">เลือกบริเวณ #{location.region_id}</span>}
                  {location && selection?.fromOutsideImage && (
                    <button type="button" onClick={() => regionTrigger.current?.focus()} className="rounded font-medium text-[var(--accent)] underline underline-offset-4 focus-visible:outline-2">
                      กลับไปยังรายการ #{location.region_id}
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2 text-sm">
              <button type="button" aria-pressed={showOriginal} onClick={() => { setShowOriginal(!showOriginal); setImageError(false); }} className="action action--secondary">
                {showOriginal ? "แสดงผลตรวจจับ" : "ดูภาพต้นฉบับ"}
              </button>
              <button type="button" onClick={() => setZoom((current) => boundedZoom(current / 1.5))} disabled={zoom === 1} aria-label="ซูมออก" className="action action--secondary min-w-11">−</button>
              <span className="min-w-8 self-center text-center font-semibold tabular-nums text-[var(--muted)]" aria-live="polite">{formatNumber(displayedZoom, displayedZoom % 1 === 0 ? 0 : 1)}×</span>
              <button type="button" onClick={() => setZoom((current) => boundedZoom(current * 1.5))} disabled={zoom === maxZoom} aria-label="ซูมเข้า" className="action action--secondary min-w-11">+</button>
            </div>
          </div>
          <div className={locations.length > 0 ? "grid gap-4 xl:min-h-[24rem] xl:grid-cols-[minmax(0,1fr)_18rem]" : undefined}>
            {imageError ? (
              <p role="status" className="rounded-xl bg-slate-100 p-4 text-slate-700">เปิดภาพไม่ได้ ข้อมูลสรุปและพิกัดยังอ่านได้ด้านล่าง</p>
            ) : (
              <div id={viewerId} ref={viewport} tabIndex={0} role="region" aria-label="ภาพวิเคราะห์ เลื่อนเพื่อดูรายละเอียด" title="หมุนล้อเมาส์หรือบีบสองนิ้วเพื่อซูม" className="relative flex max-h-[calc(var(--viewer-height)+2px)] scroll-mt-4 overflow-auto rounded-xl bg-[var(--navy)] [touch-action:pan-x_pan-y] [--viewer-height:clamp(15rem,62vh,42rem)] xl:[--viewer-height:clamp(24rem,62vh,42rem)]">
                <div ref={visual} className="relative m-auto shrink-0" style={{ width: `min(${zoom * 100}%, var(--viewer-height) * ${zoom * width / height})` }}>
                  <Image unoptimized loading="eager" src={showOriginal ? outputUrl(result.input_preview) : overlayUrl} width={width} height={height} alt={showOriginal ? "ภาพ GeoTIFF ก่อนตรวจจับ" : "ภาพแสดงขอบเขตที่โมเดลตรวจพบ"} onLoad={() => { if (!showOriginal) onResultImageStatus?.("ready"); }} onError={handleImageError} className="h-auto w-full" />
                  {!showOriginal && locations.length > 0 && (
                    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
                      {locations.map((item) => {
                        const points = shapes[item.region_id];
                        const box = item.bbox_pixel;
                        const d = points && points.length >= 3 ? `M ${points.map(([x, y]) => `${x},${y}`).join(" L ")} Z`
                          : box ? `M ${box[0]},${box[1]} H ${box[2]} V ${box[3]} H ${box[0]} Z` : null;
                        if (!d) return null;
                        const { stroke } = statusStyle[view.status(item.region_id)];
                        return <path key={item.region_id} d={d} fill={stroke} fillOpacity="0.22" stroke={stroke} strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />;
                      })}
                    </svg>
                  )}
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
              <aside aria-label="รายการบริเวณที่ตรวจพบ" className="relative min-w-0 overflow-hidden rounded-xl border border-[var(--line)]">
                <div className="flex flex-col xl:absolute xl:inset-0">
                  <div className="shrink-0 space-y-2 border-b border-[var(--line)] bg-[var(--canvas)] px-4 py-3">
                    <h3 className="font-semibold text-slate-900">ติ๊กออกถ้าไม่ใช่แผงโซลาร์</h3>
                    <label className="block text-sm text-slate-700">
                      ไม่นับคะแนนต่ำกว่า <span className="tabular-nums font-semibold">{view.settings.minConfidence}%</span>
                      <input type="range" min={0} max={95} step={5} value={view.settings.minConfidence}
                        onChange={(event) => writeSettings({ ...view.settings, minConfidence: event.currentTarget.valueAsNumber })}
                        className="mt-1 block w-full accent-[var(--accent)]" />
                    </label>
                    {view.excludedIds.length > 0 && (
                      <button type="button" onClick={() => writeExcluded(result.result_image, [])} className="text-xs font-semibold text-[var(--accent)] underline underline-offset-2">
                        นับกลับทั้งหมด ({view.excludedIds.length} บริเวณที่ตัดออกเอง)
                      </button>
                    )}
                    <ScoreHelp />
                  </div>
                  <ul aria-label="บริเวณที่ตรวจพบ" className="max-h-72 min-h-0 divide-y divide-slate-100 overflow-y-auto p-1 sm:max-xl:grid sm:max-xl:grid-cols-2 sm:max-xl:gap-x-4 xl:max-h-none xl:flex-1">
                    {locations.map((item) => {
                      const status = view.status(item.region_id);
                      const locked = status === "low-score" || status === "osm-rejected" || status === "osm-review";
                      return (
                        <li key={item.region_id} className={`flex items-center gap-1 ${status === "included" ? "" : "opacity-60"}`}>
                          <input
                            type="checkbox"
                            checked={status === "included" || status === "low-score"}
                            disabled={locked}
                            onChange={(event) => writeExcluded(result.result_image, event.currentTarget.checked
                              ? view.excludedIds.filter((id) => id !== item.region_id)
                              : [...view.excludedIds, item.region_id])}
                            aria-label={`นับบริเวณ #${item.region_id} เป็นแผงโซลาร์`}
                            title={locked ? regionStatusLabel[status] : "นับเป็นแผงโซลาร์"}
                            className="ml-2 size-4 shrink-0 accent-[var(--accent)]"
                          />
                          <button
                            type="button"
                            onClick={(event) => selectRegion(item.region_id, event.currentTarget)}
                            aria-controls={viewerId}
                            aria-pressed={item.region_id === selection?.id}
                            className="flex min-h-12 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-slate-800 hover:bg-[var(--canvas)] focus-visible:outline-offset-[-2px] aria-pressed:bg-[var(--wash)] aria-pressed:text-[var(--navy)]"
                          >
                            <span className="min-w-0">
                              <span className={`font-semibold ${status === "included" ? "" : "line-through"}`}>บริเวณ #{item.region_id}</span>
                              <span className="block text-xs text-slate-600">
                                {formatNumber(item.area_m2, 1)} ตร.ม. · {osmText(item)}{status === "excluded" ? " · ตัดออก" : status === "low-score" ? " · คะแนนต่ำ" : ""}
                              </span>
                            </span>
                            <span className="shrink-0 text-sm font-semibold tabular-nums" aria-label={`คะแนนโมเดล ${formatNumber(item.confidence, 0)}%`}>{formatNumber(item.confidence, 0)}%</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </aside>
            )}
          </div>
          {location && location.latitude !== null && location.longitude !== null && (
            <p className="text-sm text-slate-600">พิกัดบริเวณ #{location.region_id} <span className="font-medium tabular-nums">{formatNumber(location.latitude, 6)}, {formatNumber(location.longitude, 6)}</span>
              {" · "}<a href={googleMapsUrl(location) ?? undefined} target="_blank" rel="noreferrer" className="font-semibold text-[var(--accent)] underline underline-offset-2">เปิดใน Google Maps</a></p>
          )}
        </div>
        {summary}
      </section>
      {afterImage}
      {showEnergy && <EnergyEstimatePanel view={view} locations={locations} selectedId={selection?.id ?? null} viewerId={viewerId} selectRegion={selectRegion} />}
      {LocationTable && <LocationTable view={view} locations={locations} selectedId={selection?.id ?? null} viewerId={viewerId} selectRegion={selectRegion} />}
    </>
  );
}

function osmText({ osm_status, building_overlap_ratio }: DetectedLocation) {
  const overlap = building_overlap_ratio === null || building_overlap_ratio === undefined
    ? "" : ` ${formatNumber(building_overlap_ratio * 100, 0)}%`;
  if (osm_status === "accepted") return `บนอาคาร${overlap}`;
  if (osm_status === "rejected") return `ไม่อยู่บนอาคาร${overlap}`;
  return "ยังตรวจไม่ได้";
}
