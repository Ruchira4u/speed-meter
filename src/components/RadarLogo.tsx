import React from "react";

interface RadarLogoProps {
  className?: string;
}

export const RadarLogo: React.FC<RadarLogoProps> = ({ className = "w-7 h-7" }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={`${className} drop-shadow-[0_0_8px_rgba(0,229,255,0.55)]`}
  >
    <defs>
      <radialGradient id="hudRadarGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#00e5ff" stopOpacity="0.24" />
        <stop offset="70%" stopColor="#00e5ff" stopOpacity="0.06" />
        <stop offset="100%" stopColor="#090d16" stopOpacity="0" />
      </radialGradient>
      <linearGradient
        id="hudSweepWedge"
        x1="32"
        y1="32"
        x2="52"
        y2="14"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#00e5ff" stopOpacity="0.4" />
        <stop offset="100%" stopColor="#00e5ff" stopOpacity="0.05" />
      </linearGradient>
    </defs>

    <circle cx="32" cy="32" r="29" fill="#090d16" />
    <circle cx="32" cy="32" r="27" fill="url(#hudRadarGlow)" />

    <path d="M32 32 L32 6 A26 26 0 0 1 51.5 14.8 Z" fill="url(#hudSweepWedge)" />

    <line x1="32" y1="7" x2="32" y2="57" stroke="#00e5ff" strokeOpacity="0.22" strokeWidth="1" />
    <line x1="7" y1="32" x2="57" y2="32" stroke="#00e5ff" strokeOpacity="0.22" strokeWidth="1" />

    <circle
      cx="32"
      cy="32"
      r="25"
      stroke="#00e5ff"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeDasharray="34 7 18 6 28 7 22 6"
    />
    <circle
      cx="32"
      cy="32"
      r="16.5"
      stroke="#00e5ff"
      strokeOpacity="0.88"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeDasharray="22 8 15 7 26 8"
    />
    <circle
      cx="32"
      cy="32"
      r="8.5"
      stroke="#00e5ff"
      strokeOpacity="0.72"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeDasharray="14 6 12 6"
    />

    <line
      x1="32"
      y1="32"
      x2="51.5"
      y2="14.8"
      stroke="#00e5ff"
      strokeWidth="2.5"
      strokeLinecap="round"
    />

    <circle cx="32" cy="32" r="3" fill="#00e5ff" />
    <circle cx="43.5" cy="18.5" r="2.2" fill="#00e5ff" />
    <circle cx="20" cy="21" r="1.8" fill="#00e5ff" fillOpacity="0.85" />
    <circle cx="42" cy="44" r="1.9" fill="#00e5ff" fillOpacity="0.9" />
  </svg>
);
