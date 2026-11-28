import React from "react";
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Download,
  Eye,
  Languages,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import type { LanguageView, ViolationRecord } from "../types/radar";

interface IntelligenceCardProps {
  record: ViolationRecord | null;
  isAnalyzing: boolean;
  languageView: LanguageView;
  onChangeLanguage: (lang: LanguageView) => void;
  onDownloadSnapshot: (record: ViolationRecord) => void;
}

export const IntelligenceCard: React.FC<IntelligenceCardProps> = ({
  record,
  isAnalyzing,
  languageView,
  onChangeLanguage,
  onDownloadSnapshot,
}) => {
  if (!record && !isAnalyzing) {
    return (
      <div className="rounded-2xl border border-slate-800/90 bg-[#0c111d] p-6 text-center flex flex-col items-center justify-center min-h-[280px] h-full">
        <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mb-3">
          <Eye className="w-6 h-6 text-cyan-400" />
        </div>
        <h2 className="font-hud text-sm tracking-wider text-slate-200">
          ANPR Intelligence Standby
        </h2>
        <p className="mt-2 text-xs sm:text-sm text-slate-400 max-w-sm leading-relaxed">
          Tap <span className="text-cyan-300 font-semibold">Capture &amp; Analyze</span>, upload a
          frame, or arm <span className="text-amber-300 font-semibold">Auto-Capture</span> to
          extract plate OCR, vehicle details, and driver safety checks in English and සිංහල.
        </p>
      </div>
    );
  }

  const analysis = record?.analysis;
  const showEn = languageView === "EN" || languageView === "BOTH";
  const showSi = languageView === "SI" || languageView === "BOTH";

  return (
    <div className="rounded-2xl border border-cyan-500/25 bg-[#0c111d] overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-800 bg-[#070a12]/80 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              isAnalyzing
                ? "bg-cyan-400 animate-ping"
                : record?.isViolation
                ? "bg-red-500"
                : "bg-emerald-400"
            }`}
          />
          <h2 className="font-hud text-xs tracking-wider text-slate-100">
            Evidence &amp; ANPR Report
          </h2>
        </div>

        <div className="inline-flex items-center rounded-lg bg-slate-900 p-1 border border-slate-700/80">
          <Languages className="w-3.5 h-3.5 text-cyan-400 mx-1.5 hidden sm:block" />
          {(
            [
              { id: "EN", label: "English" },
              { id: "SI", label: "සිංහල" },
              { id: "BOTH", label: "Both" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeLanguage(opt.id)}
              className={`min-h-[34px] px-2.5 py-1 rounded-md text-[11px] font-semibold transition whitespace-nowrap shrink-0 ${
                languageView === opt.id
                  ? "bg-cyan-500 text-slate-950"
                  : "text-slate-400 hover:text-slate-200"
              } ${opt.id === "SI" ? "font-sinhala" : "font-mono-tech"}`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {record && (
        <div className="p-4 space-y-4">
          {record.watermarkedSnapshotUrl || record.rawSnapshotUrl ? (
            <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-black">
              <img
                src={record.watermarkedSnapshotUrl || record.rawSnapshotUrl}
                alt="Captured tactical vehicle evidence"
                referrerPolicy="no-referrer"
                className="w-full max-h-64 object-cover"
              />
              <button
                type="button"
                onClick={() => onDownloadSnapshot(record)}
                className="min-h-[38px] absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#070a12]/90 hover:bg-cyan-500 hover:text-slate-950 border border-cyan-400/50 text-cyan-200 text-[11px] font-mono-tech font-semibold backdrop-blur-md transition whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Save PNG
              </button>
            </div>
          ) : null}

          {isAnalyzing && !analysis && (
            <div className="py-6 text-center space-y-2">
              <div className="inline-block w-7 h-7 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
              <p className="font-mono-tech text-xs text-cyan-300">
                Analyzing plate, vehicle, and driver via Gemini Vision...
              </p>
            </div>
          )}

          {record.error && (
            <div className="rounded-xl border border-red-500/40 bg-red-950/30 p-3 flex items-start gap-2.5 text-xs text-red-200">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{record.error}</span>
            </div>
          )}

          {analysis && (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono-tech text-[11px] text-amber-300">
                    License Plate · Confidence {analysis.plateNumber.confidence}
                  </div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    {showEn && (
                      <span className="font-hud text-xl sm:text-2xl font-bold text-amber-200 tracking-wider">
                        {analysis.plateNumber.en}
                      </span>
                    )}
                    {showSi && (
                      <span className="font-sinhala text-base sm:text-lg font-bold text-amber-100">
                        {analysis.plateNumber.si}
                      </span>
                    )}
                  </div>
                </div>

                <div
                  className={`font-mono-tech text-xs font-bold tabular-nums ${
                    record.isViolation ? "text-red-300" : "text-emerald-300"
                  }`}
                >
                  {record.capturedSpeed} / {record.speedLimit} KM/H ·{" "}
                  {record.isViolation ? "Overspeed" : "Compliant"}
                </div>
              </div>

              <div
                className={`grid gap-3 ${
                  languageView === "BOTH" ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"
                }`}
              >
                <div className="rounded-xl border border-slate-800 bg-[#070a12]/75 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] font-semibold text-cyan-300">
                      <Car className="w-4 h-4" />
                      Vehicle Details
                    </span>
                    <span className="font-mono-tech text-[11px] text-slate-400 truncate">
                      {analysis.vehicleDescription.color} · {analysis.vehicleDescription.vehicleType}
                    </span>
                  </div>

                  {showEn && (
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      {analysis.vehicleDescription.en}
                    </p>
                  )}
                  {showSi && (
                    <p className="font-sinhala text-xs sm:text-sm text-cyan-100/90 leading-relaxed border-t border-slate-800/80 pt-2">
                      {analysis.vehicleDescription.si}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#070a12]/75 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] font-semibold text-cyan-300">
                      <UserCheck className="w-4 h-4" />
                      Driver &amp; Safety
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono-tech text-[11px] font-semibold ${
                        analysis.driverObservation.seatbeltOrHelmet === "COMPLIANT"
                          ? "text-emerald-300"
                          : analysis.driverObservation.seatbeltOrHelmet === "NON_COMPLIANT"
                          ? "text-red-300"
                          : "text-slate-400"
                      }`}
                    >
                      {analysis.driverObservation.seatbeltOrHelmet === "COMPLIANT" ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <ShieldAlert className="w-3.5 h-3.5" />
                      )}
                      {analysis.driverObservation.seatbeltOrHelmet.replace("_", " ")}
                    </span>
                  </div>

                  {showEn && (
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      {analysis.driverObservation.en}
                    </p>
                  )}
                  {showSi && (
                    <p className="font-sinhala text-xs sm:text-sm text-cyan-100/90 leading-relaxed border-t border-slate-800/80 pt-2">
                      {analysis.driverObservation.si}
                    </p>
                  )}

                  {analysis.driverObservation.distractionDetected && (
                    <div className="inline-flex items-center gap-1.5 text-red-300 text-[11px] font-mono-tech font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Distraction or Phone Use Detected
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 text-xs space-y-1.5">
                <div className="font-mono-tech text-[11px] text-slate-400">
                  Tactical Assessment · Risk Level{" "}
                  <span
                    className={
                      analysis.tacticalAssessment.riskLevel === "HIGH"
                        ? "text-red-400 font-bold"
                        : analysis.tacticalAssessment.riskLevel === "MODERATE"
                        ? "text-amber-400 font-bold"
                        : "text-emerald-400 font-bold"
                    }
                  >
                    {analysis.tacticalAssessment.riskLevel}
                  </span>
                </div>
                {analysis.speedLimitDetection &&
                  analysis.speedLimitDetection.detectedLimitKmh !== null && (
                    <div className="font-mono-tech text-[11px] text-cyan-300 tabular-nums">
                      Speed Context:{" "}
                      {analysis.speedLimitDetection.source === "ROAD_SIGN"
                        ? `Road Sign "${analysis.speedLimitDetection.signText}"`
                        : analysis.speedLimitDetection.roadEnvironment.replace("_", " ")}{" "}
                      · {analysis.speedLimitDetection.detectedLimitKmh} KM/H
                    </div>
                  )}
                {showEn && <p className="text-slate-200 leading-relaxed">{analysis.tacticalAssessment.en}</p>}
                {showSi && (
                  <p className="font-sinhala text-slate-300 leading-relaxed">
                    {analysis.tacticalAssessment.si}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
