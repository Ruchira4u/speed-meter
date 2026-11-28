import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Gauge,
  History,
  Radio,
  Sliders,
  Sparkles,
  Zap,
} from "lucide-react";
import { useCameraRadar } from "./hooks/useCameraRadar";
import { useGpsHud } from "./hooks/useGpsHud";
import {
  analyzeVehicleFrame,
  fetchRoadSpeedLimit,
  fetchVisionSpeedLimit,
} from "./services/geminiAnpr";
import type {
  LanguageView,
  RadarMode,
  SpeedLimitSource,
  ViolationRecord,
} from "./types/radar";
import { playRadarAlert } from "./utils/audioAlert";
import { createWatermarkedEvidence } from "./utils/watermark";
import { TacticalHud } from "./components/TacticalHud";
import { IntelligenceCard } from "./components/IntelligenceCard";
import { HistoryDrawer } from "./components/HistoryDrawer";
import { RadarLogo } from "./components/RadarLogo";

const SPEED_LIMITS = [40, 60, 80, 100];
const HISTORY_STORAGE_KEY = "aegis_anpr_history_v1";
const SIGN_OVERRIDE_TTL_MS = 45_000;
const VISION_POLL_INTERVAL_MS = 90_000;
const VISION_RATE_LIMIT_BACKOFF_MS = 15 * 60_000;

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function App() {
  const [mode, setMode] = useState<RadarMode>("CAMERA_AI");
  const [autoSpeedLimit, setAutoSpeedLimit] = useState<boolean>(true);
  const [speedLimit, setSpeedLimit] = useState<number>(60);
  const [limitSource, setLimitSource] = useState<SpeedLimitSource>("AUTO_DEFAULT");
  const [limitContext, setLimitContext] = useState<string>("Acquiring road & vision context");

  const [calibration, setCalibration] = useState<number>(1.0);
  const [autoCaptureArmed, setAutoCaptureArmed] = useState<boolean>(false);
  const [languageView, setLanguageView] = useState<LanguageView>("BOTH");

  const [isFlashingRed, setIsFlashingRed] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [activeRecord, setActiveRecord] = useState<ViolationRecord | null>(null);
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);

  const [history, setHistory] = useState<ViolationRecord[]>(() => {
    try {
      const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as ViolationRecord[]) : [];
    } catch {
      return [];
    }
  });

  const lastAutoTriggerRef = useRef<number>(0);
  const lastGeocodedCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const signOverrideUntilRef = useRef<number>(0);
  const visionPollBusyRef = useRef<boolean>(false);
  const visionBackoffUntilRef = useRef<number>(0);
  const limitSourceRef = useRef<SpeedLimitSource>(limitSource);
  const isAnalyzingRef = useRef<boolean>(isAnalyzing);

  limitSourceRef.current = limitSource;
  isAnalyzingRef.current = isAnalyzing;

  const cameraRadar = useCameraRadar(mode === "CAMERA_AI", calibration);
  const { cameraStatus, captureFrameDataUrl } = cameraRadar;
  const gpsHud = useGpsHud(mode === "GPS_HUD" || autoSpeedLimit);

  const liveSpeed = mode === "CAMERA_AI" ? cameraRadar.peakSpeed : gpsHud.speedKmh;

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 20)));
    } catch {
      // Ignore storage quota errors on high-res mobile captures
    }
  }, [history]);

  // 1. GPS & Road Context Auto Speed Limit Detection
  useEffect(() => {
    if (!autoSpeedLimit) return;

    const coords = gpsHud.coordinates;
    if (!coords) {
      if (gpsHud.status === "DENIED" || gpsHud.status === "UNAVAILABLE") {
        if (limitSource === "AUTO_DEFAULT") {
          setLimitContext("GPS unavailable · Using camera vision");
        }
      }
      return;
    }

    const prev = lastGeocodedCoordsRef.current;
    if (prev && haversineMeters(prev.lat, prev.lng, coords.lat, coords.lng) < 120) {
      return;
    }

    let cancelled = false;
    lastGeocodedCoordsRef.current = coords;

    fetchRoadSpeedLimit(coords.lat, coords.lng)
      .then((res) => {
        if (cancelled) return;
        // Respect active road-sign vision override until its TTL expires
        if (Date.now() < signOverrideUntilRef.current) return;

        setSpeedLimit(res.recommendedLimitKmh);
        setLimitSource("GPS_ROAD");
        const categoryText = res.roadCategory.replace("_", " ");
        setLimitContext(`GPS Road · ${res.roadLabel} (${categoryText})`);
      })
      .catch(() => {
        // Keep current limit gracefully if offline or Nominatim rate-limited
      });

    return () => {
      cancelled = true;
    };
  }, [autoSpeedLimit, gpsHud.coordinates, gpsHud.status, limitSource]);

  // 2. Periodic Lightweight AI Vision Sign & Environment Check in AUTO mode
  useEffect(() => {
    if (
      !autoSpeedLimit ||
      mode !== "CAMERA_AI" ||
      cameraStatus !== "ACTIVE"
    ) {
      return;
    }

    let cancelled = false;

    const runVisionCheck = async () => {
      if (
        cancelled ||
        isAnalyzingRef.current ||
        visionPollBusyRef.current ||
        Date.now() < visionBackoffUntilRef.current
      ) {
        return;
      }
      const frame = captureFrameDataUrl();
      if (!frame) return;

      visionPollBusyRef.current = true;
      try {
        const res = await fetchVisionSpeedLimit(frame);
        if (cancelled || res.detectedLimitKmh === null) return;

        if (res.source === "ROAD_SIGN") {
          signOverrideUntilRef.current = Date.now() + SIGN_OVERRIDE_TTL_MS;
          setSpeedLimit(res.detectedLimitKmh);
          setLimitSource("VISION_SIGN");
          setLimitContext(`Vision Sign "${res.signText}" detected`);
        } else if (
          res.source === "ENVIRONMENT" &&
          Date.now() >= signOverrideUntilRef.current &&
          limitSourceRef.current !== "GPS_ROAD"
        ) {
          setSpeedLimit(res.detectedLimitKmh);
          setLimitSource("VISION_ENV");
          setLimitContext(
            `Vision Zone · ${res.roadEnvironment.replace("_", " ")}`
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : "";
        if (msg.includes("quota") || msg.includes("rate limit") || msg.includes("429")) {
          visionBackoffUntilRef.current = Date.now() + VISION_RATE_LIMIT_BACKOFF_MS;
        }
      } finally {
        visionPollBusyRef.current = false;
      }
    };

    const initialTimer = window.setTimeout(runVisionCheck, 8000);
    const intervalId = window.setInterval(runVisionCheck, VISION_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearTimeout(initialTimer);
      clearInterval(intervalId);
    };
  }, [autoSpeedLimit, cameraStatus, captureFrameDataUrl, mode]);

  const handleSelectManualLimit = (limit: number) => {
    setAutoSpeedLimit(false);
    setSpeedLimit(limit);
    setLimitSource("MANUAL");
    setLimitContext(`Manual override · ${limit} KM/H`);
    signOverrideUntilRef.current = 0;
  };

  const handleEnableAutoLimit = () => {
    setAutoSpeedLimit(true);
    setLimitSource("AUTO_DEFAULT");
    setLimitContext("Acquiring road & vision context");
    lastGeocodedCoordsRef.current = null;
    signOverrideUntilRef.current = 0;
  };

  const triggerCaptureAndAnalyze = useCallback(
    async (
      triggerType: "AUTO_OVERSPEED" | "MANUAL_SCAN",
      overrideImageDataUrl?: string
    ) => {
      if (isAnalyzing) return;

      const snapshotUrl =
        overrideImageDataUrl ||
        (mode === "CAMERA_AI" ? cameraRadar.captureFrameDataUrl() : null);

      const capturedSpeed = liveSpeed;
      const activeLimitAtCapture = speedLimit;
      const isViolation = capturedSpeed > activeLimitAtCapture;
      const timestamp = new Date().toLocaleString("en-GB", { hour12: false });

      if (isViolation || triggerType === "AUTO_OVERSPEED") {
        setIsFlashingRed(true);
        window.setTimeout(() => setIsFlashingRed(false), 1300);
      }
      playRadarAlert(isViolation);

      if (!snapshotUrl) {
        const gpsOnlyRecord: ViolationRecord = {
          id: crypto.randomUUID(),
          timestamp,
          mode,
          triggerType,
          capturedSpeed,
          speedLimit: activeLimitAtCapture,
          isViolation,
          rawSnapshotUrl: "",
          watermarkedSnapshotUrl: "",
          coordinates: gpsHud.coordinates,
          analysis: null,
          error:
            mode === "GPS_HUD"
              ? "GPS HUD telemetry logged. Switch to Camera AI Radar or upload a photo for optical ANPR."
              : "Camera feed not ready yet. Allow camera access or upload a photo to run ANPR.",
        };
        setActiveRecord(gpsOnlyRecord);
        setHistory((prev) => [gpsOnlyRecord, ...prev].slice(0, 20));
        return;
      }

      const initialWatermark = await createWatermarkedEvidence({
        imageDataUrl: snapshotUrl,
        speed: capturedSpeed,
        limit: activeLimitAtCapture,
        timestamp,
        plateNumber: "SCANNING...",
        modeLabel: mode === "CAMERA_AI" ? "AI CAMERA RADAR" : "GPS HUD",
      });

      const pendingRecord: ViolationRecord = {
        id: crypto.randomUUID(),
        timestamp,
        mode,
        triggerType,
        capturedSpeed,
        speedLimit: activeLimitAtCapture,
        isViolation,
        rawSnapshotUrl: snapshotUrl,
        watermarkedSnapshotUrl: initialWatermark,
        coordinates: gpsHud.coordinates,
        analysis: null,
      };

      setActiveRecord(pendingRecord);
      setIsAnalyzing(true);

      try {
        const analysis = await analyzeVehicleFrame({
          imageDataUrl: snapshotUrl,
          capturedSpeed,
          speedLimit: activeLimitAtCapture,
        });

        let effectiveLimit = activeLimitAtCapture;
        const signDetection = analysis.speedLimitDetection;

        if (autoSpeedLimit && signDetection && signDetection.detectedLimitKmh !== null) {
          if (signDetection.source === "ROAD_SIGN") {
            effectiveLimit = signDetection.detectedLimitKmh;
            signOverrideUntilRef.current = Date.now() + SIGN_OVERRIDE_TTL_MS;
            setSpeedLimit(effectiveLimit);
            setLimitSource("VISION_SIGN");
            setLimitContext(`Vision Sign "${signDetection.signText}" detected`);
          } else if (
            signDetection.source === "ENVIRONMENT" &&
            Date.now() >= signOverrideUntilRef.current &&
            limitSource !== "GPS_ROAD"
          ) {
            effectiveLimit = signDetection.detectedLimitKmh;
            setSpeedLimit(effectiveLimit);
            setLimitSource("VISION_ENV");
            setLimitContext(
              `Vision Zone · ${signDetection.roadEnvironment.replace("_", " ")}`
            );
          }
        }

        const effectiveViolation = capturedSpeed > effectiveLimit;

        const finalWatermark = await createWatermarkedEvidence({
          imageDataUrl: snapshotUrl,
          speed: capturedSpeed,
          limit: effectiveLimit,
          timestamp,
          plateNumber: analysis.plateNumber.en || "UNREADABLE",
          modeLabel: mode === "CAMERA_AI" ? "AI CAMERA RADAR" : "GPS HUD",
        });

        const completed: ViolationRecord = {
          ...pendingRecord,
          speedLimit: effectiveLimit,
          isViolation: effectiveViolation,
          watermarkedSnapshotUrl: finalWatermark,
          analysis,
        };

        setActiveRecord(completed);
        setHistory((prev) => [completed, ...prev].slice(0, 20));
      } catch (err) {
        const message = err instanceof Error ? err.message : "Gemini Vision analysis failed.";
        const failedRecord: ViolationRecord = {
          ...pendingRecord,
          error: message,
        };
        setActiveRecord(failedRecord);
        setHistory((prev) => [failedRecord, ...prev].slice(0, 20));
      } finally {
        setIsAnalyzing(false);
      }
    },
    [
      autoSpeedLimit,
      cameraRadar,
      gpsHud.coordinates,
      isAnalyzing,
      limitSource,
      liveSpeed,
      mode,
      speedLimit,
    ]
  );

  useEffect(() => {
    if (!autoCaptureArmed || isAnalyzing) return;
    if (liveSpeed <= speedLimit) return;

    const now = Date.now();
    if (now - lastAutoTriggerRef.current < 6000) return;

    lastAutoTriggerRef.current = now;
    triggerCaptureAndAnalyze("AUTO_OVERSPEED");
  }, [autoCaptureArmed, isAnalyzing, liveSpeed, speedLimit, triggerCaptureAndAnalyze]);

  const handleDownloadSnapshot = (record: ViolationRecord) => {
    const src = record.watermarkedSnapshotUrl || record.rawSnapshotUrl;
    if (!src) return;
    const a = document.createElement("a");
    a.href = src;
    const plateSlug = (record.analysis?.plateNumber.en || "EVIDENCE").replace(/[^a-zA-Z0-9-_]/g, "_");
    a.download = `AEGIS-${plateSlug}-${record.capturedSpeed}KMH.jpg`;
    a.click();
  };

  const violationCount = history.filter((h) => h.isViolation).length;

  return (
    <div className="min-h-[100dvh] bg-[#090d16] text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-cyan-500/20 bg-[#090d16]/90 backdrop-blur-md px-4 sm:px-6 py-2.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
            <RadarLogo className="w-8 h-8 shrink-0" />
            <h1 className="font-hud text-sm sm:text-base font-extrabold tracking-wider text-slate-100">
              SPEED METER <span className="text-[#00e5ff]">V1.0</span>
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[#0c111d] hover:bg-slate-800 border border-cyan-500/35 text-cyan-200 font-mono-tech text-xs font-semibold transition whitespace-nowrap shrink-0 tabular-nums"
          >
            <History className="w-4 h-4 text-cyan-400" />
            <span>Log ({history.length})</span>
            {violationCount > 0 && (
              <span className="text-red-400 font-bold">· {violationCount} Alert(s)</span>
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <section className="lg:col-span-7 flex flex-col gap-4">
          <div className="flex items-center rounded-xl bg-[#0c111d] p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => setMode("CAMERA_AI")}
              className={`min-h-[42px] flex-1 inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg font-mono-tech text-xs font-bold transition whitespace-nowrap shrink-0 ${
                mode === "CAMERA_AI"
                  ? "bg-cyan-500 text-slate-950"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Camera className="w-4 h-4" />
              Camera AI Radar
            </button>
            <button
              type="button"
              onClick={() => setMode("GPS_HUD")}
              className={`min-h-[42px] flex-1 inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg font-mono-tech text-xs font-bold transition whitespace-nowrap shrink-0 ${
                mode === "GPS_HUD"
                  ? "bg-cyan-500 text-slate-950"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Gauge className="w-4 h-4" />
              GPS HUD Mode
            </button>
          </div>

          <div className="relative w-full min-h-[360px] sm:min-h-[430px] lg:h-[clamp(450px,55dvh,560px)] shrink-0">
            <TacticalHud
              mode={mode}
              speedLimit={speedLimit}
              isAutoLimit={autoSpeedLimit}
              speedLimitContext={limitContext}
              liveSpeed={liveSpeed}
              isFlashingRed={isFlashingRed}
              isAnalyzing={isAnalyzing}
              videoRef={cameraRadar.videoRef}
              cameraStatus={cameraRadar.cameraStatus}
              cameraError={cameraRadar.cameraError}
              modelLoading={cameraRadar.modelLoading}
              modelReady={cameraRadar.modelReady}
              trackedVehicles={cameraRadar.trackedVehicles}
              videoDimensions={cameraRadar.videoDimensions}
              onRetryCamera={cameraRadar.retryCamera}
              onUploadEvidence={(url) => triggerCaptureAndAnalyze("MANUAL_SCAN", url)}
              gps={gpsHud}
            />
          </div>

          <div className="relative z-10 rounded-2xl border border-slate-800 bg-[#0c111d] p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <span className="block font-mono-tech text-[11px] text-slate-400">
                  Speed Limit Threshold (KM/H)
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleEnableAutoLimit}
                    className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-hud text-xs font-bold border transition whitespace-nowrap shrink-0 ${
                      autoSpeedLimit
                        ? "bg-cyan-500/20 text-cyan-200 border-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.35)]"
                        : "bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                    AUTO
                  </button>

                  {SPEED_LIMITS.map((limit) => {
                    const isManualSelected = !autoSpeedLimit && speedLimit === limit;
                    const isAutoMatched = autoSpeedLimit && speedLimit === limit;
                    return (
                      <button
                        key={limit}
                        type="button"
                        onClick={() => handleSelectManualLimit(limit)}
                        className={`min-h-[40px] px-3.5 py-1.5 rounded-lg font-hud text-xs font-bold border transition tabular-nums ${
                          isManualSelected
                            ? "bg-amber-500 text-slate-950 border-amber-400"
                            : isAutoMatched
                            ? "bg-slate-800 border-cyan-500/50 text-cyan-200"
                            : "bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500"
                        }`}
                      >
                        {limit}
                      </button>
                    );
                  })}
                </div>
                <p className="font-mono-tech text-[11px] text-slate-400 tabular-nums">
                  {autoSpeedLimit ? (
                    <span className="text-cyan-300">{limitContext}</span>
                  ) : (
                    <span>{limitContext}</span>
                  )}
                </p>
              </div>

              <div className="sm:pt-5 shrink-0">
                <button
                  type="button"
                  onClick={() => setAutoCaptureArmed((a) => !a)}
                  className={`w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border font-mono-tech text-xs font-bold transition whitespace-nowrap shrink-0 ${
                    autoCaptureArmed
                      ? "bg-red-500/20 border-red-500 text-red-300"
                      : "bg-slate-900 border-slate-700 text-slate-200 hover:text-white hover:border-slate-500"
                  }`}
                >
                  <Radio className={`w-4 h-4 ${autoCaptureArmed ? "animate-pulse text-red-400" : ""}`} />
                  Auto-Capture: {autoCaptureArmed ? "Armed" : "Off"}
                </button>
              </div>
            </div>

            {mode === "CAMERA_AI" && (
              <div className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                <div className="flex items-center justify-between sm:w-52 shrink-0">
                  <span className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-cyan-300">
                    <Sliders className="w-3.5 h-3.5" />
                    Radar Calibration
                  </span>
                  <span className="font-mono-tech text-xs font-bold text-amber-300 tabular-nums">
                    {calibration.toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={3.0}
                  step={0.1}
                  value={calibration}
                  onChange={(e) => setCalibration(parseFloat(e.target.value))}
                  aria-label="Radar calibration multiplier"
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>
            )}

            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => triggerCaptureAndAnalyze("MANUAL_SCAN")}
              className={`group relative overflow-hidden min-h-[54px] w-full px-5 py-3.5 rounded-xl border transition-all duration-200 flex items-center justify-center gap-3 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00e5ff] ${
                isAnalyzing
                  ? "bg-[#081322] border-[#00e5ff]/80 shadow-[0_0_28px_rgba(0,229,255,0.28),inset_0_0_20px_rgba(0,229,255,0.14)] cursor-wait"
                  : "bg-gradient-to-b from-[#111c30] via-[#0b1322] to-[#080e1a] border-[#00e5ff]/55 shadow-[0_0_20px_rgba(0,229,255,0.14),inset_0_1px_0_rgba(0,229,255,0.2)] hover:border-[#00e5ff] hover:shadow-[0_0_30px_rgba(0,229,255,0.34),inset_0_0_22px_rgba(0,229,255,0.12)] active:shadow-[0_0_36px_rgba(0,229,255,0.48),inset_0_0_28px_rgba(0,229,255,0.22)]"
              }`}
            >
              {/* Subtle top/bottom inner glass sheen on hover */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-[#00e5ff]/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200"
              />

              {/* Active laser scan bar when Gemini Vision is analyzing */}
              {isAnalyzing && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-[#00e5ff]/25 to-transparent animate-trigger-scan"
                />
              )}

              {/* HUD Tactical Corner Brackets */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t-2 border-l-2 border-[#00e5ff]/80 group-hover:border-[#00e5ff] transition-colors"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1.5 right-1.5 w-2.5 h-2.5 border-t-2 border-r-2 border-[#00e5ff]/80 group-hover:border-[#00e5ff] transition-colors"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-1.5 left-1.5 w-2.5 h-2.5 border-b-2 border-l-2 border-[#00e5ff]/80 group-hover:border-[#00e5ff] transition-colors"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b-2 border-r-2 border-[#00e5ff]/80 group-hover:border-[#00e5ff] transition-colors"
              />

              {isAnalyzing ? (
                <span
                  aria-hidden="true"
                  className="relative w-4 h-4 rounded-full border-2 border-[#00e5ff] border-t-transparent animate-spin shrink-0"
                />
              ) : (
                <Zap className="relative w-5 h-5 text-[#00e5ff] fill-[#00e5ff]/25 drop-shadow-[0_0_8px_rgba(0,229,255,0.75)] group-hover:scale-110 transition-transform duration-200 shrink-0" />
              )}

              <span className="relative font-hud text-sm sm:text-base font-extrabold tracking-[0.14em] uppercase text-cyan-50 group-hover:text-white transition-colors">
                {isAnalyzing ? "Scanning Target Frame..." : "Capture & Analyze"}
              </span>
            </button>
          </div>
        </section>

        <section className="lg:col-span-5">
          <IntelligenceCard
            record={activeRecord}
            isAnalyzing={isAnalyzing}
            languageView={languageView}
            onChangeLanguage={setLanguageView}
            onDownloadSnapshot={handleDownloadSnapshot}
          />
        </section>
      </main>

      <HistoryDrawer
        isOpen={historyOpen}
        records={history}
        onClose={() => setHistoryOpen(false)}
        onSelectRecord={(rec) => setActiveRecord(rec)}
        onDownloadPng={handleDownloadSnapshot}
        onClearHistory={() => {
          setHistory([]);
          localStorage.removeItem(HISTORY_STORAGE_KEY);
        }}
      />
    </div>
  );
}

export default App;
