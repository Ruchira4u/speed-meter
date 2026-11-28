import { useCallback, useEffect, useRef, useState } from "react";
import * as tf from "@tensorflow/tfjs";
import * as cocoSsd from "@tensorflow-models/coco-ssd";
import type { TrackedVehicle } from "../types/radar";

const VEHICLE_CLASSES = new Set(["car", "truck", "bus", "motorcycle", "bicycle"]);

interface TrackHistory {
  id: number;
  cx: number;
  cy: number;
  height: number;
  timestamp: number;
  emaSpeed: number;
  lastSeen: number;
}

export type CameraStatus =
  | "IDLE"
  | "REQUESTING"
  | "ACTIVE"
  | "DENIED"
  | "UNAVAILABLE"
  | "ERROR";

export function useCameraRadar(enabled: boolean, calibrationFactor: number) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const modelRef = useRef<cocoSsd.ObjectDetection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const tracksRef = useRef<TrackHistory[]>([]);
  const nextIdRef = useRef(1);
  const calibrationRef = useRef(calibrationFactor);

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>("IDLE");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [modelLoading, setModelLoading] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [trackedVehicles, setTrackedVehicles] = useState<TrackedVehicle[]>([]);
  const [peakSpeed, setPeakSpeed] = useState(0);
  const [videoDimensions, setVideoDimensions] = useState({ width: 1280, height: 720 });

  useEffect(() => {
    calibrationRef.current = calibrationFactor;
  }, [calibrationFactor]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTrackedVehicles([]);
    setPeakSpeed(0);
  }, []);

  const startCamera = useCallback(async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraStatus("UNAVAILABLE");
      setCameraError("Camera API unavailable. Ensure HTTPS or localhost is used.");
      return;
    }

    setCameraStatus("REQUESTING");
    setCameraError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setVideoDimensions({
          width: videoRef.current.videoWidth || 1280,
          height: videoRef.current.videoHeight || 720,
        });
      }
      setCameraStatus("ACTIVE");
    } catch (err) {
      const error = err as DOMException;
      if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
        setCameraStatus("DENIED");
        setCameraError(
          "Camera permission denied. Enable camera access in browser settings or upload a traffic frame."
        );
      } else if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
        setCameraStatus("UNAVAILABLE");
        setCameraError("No camera hardware detected on this device. You can upload a frame instead.");
      } else {
        setCameraStatus("ERROR");
        setCameraError(error.message || "Failed to initialize rear camera.");
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled || modelRef.current) return;
    let cancelled = false;

    const loadModel = async () => {
      setModelLoading(true);
      try {
        await tf.ready();
        const loaded = await cocoSsd.load({ base: "lite_mobilenet_v2" });
        if (!cancelled) {
          modelRef.current = loaded;
          setModelReady(true);
        }
      } catch (e) {
        console.error("TensorFlow COCO-SSD load failed:", e);
      } finally {
        if (!cancelled) setModelLoading(false);
      }
    };

    loadModel();
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  useEffect(() => {
    if (enabled) {
      startCamera();
    } else {
      stopCamera();
      setCameraStatus("IDLE");
    }
    return () => {
      stopCamera();
    };
  }, [enabled, startCamera, stopCamera]);

  useEffect(() => {
    if (!enabled || cameraStatus !== "ACTIVE" || !modelReady) return;

    let stopped = false;
    let timerId: number;

    const detectFrame = async () => {
      if (stopped) return;
      const video = videoRef.current;
      const model = modelRef.current;

      if (video && model && video.readyState >= 2 && video.videoWidth > 0) {
        if (
          video.videoWidth !== videoDimensions.width ||
          video.videoHeight !== videoDimensions.height
        ) {
          setVideoDimensions({ width: video.videoWidth, height: video.videoHeight });
        }

        try {
          const predictions = await model.detect(video, 8, 0.42);
          const now = performance.now();
          const vehicles = predictions.filter((p) => VEHICLE_CLASSES.has(p.class));

          tracksRef.current = tracksRef.current.filter((t) => now - t.lastSeen < 1200);

          const frameCenterX = video.videoWidth / 2;
          const frameCenterY = video.videoHeight / 2;
          let bestPrimaryIdx = -1;
          let bestCenterDist = Infinity;

          const currentTracked: TrackedVehicle[] = vehicles.map((pred, idx) => {
            const [x, y, w, h] = pred.bbox;
            const cx = x + w / 2;
            const cy = y + h / 2;

            let matched: TrackHistory | null = null;
            let minDist = Math.max(w, h) * 0.95;

            for (const track of tracksRef.current) {
              const dist = Math.hypot(cx - track.cx, cy - track.cy);
              if (dist < minDist) {
                minDist = dist;
                matched = track;
              }
            }

            let speedKmh = 0;
            let id = 0;

            if (matched) {
              const dtSec = Math.max((now - matched.timestamp) / 1000, 0.05);
              const pixelMove = Math.hypot(cx - matched.cx, cy - matched.cy);
              const avgHeight = Math.max((h + matched.height) / 2, 48);
              const depthShift = Math.abs(h - matched.height) * 0.7;
              const effectiveNormalizedMove = (pixelMove + depthShift) / avgHeight;

              const instantSpeed =
                pixelMove < 4 && depthShift < 3
                  ? 0
                  : Math.min(220, (effectiveNormalizedMove / dtSec) * 32 * calibrationRef.current);

              const smoothed = matched.emaSpeed * 0.62 + instantSpeed * 0.38;

              matched.cx = cx;
              matched.cy = cy;
              matched.height = h;
              matched.timestamp = now;
              matched.lastSeen = now;
              matched.emaSpeed = smoothed;

              speedKmh = Math.round(smoothed);
              id = matched.id;
            } else {
              id = nextIdRef.current++;
              tracksRef.current.push({
                id,
                cx,
                cy,
                height: h,
                timestamp: now,
                emaSpeed: 0,
                lastSeen: now,
              });
            }

            const centerDist = Math.hypot(cx - frameCenterX, cy - frameCenterY);
            if (centerDist < bestCenterDist) {
              bestCenterDist = centerDist;
              bestPrimaryIdx = idx;
            }

            return {
              id,
              label: pred.class.toUpperCase(),
              confidence: pred.score,
              bbox: [x, y, w, h],
              speedKmh,
              isPrimary: false,
            };
          });

          if (bestPrimaryIdx >= 0 && currentTracked[bestPrimaryIdx]) {
            currentTracked[bestPrimaryIdx].isPrimary = true;
          }

          const maxSpeed = currentTracked.reduce((m, v) => Math.max(m, v.speedKmh), 0);
          if (!stopped) {
            setTrackedVehicles(currentTracked);
            setPeakSpeed(maxSpeed);
          }
        } catch (err) {
          console.warn("Detection cycle skipped:", err);
        }
      }

      if (!stopped) {
        timerId = window.setTimeout(() => {
          requestAnimationFrame(detectFrame);
        }, 90);
      }
    };

    requestAnimationFrame(detectFrame);

    return () => {
      stopped = true;
      clearTimeout(timerId);
    };
  }, [enabled, cameraStatus, modelReady, videoDimensions.height, videoDimensions.width]);

  const captureFrameDataUrl = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) return null;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.92);
  }, []);

  return {
    videoRef,
    cameraStatus,
    cameraError,
    modelLoading,
    modelReady,
    trackedVehicles,
    peakSpeed,
    videoDimensions,
    retryCamera: startCamera,
    captureFrameDataUrl,
  };
}
