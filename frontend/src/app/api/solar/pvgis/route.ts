import { NextRequest, NextResponse } from "next/server";
import { pvgisFields, type PvgisEstimate } from "@/lib/analysis/pvgis";

type PvgisResponse = {
  outputs?: {
    monthly?: { fixed?: { month: number; E_m: number }[] };
    totals?: { fixed?: { E_d: number; E_m: number; E_y: number } };
  };
  inputs?: {
    meteo_data?: { radiation_db?: string; year_min?: number; year_max?: number };
    mounting_system?: { fixed?: { slope?: { value: number; optimal: boolean } } };
  };
};

export async function GET(request: NextRequest) {
  const url = new URL("https://re.jrc.ec.europa.eu/api/v5_3/PVcalc");
  url.searchParams.set("outputformat", "json");
  const optimizeInclination = request.nextUrl.searchParams.get("optimalinclination") === "1";
  if (optimizeInclination) url.searchParams.set("optimalinclination", "1");
  for (const { key, label, min, max } of pvgisFields) {
    if (optimizeInclination && key === "angle") continue;
    const raw = request.nextUrl.searchParams.get(key)?.trim();
    const value = Number(raw);
    if (!raw || !Number.isFinite(value) || value < min || (max !== undefined && value > max)) {
      return NextResponse.json({ detail: `กรุณาตรวจค่า${label}` }, { status: 400 });
    }
    url.searchParams.set(key, String(value));
  }

  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(15_000),
      next: { revalidate: 24 * 60 * 60 },
    });
    if (!response.ok) {
      const busy = response.status === 429 || response.status === 529;
      return NextResponse.json({
        detail: busy ? "PVGIS กำลังตอบคำขอจำนวนมาก กรุณาลองใหม่อีกครั้ง"
          : response.status === 400 ? "PVGIS คำนวณให้ไม่ได้ กรุณาตรวจพิกัดและค่าที่กรอก"
          : "PVGIS ยังไม่พร้อมตอบกลับ กรุณาลองใหม่อีกครั้ง",
      }, { status: busy ? 503 : response.status === 400 ? 422 : 502 });
    }

    const data = await response.json() as PvgisResponse | null;
    const rows = data?.outputs?.monthly?.fixed;
    if (!Array.isArray(rows) || rows.length !== 12 || !rows.every((row) =>
      row && Number.isInteger(row.month) && row.month >= 1 && row.month <= 12 && Number.isFinite(row.E_m) && row.E_m >= 0,
    ) || new Set(rows.map(({ month }) => month)).size !== 12) {
      return NextResponse.json({ detail: "PVGIS ส่งข้อมูลพลังงานกลับมาไม่ครบ 12 เดือน" }, { status: 502 });
    }

    const weather = data?.inputs?.meteo_data;
    const totals = data?.outputs?.totals?.fixed;
    if (!totals || ![totals.E_d, totals.E_m, totals.E_y].every((value) => Number.isFinite(value) && value >= 0)) {
      return NextResponse.json({ detail: "PVGIS ส่งค่าพลังงานสรุปกลับมาไม่ครบ" }, { status: 502 });
    }
    const slope = data?.inputs?.mounting_system?.fixed?.slope;
    if (optimizeInclination && (!slope?.optimal || !Number.isFinite(slope.value) || slope.value < 0 || slope.value > 90)) {
      return NextResponse.json({ detail: "PVGIS ส่งข้อมูลมุมเอียงแนะนำกลับมาไม่ครบ" }, { status: 502 });
    }
    const estimate: PvgisEstimate = {
      ...(optimizeInclination && slope ? { recommendedInclination: slope.value } : {}),
      monthly: rows.map(({ month, E_m }) => ({ month, kwh: E_m })).sort((a, b) => a.month - b.month),
      dailyKwh: totals.E_d,
      averageMonthlyKwh: totals.E_m,
      yearlyKwh: totals.E_y,
      period: typeof weather?.year_min === "number" && typeof weather.year_max === "number"
        ? { from: weather.year_min, to: weather.year_max } : null,
      database: typeof weather?.radiation_db === "string" ? weather.radiation_db : null,
    };
    return NextResponse.json(estimate);
  } catch {
    return NextResponse.json({ detail: "ติดต่อ PVGIS ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" }, { status: 502 });
  }
}
