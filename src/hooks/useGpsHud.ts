import { useEffect, useRef, useState } from "react";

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

export interface GpsTelemetry {
  speedKmh: number;
  accuracyMeters: number | null;
  heading: number | null;
  coordinates: { lat: number; lng: number } | null;
  status: "LOCKED" | "ACQUIRING" | "DENIED" | "UNAVAILABLE";
  error: string | null;
}

export function useGpsHud(enabled: boolean): GpsTelemetry {
  const [telemetry, setTelemetry] = useState<GpsTelemetry>({
    speedKmh: 0,
    accuracyMeters: null,
    heading: null,
    coordinates: null,
    status: "ACQUIRING",
    error: null,
  });

  const prevPointRef = useRef<{ lat: number; lng: number; time: number } | null>(null);

  useEffect(() => {
    if (!enabled) return;

    if (!("geolocation" in navigator)) {
      setTelemetry((prev) => ({
        ...prev,
        status: "UNAVAILABLE",
        error: "Geolocation API is not supported on this browser.",
      }));
      return;
    }

    setTelemetry((prev) => ({ ...prev, status: "ACQUIRING", error: null }));

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, speed, accuracy, heading } = pos.coords;
        let kmh = 0;

        if (speed !== null && speed >= 0) {
          kmh = speed * 3.6;
        } else if (prevPointRef.current) {
          const dt = (pos.timestamp - prevPointRef.current.time) / 1000;
          if (dt > 0.5) {
            const dist = haversineMeters(
              prevPointRef.current.lat,
              prevPointRef.current.lng,
              latitude,
              longitude
            );
            if (dist > Math.max(3, (accuracy || 10) * 0.4)) {
              kmh = (dist / dt) * 3.6;
            }
          }
        }

        prevPointRef.current = { lat: latitude, lng: longitude, time: pos.timestamp };

        setTelemetry({
          speedKmh: Math.min(280, Math.round(kmh)),
          accuracyMeters: accuracy ? Math.round(accuracy) : null,
          heading: heading !== null && !Number.isNaN(heading) ? Math.round(heading) : null,
          coordinates: { lat: latitude, lng: longitude },
          status: "LOCKED",
          error: null,
        });
      },
      (err) => {
        setTelemetry((prev) => ({
          ...prev,
          status: err.code === err.PERMISSION_DENIED ? "DENIED" : "UNAVAILABLE",
          error: err.message || "Unable to acquire GPS signal.",
        }));
      },
      {
        enableHighAccuracy: true,
        maximumAge: 500,
        timeout: 12000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [enabled]);

  return telemetry;
}
