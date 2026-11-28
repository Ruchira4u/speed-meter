import type {
  AnprAnalysisResult,
  RoadContextResult,
  VisionSpeedLimitResult,
} from "../types/radar";

export async function analyzeVehicleFrame(params: {
  imageDataUrl: string;
  capturedSpeed: number;
  speedLimit: number;
}): Promise<AnprAnalysisResult> {
  const response = await fetch("/api/anpr", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const msg =
      payload && typeof payload.error === "string"
        ? payload.error
        : `ANPR request failed (${response.status})`;
    throw new Error(msg);
  }

  return payload as AnprAnalysisResult;
}

export async function fetchRoadSpeedLimit(
  lat: number,
  lng: number
): Promise<RoadContextResult> {
  const response = await fetch("/api/speed-limit/road", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lat, lng }),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error || `Road lookup failed (${response.status})`);
  }
  return payload as RoadContextResult;
}

export async function fetchVisionSpeedLimit(
  imageDataUrl: string
): Promise<VisionSpeedLimitResult> {
  const response = await fetch("/api/speed-limit/vision", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageDataUrl }),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error || `Vision speed limit check failed (${response.status})`);
  }
  return payload as VisionSpeedLimitResult;
}
