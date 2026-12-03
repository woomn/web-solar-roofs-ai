import UIcon from "@/components/ui/uicon";
import type { RegionControls } from "@/components/analysis/detection-image-viewer";
import { formatNumber } from "@/lib/analysis/formatters";
import type { PvgisResults } from "@/lib/analysis/pvgis";

export default function MonthlyEnergyRegions({ estimates, locations, selectedId, viewerId, selectRegion }: RegionControls & {
  estimates: PvgisResults["regions"];
}) {
  const calculated = locations.flatMap(({ region_id }) => {
    const estimate = estimates[region_id]?.estimate;
    return estimate ? [{ id: region_id, kwh: estimate.yearlyKwh }] : [];
  }).sort((first, second) => second.kwh - first.kwh || first.id - second.id);
  const topRegions = calculated.slice(0, 5);

  if (!topRegions.length) return null;
  const scale = topRegions[0].kwh || 1;

  return (
    <section className="rounded-xl border border-[var(--line)] bg-white p-4 sm:p-5">
      <h3 className="font-semibold text-[var(--ink)]">บริเวณที่คาดว่าจะผลิตได้มากที่สุด</h3>
      <p className="mt-1 text-sm text-[var(--muted)]">
        แสดง {topRegions.length} อันดับ จาก {calculated.length} บริเวณที่คำนวณด้วย PVGIS แล้ว กดแต่ละแท่งเพื่อดูบนภาพ
      </p>
      <ul className="mt-3 grid gap-1.5">
        {topRegions.map(({ id, kwh }) => (
          <li key={id}>
            <button
              type="button"
              aria-controls={viewerId}
              aria-pressed={id === selectedId}
              onClick={(event) => selectRegion(id, event.currentTarget)}
              className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 rounded-lg bg-[var(--canvas)] px-3 py-2 text-left text-sm hover:bg-[var(--wash)] aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-[var(--accent)]"
            >
              <span className="flex min-w-0 items-center gap-1.5 font-semibold text-[var(--accent)]">
                <UIcon name="marker" /> บริเวณ #{id}
              </span>
              <span className="text-right font-semibold tabular-nums">{formatNumber(kwh)} kWh/ปี</span>
              <span aria-hidden="true" className="col-span-2 h-1.5 overflow-hidden rounded-full bg-[var(--line)]">
                <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${100 * (kwh / scale)}%` }} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
