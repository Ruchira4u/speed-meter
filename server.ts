import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type, type Schema } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

const speedLimitDetectionSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    detectedLimitKmh: {
      type: Type.INTEGER,
      nullable: true,
      description:
        "Speed limit in km/h from a visible road sign (e.g., 40, 50, 60, 70, 80, 100) or inferred road environment (Expressway=100, Highway=70, Urban=50, School/Residential=40), or null if unclear.",
    },
    source: {
      type: Type.STRING,
      enum: ["ROAD_SIGN", "ENVIRONMENT", "NONE"],
    },
    roadEnvironment: {
      type: Type.STRING,
      enum: ["EXPRESSWAY", "HIGHWAY", "URBAN", "SCHOOL_RESIDENTIAL", "UNKNOWN"],
    },
    signText: {
      type: Type.STRING,
      description: 'Visible sign text (e.g., "50", "SCHOOL ZONE 40") or "None".',
    },
  },
  required: ["detectedLimitKmh", "source", "roadEnvironment", "signText"],
};

const anprResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    plateNumber: {
      type: Type.OBJECT,
      properties: {
        en: {
          type: Type.STRING,
          description:
            'License plate characters if readable (e.g. "WP CAB-1234"), or "Not Clearly Visible".',
        },
        si: {
          type: Type.STRING,
          description:
            'Same license plate characters or "පැහැදිලි නැත" if not clearly readable.',
        },
        confidence: {
          type: Type.STRING,
          enum: ["HIGH", "MEDIUM", "LOW", "NONE"],
        },
      },
      required: ["en", "si", "confidence"],
    },
    vehicleDescription: {
      type: Type.OBJECT,
      properties: {
        en: {
          type: Type.STRING,
          description:
            "Concise English description including vehicle type, color, and estimated make/model.",
        },
        si: {
          type: Type.STRING,
          description:
            "Natural Sinhala translation of vehicle type, color, and estimated make/model.",
        },
        vehicleType: { type: Type.STRING },
        color: { type: Type.STRING },
        makeModelEstimate: { type: Type.STRING },
      },
      required: ["en", "si", "vehicleType", "color", "makeModelEstimate"],
    },
    driverObservation: {
      type: Type.OBJECT,
      properties: {
        en: {
          type: Type.STRING,
          description:
            "English observation of driver/rider: visibility, estimated gender/age, clothing color, seatbelt/helmet compliance, phone/distraction check.",
        },
        si: {
          type: Type.STRING,
          description:
            "Natural Sinhala translation of the driver/rider safety and visual observation.",
        },
        seatbeltOrHelmet: {
          type: Type.STRING,
          enum: ["COMPLIANT", "NON_COMPLIANT", "NOT_VISIBLE"],
        },
        distractionDetected: { type: Type.BOOLEAN },
      },
      required: ["en", "si", "seatbeltOrHelmet", "distractionDetected"],
    },
    tacticalAssessment: {
      type: Type.OBJECT,
      properties: {
        riskLevel: {
          type: Type.STRING,
          enum: ["LOW", "MODERATE", "HIGH"],
        },
        en: {
          type: Type.STRING,
          description: "Brief tactical police summary in English.",
        },
        si: {
          type: Type.STRING,
          description: "Brief tactical police summary in Sinhala.",
        },
      },
      required: ["riskLevel", "en", "si"],
    },
    speedLimitDetection: speedLimitDetectionSchema,
  },
  required: [
    "plateNumber",
    "vehicleDescription",
    "driverObservation",
    "tacticalAssessment",
    "speedLimitDetection",
  ],
};

