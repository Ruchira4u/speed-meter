import React, { useEffect, useRef } from "react";
import {
  CameraOff,
  Compass,
  Crosshair,
  Navigation,
  RefreshCw,
  ShieldAlert,
  Upload,
  Wifi,
} from "lucide-react";
import type { RadarMode, TrackedVehicle } from "../types/radar";
import type { CameraStatus } from "../hooks/useCameraRadar";
import type { GpsTelemetry } from "../hooks/useGpsHud";

interface TacticalHudProps {
  mode: RadarMode;
  speedLimit: number;
  isAutoLimit: boolean;
  speedLimitContext: string;
  liveSpeed: number;
  isFlashingRed: boolean;
  isAnalyzing: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  cameraStatus: CameraStatus;
  cameraError: string | null;
  modelLoading: boolean;
  modelReady: boolean;
  trackedVehicles: TrackedVehicle[];
  videoDimensions: { width: number; height: number };
  onRetryCamera: () => void;
  onUploadEvidence: (dataUrl: string) => void;
  gps: GpsTelemetry;
}

export const TacticalHud: React.FC<TacticalHudProps> = ({
  mode,
  speedLimit,
  isAutoLimit,
  speedLimitContext,
  liveSpeed,
  isFlashingRed,
  isAnalyzing,
  videoRef,
  cameraStatus,
  cameraError,
  modelLoading,
  modelReady,
  trackedVehicles,
  videoDimensions,
  onRetryCamera,
  onUploadEvidence,
  gps,
}) => {
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isOverspeed = liveSpeed > speedLimit;
  const primaryVehicle = trackedVehicles.find((v) => v.isPrimary) || trackedVehicles[0];

  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = videoDimensions.width;
    canvas.height = videoDimensions.height;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (mode !== "CAMERA_AI" || cameraStatus !== "ACTIVE") return;

    trackedVehicles.forEach((v) => {
      const [x, y, w, h] = v.bbox;
      const exceeding = v.speedKmh > speedLimit;
      const strokeColor = exceeding ? "#ef4444" : v.isPrimary ? "#22d3ee" : "#38bdf8";

      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.fillStyle = exceeding ? "rgba(239, 68, 68, 0.12)" : "rgba(34, 211, 238, 0.08)";
      ctx.lineWidth = v.isPrimary ? 3 : 2;
      ctx.shadowColor = strokeColor;
      ctx.shadowBlur = v.isPrimary ? 14 : 6;

      ctx.fillRect(x, y, w, h);

      const corner = Math.min(26, w * 0.22, h * 0.22);
      ctx.beginPath();
      ctx.moveTo(x, y + corner);
      ctx.lineTo(x, y);
      ctx.lineTo(x + corner, y);
      ctx.moveTo(x + w - corner, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w, y + corner);
      ctx.moveTo(x + w, y + h - corner);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x + w - corner, y + h);
      ctx.moveTo(x + corner, y + h);
      ctx.lineTo(x, y + h);
      ctx.lineTo(x, y + h - corner);
      ctx.stroke();

      const tag = `#${v.id} ${v.label} · ${v.speedKmh} KM/H`;
      ctx.font = '700 15px "JetBrains Mono", monospace';
      const textWidth = ctx.measureText(tag).width;
      const tagY = Math.max(24, y - 8);

      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(7, 10, 18, 0.88)";
      ctx.fillRect(x, tagY - 20, textWidth + 14, 22);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(x, tagY - 20, textWidth + 14, 22);
      ctx.fillStyle = exceeding ? "#fca5a5" : "#cffafe";
      ctx.fillText(tag, x + 7, tagY - 4);
      ctx.restore();
    });
  }, [trackedVehicles, videoDimensions, mode, cameraStatus, speedLimit]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onUploadEvidence(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  return (
    <div className="relative w-full h-full min-h-[360px] sm:min-h-[430px] rounded-2xl overflow-hidden border border-cyan-500/30 bg-[#05080f]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />

      {mode === "CAMERA_AI" ? (
        <>
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="w-full h-full object-cover"
          />
          <canvas
            ref={overlayCanvasRef}
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />

          {cameraStatus !== "ACTIVE" && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center bg-[#070a12]/95 tactical-grid">
              <div className="w-14 h-14 rounded-full bg-amber-500/10 border border-amber-500/40 flex items-center justify-center mb-3">
                <CameraOff className="w-7 h-7 text-amber-400" />
              </div>
              <h3 className="font-hud text-sm sm:text-base tracking-wider text-slate-100">
                {cameraStatus === "REQUESTING"
                  ? "Initializing Rear Optics"
                  : "Optical Sensor Offline"}
              </h3>
              <p className="mt-2 max-w-md text-xs sm:text-sm text-slate-400">
                {cameraError ||
                  "Allow rear camera access to run live TensorFlow vehicle tracking and ANPR."}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onRetryCamera}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-xs font-mono-tech font-semibold transition whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-4 h-4" />
                  Retry Camera
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-mono-tech font-semibold transition whitespace-nowrap shrink-0"
                >
                  <Upload className="w-4 h-4 text-amber-400" />
                  Analyze Photo
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="w-full h-full tactical-grid flex flex-col items-center justify-center p-4 sm:p-5 relative overflow-y-auto">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(6,182,212,0.14)_0%,transparent_65%)] pointer-events-none" />

          <div
            className={`relative w-52 h-52 sm:w-64 sm:h-64 rounded-full flex flex-col items-center justify-center border-2 transition-colors duration-200 ${
              isOverspeed
                ? "border-red-500 shadow-[0_0_50px_rgba(239,68,68,0.4)] bg-red-950/20"
                : "border-cyan-400/60 shadow-[0_0_40px_rgba(34,211,238,0.18)] bg-[#070a12]/80"
            }`}
          >
            <div className="absolute inset-2 rounded-full border border-dashed border-cyan-500/30 animate-[spin_24s_linear_infinite]" />
            <span className="font-mono-tech text-[10px] tracking-[0.2em] text-cyan-400 uppercase">
              GPS Telemetry
            </span>
            <span
              className={`font-hud text-6xl sm:text-7xl font-black tracking-tight tabular-nums mt-1 ${
                isOverspeed ? "text-red-400" : "text-cyan-300"
              }`}
            >
              {liveSpeed}
            </span>
            <span className="font-mono-tech text-xs tracking-widest text-slate-400 mt-1">
              KM/H
            </span>
            <span
              className={`mt-1.5 font-mono-tech text-[10px] tabular-nums ${
                isAutoLimit
                  ? "text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.75)]"
                  : "text-amber-300"
              }`}
            >
              Limit {speedLimit} {isAutoLimit ? "(AUTO)" : ""}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-4 w-full max-w-md font-mono-tech text-[11px] tabular-nums">
            <div className="rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-2 flex flex-col items-center">
              <span className="text-slate-400 flex items-center gap-1">
                <Wifi className="w-3 h-3 text-cyan-400" /> Signal
              </span>
              <span
                className={`mt-0.5 font-semibold ${
                  gps.status === "LOCKED"
                    ? "text-emerald-400"
                    : gps.status === "ACQUIRING"
                    ? "text-amber-400"
                    : "text-red-400"
                }`}
              >
                {gps.status}
              </span>
            </div>
            <div className="rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-2 flex flex-col items-center">
              <span className="text-slate-400 flex items-center gap-1">
                <Navigation className="w-3 h-3 text-cyan-400" /> Accuracy
              </span>
              <span className="mt-0.5 font-semibold text-slate-200">
                {gps.accuracyMeters ? `±${gps.accuracyMeters}m` : "--"}
              </span>
            </div>
            <div className="rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-2 flex flex-col items-center">
              <span className="text-slate-400 flex items-center gap-1">
                <Compass className="w-3 h-3 text-cyan-400" /> Heading
              </span>
              <span className="mt-0.5 font-semibold text-slate-200">
                {gps.heading !== null ? `${gps.heading}°` : "--"}
              </span>
            </div>
          </div>

          {gps.coordinates && (
            <p className="mt-2 font-mono-tech text-[11px] text-cyan-300/80 tabular-nums">
              LAT {gps.coordinates.lat.toFixed(5)} · LNG {gps.coordinates.lng.toFixed(5)}
            </p>
          )}

          {gps.error && (
            <p className="mt-2 text-xs text-amber-400 font-mono-tech text-center max-w-sm">
              {gps.error}
            </p>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 min-h-[40px] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-mono-tech transition"
          >
            <Upload className="w-3.5 h-3.5 text-cyan-400" />
            Upload Photo for ANPR
          </button>
        </div>
      )}

      <div className="absolute inset-0 scanlines" />

      {mode === "CAMERA_AI" && cameraStatus === "ACTIVE" && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
          <div className="relative w-32 h-32 sm:w-40 sm:h-40 flex items-center justify-center">
            <Crosshair
              className={`w-10 h-10 stroke-[1.25] transition-colors ${
                isOverspeed ? "text-red-400/90" : "text-cyan-400/70"
              }`}
            />
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-px h-5 bg-cyan-400/40" />
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-px h-5 bg-cyan-400/40" />
            <div className="absolute left-0 top-1/2 -translate-y-1/2 h-px w-5 bg-cyan-400/40" />
            <div className="absolute right-0 top-1/2 -translate-y-1/2 h-px w-5 bg-cyan-400/40" />
            <div className="absolute w-2 h-2 rounded-full bg-red-500/80 shadow-[0_0_10px_#ef4444]" />
          </div>
        </div>
      )}

      <div className="absolute top-3 left-3 right-3 z-10 flex items-start justify-between pointer-events-none gap-2">
        <div className="flex flex-col gap-1.5">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#070a12]/85 border border-cyan-500/30 backdrop-blur-md">
            <span
              className={`w-2 h-2 rounded-full ${
                mode === "CAMERA_AI"
                  ? modelReady
                    ? "bg-emerald-400 animate-pulse"
                    : "bg-amber-400 animate-ping"
                  : gps.status === "LOCKED"
                  ? "bg-emerald-400 animate-pulse"
                  : "bg-amber-400"
              }`}
            />
            <span className="font-mono-tech text-[10px] sm:text-xs font-semibold text-cyan-200 tracking-wider">
              {mode === "CAMERA_AI"
                ? modelLoading
                  ? "Neural Engine Booting"
                  : modelReady
                  ? `AI Radar · ${trackedVehicles.length} Target(s)`
                  : "AI Radar Standby"
                : "GPS Radar HUD"}
            </span>
          </div>

          {primaryVehicle && mode === "CAMERA_AI" && (
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#070a12]/85 border border-slate-700/80 backdrop-blur-md">
              <span className="font-mono-tech text-[10px] text-amber-300 tabular-nums">
                Lock #{primaryVehicle.id} · {primaryVehicle.label} ·{" "}
                {Math.round(primaryVehicle.confidence * 100)}%
              </span>
            </div>
          )}
        </div>

        {mode === "CAMERA_AI" && (
          <div
            className={`px-3.5 py-2 rounded-xl backdrop-blur-md border text-right transition-colors ${
              isOverspeed
                ? "bg-red-950/85 border-red-500 shadow-[0_0_24px_rgba(239,68,68,0.45)]"
                : isAutoLimit
                ? "bg-[#070a12]/85 border-cyan-400/55 shadow-[0_0_20px_rgba(34,211,238,0.2)]"
                : "bg-[#070a12]/85 border-cyan-500/40"
            }`}
          >
            <div className="font-mono-tech text-[10px] tracking-wider text-slate-300 tabular-nums flex items-center justify-end gap-1.5">
              <span>Speed · Limit {speedLimit}</span>
              {isAutoLimit && (
                <span className="text-cyan-300 font-bold drop-shadow-[0_0_8px_rgba(34,211,238,0.85)]">
                  (AUTO)
                </span>
              )}
            </div>
            <div className="flex items-baseline justify-end gap-1.5">
              <span
                className={`font-hud text-3xl sm:text-4xl font-black tabular-nums ${
                  isOverspeed ? "text-red-400" : "text-cyan-300"
                }`}
              >
                {liveSpeed}
              </span>
              <span className="font-mono-tech text-[10px] text-slate-400">KM/H</span>
            </div>
            {isAutoLimit && speedLimitContext && (
              <div className="font-mono-tech text-[9px] text-cyan-300/80 max-w-[180px] truncate ml-auto">
                {speedLimitContext}
              </div>
            )}
          </div>
        )}
      </div>

      {mode === "CAMERA_AI" && cameraStatus === "ACTIVE" && (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Upload image for ANPR scan"
          className="absolute bottom-3 left-3 z-10 min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#070a12]/85 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-mono-tech backdrop-blur-md transition whitespace-nowrap shrink-0"
        >
          <Upload className="w-3.5 h-3.5 text-cyan-400" />
          <span>Upload Frame</span>
        </button>
      )}

      {isAnalyzing && (
        <div className="absolute bottom-3 right-3 z-20 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-cyan-950/90 border border-cyan-400/60 text-cyan-200 font-mono-tech text-xs backdrop-blur-md">
          <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping" />
          Gemini ANPR Scanning...
        </div>
      )}

      {isFlashingRed && (
        <div className="absolute inset-0 z-30 pointer-events-none animate-alert-strobe flex items-center justify-center">
          <div className="px-4 py-2 rounded-lg bg-red-600/95 text-white font-hud text-sm sm:text-lg tracking-wider flex items-center gap-2 shadow-2xl">
            <ShieldAlert className="w-5 h-5" />
            Overspeed Capture Triggered
          </div>
        </div>
      )}
    </div>
  );
};
