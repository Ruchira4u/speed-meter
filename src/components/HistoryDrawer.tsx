import React, { useState } from "react";
import { Download, FileJson, ShieldAlert, Trash2, X } from "lucide-react";
import type { ViolationRecord } from "../types/radar";

interface HistoryDrawerProps {
  isOpen: boolean;
  records: ViolationRecord[];
  onClose: () => void;
  onSelectRecord: (record: ViolationRecord) => void;
  onDownloadPng: (record: ViolationRecord) => void;
  onClearHistory: () => void;
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({
  isOpen,
  records,
  onClose,
  onSelectRecord,
  onDownloadPng,
  onClearHistory,
}) => {
  const [violationsOnly, setViolationsOnly] = useState(false);

  if (!isOpen) return null;

  const filtered = violationsOnly ? records.filter((r) => r.isViolation) : records;

  const handleExportJson = () => {
    const sanitized = records.map(
      ({ rawSnapshotUrl: _r, watermarkedSnapshotUrl: _w, ...rest }) => rest
    );
    const blob = new Blob([JSON.stringify(sanitized, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aegis-anpr-log-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-md h-full bg-[#070a12] border-l border-cyan-500/30 flex flex-col shadow-2xl">
        <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-hud text-sm tracking-wider text-cyan-300">
              Violation &amp; Scan Log
            </h2>
            <p className="font-mono-tech text-[11px] text-slate-400 tabular-nums">
              {records.length} Record(s) Archived
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scan log"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 py-2.5 border-b border-slate-800/80 flex items-center justify-between gap-2 bg-[#0c111d]">
          <button
            type="button"
            onClick={() => setViolationsOnly((v) => !v)}
            className={`min-h-[38px] px-3 py-1 rounded-md font-mono-tech text-[11px] border transition whitespace-nowrap shrink-0 ${
              violationsOnly
                ? "bg-red-500/20 border-red-500/60 text-red-300"
                : "bg-slate-900 border-slate-700 text-slate-300"
            }`}
          >
            {violationsOnly ? "Violations Only" : "All Scans"}
          </button>

          <div className="flex items-center gap-2">
            {records.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-cyan-300 font-mono-tech text-[11px] transition whitespace-nowrap shrink-0"
                >
                  <FileJson className="w-3.5 h-3.5" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-red-950/60 hover:bg-red-900/70 text-red-300 font-mono-tech text-[11px] transition whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filtered.length === 0 ? (
            <div className="text-center py-12 font-mono-tech text-xs text-slate-500">
              No matching records in archive.
            </div>
          ) : (
            filtered.map((rec) => (
              <div
                key={rec.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  onSelectRecord(rec);
                  onClose();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectRecord(rec);
                    onClose();
                  }
                }}
                className={`cursor-pointer rounded-xl border p-3 transition hover:border-cyan-400/60 bg-[#0c111d] ${
                  rec.isViolation ? "border-red-500/40" : "border-slate-800"
                }`}
              >
                <div className="flex gap-3">
                  {rec.watermarkedSnapshotUrl || rec.rawSnapshotUrl ? (
                    <img
                      src={rec.watermarkedSnapshotUrl || rec.rawSnapshotUrl}
                      alt="Violation thumbnail"
                      referrerPolicy="no-referrer"
                      className="w-24 h-16 rounded-lg object-cover border border-slate-700 shrink-0 bg-black"
                    />
                  ) : (
                    <div className="w-24 h-16 rounded-lg border border-slate-800 shrink-0 bg-slate-900 flex items-center justify-center font-mono-tech text-[10px] text-slate-500">
                      GPS LOG
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-hud text-xs font-bold text-amber-300 truncate">
                        {rec.analysis?.plateNumber.en || "Unread / Pending"}
                      </span>
                      <span
                        className={`font-mono-tech text-[11px] font-bold tabular-nums ${
                          rec.isViolation ? "text-red-300" : "text-cyan-300"
                        }`}
                      >
                        {rec.capturedSpeed} KM/H
                      </span>
                    </div>

                    <p className="mt-1 text-[11px] text-slate-300 truncate">
                      {rec.analysis?.vehicleDescription.en || "Vehicle telemetry captured"}
                    </p>
                    <p className="font-sinhala text-[11px] text-slate-400 truncate">
                      {rec.analysis?.plateNumber.si || ""}
                    </p>

                    <div className="mt-1.5 flex items-center justify-between">
                      <span className="font-mono-tech text-[10px] text-slate-400 tabular-nums">
                        {rec.timestamp}
                      </span>
                      {(rec.watermarkedSnapshotUrl || rec.rawSnapshotUrl) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDownloadPng(rec);
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-mono-tech text-cyan-400 hover:text-cyan-200"
                        >
                          <Download className="w-3 h-3" />
                          PNG
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                {rec.isViolation && (
                  <div className="mt-2 flex items-center gap-1.5 font-mono-tech text-[10px] text-red-400 tabular-nums">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Limit {rec.speedLimit} KM/H Exceeded · {rec.triggerType.replace("_", " ")}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