class MissingApiKeyError extends Error {
  constructor() {
    super("Gemini AI service is not configured. Please verify GEMINI_API_KEY in Settings > Secrets.");
    this.name = "MissingApiKeyError";
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "your_api_key_here" || apiKey === "MY_GEMINI_API_KEY") {
    throw new MissingApiKeyError();
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function formatSafeGeminiError(err: unknown): { status: number; message: string } {
  if (err instanceof MissingApiKeyError) {
    return { status: 503, message: err.message };
  }
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const upper = raw.toUpperCase();

  if (
    upper.includes("API_KEY_INVALID") ||
    upper.includes("API KEY NOT VALID") ||
    upper.includes("PERMISSION_DENIED") ||
    upper.includes("UNAUTHENTICATED")
  ) {
    return {
      status: 401,
      message: "Gemini API key is invalid or unauthorized. Please check GEMINI_API_KEY in Settings > Secrets.",
    };
  }

  if (upper.includes("RESOURCE_EXHAUSTED") || upper.includes("429")) {
    return {
      status: 429,
      message:
        "Gemini Free Tier quota reached. Try again later or select a billing-enabled API key in Settings > Secrets.",
    };
  }

  return {
    status: 502,
    message: "Unable to complete Gemini Vision analysis right now. Please try again.",
  };
}

function isRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const upper = raw.toUpperCase();
  return upper.includes("RESOURCE_EXHAUSTED") || upper.includes("429");
}

function parseDataUrl(imageDataUrl: unknown): { mimeType: string; base64Data: string } | null {
  if (typeof imageDataUrl !== "string") return null;
  const match = imageDataUrl.match(
    /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/
  );
  if (!match) return null;
  return {
    mimeType: match[1] === "image/jpg" ? "image/jpeg" : match[1],
    base64Data: match[2],
  };
}

interface NominatimResponse {
  category?: string;
  type?: string;
  name?: string;
  display_name?: string;
  extratags?: {
    maxspeed?: string;
    highway?: string;
  };
  address?: {
    road?: string;
    highway?: string;
    suburb?: string;
    town?: string;
    city?: string;
    village?: string;
    amenity?: string;
  };
}

function classifyOsmRoadContext(data: NominatimResponse): {
  recommendedLimitKmh: number;
  roadCategory: "EXPRESSWAY" | "MAIN_HIGHWAY" | "URBAN" | "RESIDENTIAL_SCHOOL" | "UNKNOWN";
  roadLabel: string;
} {
  const roadType = (data.type || data.extratags?.highway || "").toLowerCase();
  const roadName =
    data.address?.road ||
    data.name ||
    data.address?.suburb ||
    data.address?.town ||
    data.address?.city ||
    "Detected Road";
  const displayLower = (data.display_name || "").toLowerCase();

  // Check explicit maxspeed tag if present on OSM way
  const rawMaxspeed = data.extratags?.maxspeed;
  if (rawMaxspeed) {
    const numMatch = rawMaxspeed.match(/(\d{2,3})/);
    if (numMatch) {
      const parsed = Number(numMatch[1]);
      if (parsed >= 20 && parsed <= 130) {
        const category =
          parsed >= 90
            ? "EXPRESSWAY"
            : parsed >= 65
            ? "MAIN_HIGHWAY"
            : parsed <= 40
            ? "RESIDENTIAL_SCHOOL"
            : "URBAN";
        return {
          recommendedLimitKmh: parsed,
          roadCategory: category,
          roadLabel: roadName,
        };
      }
    }
  }

  if (
    displayLower.includes("school") ||
    displayLower.includes("hospital") ||
    roadType === "residential" ||
    roadType === "living_street" ||
    roadType === "service" ||
    roadType === "unclassified"
  ) {
    return {
      recommendedLimitKmh: 40,
      roadCategory: "RESIDENTIAL_SCHOOL",
      roadLabel: roadName,
    };
  }

  if (
    roadType === "motorway" ||
    roadType === "motorway_link" ||
    roadType === "trunk" ||
    displayLower.includes("expressway") ||
    displayLower.includes("freeway")
  ) {
    return {
      recommendedLimitKmh: 100,
      roadCategory: "EXPRESSWAY",
      roadLabel: roadName,
    };
  }

  if (roadType === "primary" || roadType === "primary_link" || roadType === "secondary") {
    return {
      recommendedLimitKmh: 70,
      roadCategory: "MAIN_HIGHWAY",
      roadLabel: roadName,
    };
  }

  if (
    roadType === "tertiary" ||
    data.address?.city ||
    data.address?.town ||
    data.address?.suburb
  ) {
    return {
      recommendedLimitKmh: 50,
      roadCategory: "URBAN",
      roadLabel: roadName,
    };
  }

  return {
    recommendedLimitKmh: 60,
    roadCategory: "UNKNOWN",
    roadLabel: roadName,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "12mb" }));

  // 1. Reverse Geocode GPS Coordinates -> Road Type & Speed Limit
  app.post("/api/speed-limit/road", async (req, res) => {
    try {
      const lat = Number(req.body?.lat);
      const lng = Number(req.body?.lng);

      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        res.status(400).json({ error: "Invalid GPS coordinates." });
        return;
      }

      const url = new URL("https://nominatim.openstreetmap.org/reverse");
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("lat", lat.toFixed(6));
      url.searchParams.set("lon", lng.toFixed(6));
      url.searchParams.set("zoom", "17");
      url.searchParams.set("addressdetails", "1");
      url.searchParams.set("extratags", "1");

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);

      try {
        const osmResponse = await fetch(url.toString(), {
          headers: {
            "User-Agent": "AEGIS-ANPR-TacticalRadar/1.0",
            Accept: "application/json",
          },
          signal: controller.signal,
        });

        if (!osmResponse.ok) {
          res.status(502).json({ error: `Road lookup failed (${osmResponse.status})` });
          return;
        }

        const osmData = (await osmResponse.json()) as NominatimResponse;
        const classified = classifyOsmRoadContext(osmData);
        res.json(classified);
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      console.error("Road context lookup error:", err);
      res.status(500).json({ error: "Failed to resolve road speed context." });
    }
  });

  // 2. Lightweight AI Vision Speed Sign & Road Environment Check
  app.post("/api/speed-limit/vision", async (req, res) => {
    try {
      const parsedImage = parseDataUrl(req.body?.imageDataUrl);
      if (!parsedImage) {
        res.status(400).json({ error: "Invalid image payload." });
        return;
      }

      const ai = getGeminiClient();
      const prompt = `
Inspect this live traffic camera frame strictly for speed limit context:
1. If any speed limit road sign is visible (e.g., 30, 40, 50, 60, 70, 80, 100), set source="ROAD_SIGN", detectedLimitKmh to that numeric value, and signText to the sign text.
2. Otherwise, classify the road environment if clearly visible: Expressway/Freeway -> 100, Main Open Highway -> 70, Urban/Town Street -> 50, School/Residential Lane -> 40, with source="ENVIRONMENT".
3. If the frame is too dark, indoors, or ambiguous, return source="NONE" and detectedLimitKmh=null.
`.trim();

      const response = await ai.models.generateContent({
        model: "gemini-3.1-flash-lite",
        contents: {
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: parsedImage.mimeType,
                data: parsedImage.base64Data,
              },
            },
          ],
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: speedLimitDetectionSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });

      const rawText = response.text;
      if (!rawText) {
        res.status(502).json({ error: "Empty response from Gemini Vision." });
        return;
      }

      res.json(JSON.parse(rawText));
    } catch (err) {
      const { status, message } = formatSafeGeminiError(err);
      if (status === 429 || status === 503) {
        console.warn(`Vision speed sign check skipped (${status}): ${message}`);
      } else {
        console.error("Vision speed sign check failed:", message);
      }
      res.status(status).json({ error: message });
    }
  });

  // 3. Full Bilingual ANPR + Driver Safety + Speed Sign Analysis
  app.post("/api/anpr", async (req, res) => {
    try {
      const { imageDataUrl, capturedSpeed, speedLimit } = req.body ?? {};
      const parsedImage = parseDataUrl(imageDataUrl);

      if (!parsedImage) {
        res.status(400).json({ error: "Unsupported or invalid image format. Use JPEG, PNG, or WebP." });
        return;
      }

      const speedNum = Number(capturedSpeed);
      const limitNum = Number(speedLimit);
      const safeSpeed = Number.isFinite(speedNum) ? Math.max(0, Math.min(400, Math.round(speedNum))) : 0;
      const safeLimit = Number.isFinite(limitNum) ? Math.max(10, Math.min(250, Math.round(limitNum))) : 60;

      const ai = getGeminiClient();

      const prompt = `
You are an AI Tactical Police ANPR (Automatic Number Plate Recognition) & Traffic Safety Analyst.
Analyze the captured traffic camera frame below.
Telemetry Context: Detected Speed = ${safeSpeed} km/h | Current Active Limit = ${safeLimit} km/h.

Extract and return structured bilingual intelligence in BOTH English and accurate, natural Sinhala Unicode:
1. License Plate Number (ANPR OCR): Read all visible characters accurately (supports Sri Lankan plates such as "WP CAB-1234", "CP BAA-5678", old/new formats, or international plates). If obscured, blurred, or absent, return "Not Clearly Visible" (en) and "පැහැදිලි නැත" (si) with confidence "NONE".
2. Vehicle Description: Identify vehicle type (Car, Motorcycle, Three-Wheeler/Tuk-Tuk, Bus, Van, Lorry/Truck, SUV), primary color, and probable make/model.
3. Driver Observation & Safety Check: Inspect the windshield/cockpit or rider. Report visible driver details (estimated gender/age group, clothing color), whether a seatbelt (4-wheelers) or helmet (motorcycles) is worn, and any visible distraction (phone use). If tinted glass or distance prevents seeing the driver, state that clearly in both English and Sinhala.
4. Tactical Assessment: Summarize enforcement relevance concisely in English and Sinhala.
5. Speed Limit Sign & Environment Check (speedLimitDetection): Inspect the scene for any visible speed limit road sign (e.g., 40, 50, 60, 70, 80, 100). If a sign is spotted, set source="ROAD_SIGN", detectedLimitKmh to that numeric speed limit, and signText to what is shown. Otherwise infer the road environment if clearly visible (Expressway -> 100, Highway -> 70, Urban/Town -> 50, School/Residential -> 40) with source="ENVIRONMENT", or source="NONE" and null if indeterminate.
`.trim();

      const contentsPayload = {
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: parsedImage.mimeType,
              data: parsedImage.base64Data,
            },
          },
        ],
      };

      let response;
      try {
        response = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: contentsPayload,
          config: {
            responseMimeType: "application/json",
            responseSchema: anprResponseSchema,
          },
        });
      } catch (primaryErr) {
        if (!isRateLimitError(primaryErr)) {
          throw primaryErr;
        }
        // Fallback to gemini-3.1-flash-lite if gemini-4-hydrogen free-tier quota is exhausted
        response = await ai.models.generateContent({
          model: "gemini-3.1-flash-lite",
          contents: contentsPayload,
          config: {
            responseMimeType: "application/json",
            responseSchema: anprResponseSchema,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
      }

      const rawText = response.text;
      if (!rawText) {
        res.status(502).json({ error: "Empty response received from Gemini Vision API." });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatSafeGeminiError(err);
      if (status === 429 || status === 503) {
        console.warn(`ANPR analysis skipped (${status}): ${message}`);
      } else {
        console.error("ANPR analysis failed:", message);
      }
      res.status(status).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`AEGIS-ANPR server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
