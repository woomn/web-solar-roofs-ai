import { saveCompleted } from "./storage";
import type { DetectionResult, GeoTiffAnalysis } from "./types";

export async function runAnalysis(metadata: GeoTiffAnalysis, signal?: AbortSignal) {
  const result = await solarRequest<DetectionResult>("detect-geotiff", {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ saved_filename: metadata.saved_filename }),
  });
  try {
    return saveCompleted(metadata, result);
  } catch {
    throw new Error("เบราว์เซอร์บันทึกผลไม่ได้ กรุณาเพิ่มพื้นที่จัดเก็บแล้วลองใหม่");
  }
}

export function outputUrl(url: string): string {
  // Migrate the old absolute localhost URLs already saved in browser history.
  const path = url.replace(/^http:\/\/(127\.0\.0\.1|localhost):8000(?=\/outputs\/)/, "");
  if (!path.startsWith("/outputs/")) return path;
  // Refresh cached JPEGs when stored result overlays are regenerated in place.
  const version = path.endsWith("_result.jpg") ? "?overlay=4" : "";
  return `/api/solar${path}${version}`;
}

function errorMessage(data: unknown, fallback: string) {
  const detail = (data as { detail?: unknown } | null)?.detail;
  if (Array.isArray(detail) && detail.every((item) => typeof item === "string")) return detail.join("\n");
  return typeof detail === "string" ? detail : fallback;
}

/** Uploads with XMLHttpRequest because fetch cannot report upload progress. */
export function uploadGeoTiff<T>(body: FormData, onProgress: (fraction: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/solar/analyze-geotiff");
    request.responseType = "json";
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    request.onerror = () => reject(new Error("ติดต่อระบบวิเคราะห์ไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองใหม่"));
    request.onload = () => {
      const data = request.response as unknown;
      if (request.status < 200 || request.status >= 300) {
        reject(new Error(errorMessage(data, "ระบบวิเคราะห์ยังไม่พร้อม กรุณาลองใหม่")));
      } else if (!data || typeof data !== "object") {
        reject(new Error("ระบบส่งข้อมูลกลับมาไม่ครบ กรุณาลองใหม่"));
      } else {
        resolve(data as T);
      }
    };
    request.send(body);
  });
}

export async function solarRequest<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/solar/${path}`, options);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new Error("ติดต่อระบบวิเคราะห์ไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองใหม่");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(errorMessage(data, "ระบบวิเคราะห์ยังไม่พร้อม กรุณาลองใหม่"));
  if (!data || typeof data !== "object") throw new Error("ระบบส่งข้อมูลกลับมาไม่ครบ กรุณาลองใหม่");
  return data as T;
}
