export type RadarMode = "CAMERA_AI" | "GPS_HUD";
export type LanguageView = "BOTH" | "EN" | "SI";

export type SpeedLimitSource =
  | "MANUAL"
  | "GPS_ROAD"
  | "VISION_SIGN"
  | "VISION_ENV"
  | "AUTO_DEFAULT";

export interface RoadContextResult {
  recommendedLimitKmh: number;
  roadCategory: "EXPRESSWAY" | "MAIN_HIGHWAY" | "URBAN" | "RESIDENTIAL_SCHOOL" | "UNKNOWN";
  roadLabel: string;
}

export interface VisionSpeedLimitResult {
  detectedLimitKmh: number | null;
  source: "ROAD_SIGN" | "ENVIRONMENT" | "NONE";
  roadEnvironment: "EXPRESSWAY" | "HIGHWAY" | "URBAN" | "SCHOOL_RESIDENTIAL" | "UNKNOWN";
  signText: string;
}

export interface TrackedVehicle {
  id: number;
  label: string;
  confidence: number;
  bbox: [number, number, number, number];
  speedKmh: number;
  isPrimary: boolean;
}

export interface AnprAnalysisResult {
  plateNumber: {
    en: string;
    si: string;
    confidence: "HIGH" | "MEDIUM" | "LOW" | "NONE";
  };
  vehicleDescription: {
    en: string;
    si: string;
    vehicleType: string;
    color: string;
    makeModelEstimate: string;
  };
  driverObservation: {
    en: string;
    si: string;
    seatbeltOrHelmet: "COMPLIANT" | "NON_COMPLIANT" | "NOT_VISIBLE";
    distractionDetected: boolean;
  };
  tacticalAssessment: {
    riskLevel: "LOW" | "MODERATE" | "HIGH";
    en: string;
    si: string;
  };
  speedLimitDetection?: {
    detectedLimitKmh: number | null;
    source: "ROAD_SIGN" | "ENVIRONMENT" | "NONE";
    roadEnvironment: "EXPRESSWAY" | "HIGHWAY" | "URBAN" | "SCHOOL_RESIDENTIAL" | "UNKNOWN";
    signText: string;
  };
}

export interface ViolationRecord {
  id: string;
  timestamp: string;
  mode: RadarMode;
  triggerType: "AUTO_OVERSPEED" | "MANUAL_SCAN";
  capturedSpeed: number;
  speedLimit: number;
  isViolation: boolean;
  rawSnapshotUrl: string;
  watermarkedSnapshotUrl: string;
  coordinates?: { lat: number; lng: number } | null;
  analysis: AnprAnalysisResult | null;
  error?: string;
}
