export interface WatermarkOptions {
  imageDataUrl: string;
  speed: number;
  limit: number;
  timestamp: string;
  plateNumber: string;
  modeLabel: string;
}

export function createWatermarkedEvidence(opts: WatermarkOptions): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const w = img.width || 1280;
      const h = img.height || 720;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(opts.imageDataUrl);
        return;
      }

      ctx.drawImage(img, 0, 0, w, h);

      const isViolation = opts.speed > opts.limit;
      const accent = isViolation ? "#ef4444" : "#22d3ee";
      const barHeight = Math.max(64, Math.round(h * 0.12));
      const pad = Math.max(16, Math.round(w * 0.02));

      ctx.fillStyle = "rgba(7, 10, 18, 0.82)";
      ctx.fillRect(0, 0, w, Math.round(barHeight * 0.55));
      ctx.fillStyle = accent;
      ctx.fillRect(0, Math.round(barHeight * 0.55) - 2, w, 2);

      const topFont = Math.max(12, Math.round(w * 0.014));
      ctx.font = `700 ${topFont}px "JetBrains Mono", monospace`;
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(`AEGIS-ANPR · ${opts.modeLabel}`, pad, Math.round(barHeight * 0.36));

      const statusText = isViolation ? "OVERSPEED VIOLATION" : "SURVEILLANCE CAPTURE";
      ctx.fillStyle = accent;
      const statusW = ctx.measureText(statusText).width;
      ctx.fillText(statusText, w - pad - statusW, Math.round(barHeight * 0.36));

      const yTop = h - barHeight;
      ctx.fillStyle = "rgba(7, 10, 18, 0.88)";
      ctx.fillRect(0, yTop, w, barHeight);
      ctx.fillStyle = accent;
      ctx.fillRect(0, yTop, w, 3);

      const mainFont = Math.max(15, Math.round(w * 0.02));
      const subFont = Math.max(11, Math.round(w * 0.013));

      ctx.font = `800 ${mainFont}px "JetBrains Mono", monospace`;
      ctx.fillStyle = accent;
      ctx.fillText(
        `SPD: ${Math.round(opts.speed)} KM/H  |  LMT: ${opts.limit} KM/H`,
        pad,
        yTop + Math.round(barHeight * 0.44)
      );

      ctx.font = `600 ${subFont}px "JetBrains Mono", monospace`;
      ctx.fillStyle = "#cbd5e1";
      ctx.fillText(`TIME: ${opts.timestamp}`, pad, yTop + Math.round(barHeight * 0.78));

      const plateLabel = `PLATE: ${opts.plateNumber}`;
      ctx.font = `800 ${mainFont}px "JetBrains Mono", monospace`;
      ctx.fillStyle = "#fbbf24";
      const plateW = ctx.measureText(plateLabel).width;
      ctx.fillText(plateLabel, w - pad - plateW, yTop + Math.round(barHeight * 0.58));

      resolve(canvas.toDataURL("image/jpeg", 0.9));
    };

    img.onerror = () => resolve(opts.imageDataUrl);
    img.src = opts.imageDataUrl;
  });
}
