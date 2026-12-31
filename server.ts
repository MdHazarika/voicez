import "dotenv/config";
import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_BASE_VOICES = new Set(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"]);
const ALLOWED_TTS_MODELS = new Set(["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"]);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { "User-Agent": "aistudio-build" },
  },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: { "User-Agent": "aistudio-build" },
  },
});

const TTS_CACHE_LIMIT = 100;
const ttsCache = new Map<string, { data: string; mimeType: string; model: string }>();

function getCachedTts(key: string) {
  const hit = ttsCache.get(key);
  if (!hit) return null;
  // Refresh LRU order
  ttsCache.delete(key);
  ttsCache.set(key, hit);
  return hit;
}

function setCachedTts(key: string, val: { data: string; mimeType: string; model: string }) {
  if (ttsCache.has(key)) ttsCache.delete(key);
  ttsCache.set(key, val);
  if (ttsCache.size > TTS_CACHE_LIMIT) {
    const oldest = ttsCache.keys().next().value;
    if (oldest) ttsCache.delete(oldest);
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: number; code?: number; message?: string };
  return (
    e.status === 429 ||
    e.code === 429 ||
    Boolean(e.message && /RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(e.message))
  );
}

function isProviderUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: number; code?: number; message?: string };
  return (
    e.status === 404 ||
    e.code === 404 ||
    Boolean(
      e.message &&
        /unable to find suitable provider|not.?found|not.?supported|model.*unavailable|no provider/i.test(
          e.message
        )
    )
  );
}

function splitLongText(raw: string, maxLen = 2800): string[] {
  const clean = raw.trim();
  if (clean.length <= maxLen) return [clean];
  const sentences = clean.match(/[^.!?।\n]+[.!?।\n]*/g) || [clean];
  const chunks: string[] = [];
  let buf = "";
  for (const s of sentences) {
    if ((buf + s).length <= maxLen) {
      buf += s;
    } else {
      if (buf.trim()) chunks.push(buf.trim());
      if (s.length <= maxLen) {
        buf = s;
      } else {
        for (let i = 0; i < s.length; i += maxLen) {
          chunks.push(s.slice(i, i + maxLen).trim());
        }
        buf = "";
      }
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks.filter(Boolean);
}

function concatWavBuffers(wavs: Buffer[]): Buffer {
  if (wavs.length === 1) return wavs[0];
  const isWav = (b: Buffer) =>
    b.length > 44 &&
    b.subarray(0, 4).toString("ascii") === "RIFF" &&
    b.subarray(8, 12).toString("ascii") === "WAVE";

  if (!wavs.every(isWav)) return wavs[0];

  const header = Buffer.from(wavs[0].subarray(0, 44));
  const pcmParts: Buffer[] = [];
  for (const w of wavs) {
    // Locate "data" chunk defensively
    let offset = 12;
    let found = false;
    while (offset + 8 <= w.length) {
      const chunkId = w.subarray(offset, offset + 4).toString("ascii");
      const chunkSize = w.readUInt32LE(offset + 4);
      if (chunkId === "data") {
        pcmParts.push(w.subarray(offset + 8, Math.min(w.length, offset + 8 + chunkSize)));
        found = true;
        break;
      }
      offset += 8 + chunkSize;
    }
    if (!found && w.length > 44) pcmParts.push(w.subarray(44));
  }
  const pcm = Buffer.concat(pcmParts);
  const out = Buffer.concat([header, pcm]);
  out.writeUInt32LE(out.length - 8, 4);
  out.writeUInt32LE(pcm.length, 40);
  return out;
}

async function callTtsWithFallback({
  text,
  voice,
  preferredModel,
  language,
  style,
}: {
  text: string;
  voice: string;
  preferredModel: string;
  language: string;
  style: string;
}): Promise<{ data: string; mimeType: string; model: string; cached: boolean; usedFallbackModel: boolean }> {
  const safeModel = ALLOWED_TTS_MODELS.has(preferredModel) ? preferredModel : "gemini-3.8-flash-lite-tts";
  const cacheKey = `${safeModel}|${voice}|${language}|${style}|${text}`;
  const cachedHit = getCachedTts(cacheKey);
  if (cachedHit) {
    return { ...cachedHit, cached: true, usedFallbackModel: false };
  }

  const candidateModels =
    safeModel === "gemini-3.8-flash-tts"
      ? ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"]
      : ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"];

  let lastErr: unknown = null;

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const modelName = candidateModels[mIdx];
    const altCacheKey = `${modelName}|${voice}|${language}|${style}|${text}`;
    const altCached = getCachedTts(altCacheKey);
    if (altCached) {
      return { ...altCached, cached: true, usedFallbackModel: mIdx > 0 };
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const interaction = await audioAi.interactions.create({
          model: modelName,
          input: [
            {
              type: "text",
              text,
              annotations: [
                {
                  type: "speech_metadata",
                  style,
                },
              ],
            },
          ],
          response_format: { type: "audio" },
          generation_config: {
            speech_config: [
              {
                language,
                voice,
              },
            ],
          },
          store: false,
        });

        const data = interaction.output_audio?.data;
        const mimeType = interaction.output_audio?.mime_type || "audio/wav";
        if (!data) {
          throw new Error("The voice model returned no audio data.");
        }

        setCachedTts(altCacheKey, { data, mimeType, model: modelName });
        return { data, mimeType, model: modelName, cached: false, usedFallbackModel: mIdx > 0 };
      } catch (err) {
        lastErr = err;
        if (isQuotaError(err)) {
          if (attempt === 0) {
            await sleep(750);
            continue;
          }
          // Exhausted retries on this model -> break to try alternate model
          break;
        }
        if (isProviderUnavailableError(err)) {
          // Try alternate Gemini TTS model immediately
          break;
        }
        throw err;
      }
    }
  }

  throw lastErr || new Error("Cloud voice limit reached.");
}

function extractApiError(err: unknown): { status: number; message: string; fallbackEligible: boolean } {
  if (!err || typeof err !== "object") {
    return { status: 500, message: "An unexpected error occurred while processing the request.", fallbackEligible: false };
  }
  const e = err as { status?: number; code?: number; message?: string };
  const status = typeof e.status === "number" ? e.status : typeof e.code === "number" ? e.code : 500;
  const rawMessage = e.message || "Request failed.";
  if (rawMessage.includes("API_KEY_INVALID") || status === 401) {
    return { status: 401, message: "The configured Gemini API key is invalid. Please check Settings > Secrets.", fallbackEligible: false };
  }
  if (rawMessage.includes("PERMISSION_DENIED") || status === 403) {
    return { status: 403, message: "Permission denied for this model. Please verify your API key in Settings > Secrets.", fallbackEligible: false };
  }
  if (isQuotaError(err)) {
    return {
      status: 429,
      message: "Cloud studio rate limit reached — switching to unlimited free browser voice.",
      fallbackEligible: true,
    };
  }
  if (isProviderUnavailableError(err)) {
    return {
      status: 404,
      message: "Cloud voice model is temporarily unavailable — playing Voicez Free on your device.",
      fallbackEligible: true,
    };
  }
  return { status: status >= 400 && status < 600 ? status : 500, message: rawMessage, fallbackEligible: false };
}

function buildDeliveryStyle({
  baseStyle,
  customStyle,
  stability,
  similarity,
  exaggeration,
  speed,
}: {
  baseStyle?: string;
  customStyle?: string;
  stability?: number;
  similarity?: number;
  exaggeration?: number;
  speed?: number;
}): string {
  const parts: string[] = [];
  if (baseStyle?.trim()) parts.push(baseStyle.trim());
  if (customStyle?.trim()) parts.push(customStyle.trim());

  if (typeof stability === "number") {
    if (stability >= 75) parts.push("steady, consistent, controlled cadence");
    else if (stability <= 30) parts.push("highly expressive, dynamic vocal variation");
  }
  if (typeof exaggeration === "number") {
    if (exaggeration >= 65) parts.push("richly theatrical emphasis and strong emotional color");
    else if (exaggeration >= 30) parts.push("natural expressive inflection");
  }
  if (typeof similarity === "number" && similarity >= 80) {
    parts.push("clean close-mic studio clarity, faithful vocal timbre");
  }
  if (typeof speed === "number") {
    if (speed <= 0.85) parts.push("slow, deliberate pacing");
    else if (speed >= 1.18) parts.push("brisk, energetic pacing");
  }

  return parts.length > 0 ? parts.join(". ") : "Clear, natural studio delivery";
}

function normalizeAudioMime(raw: unknown): string {
  const base = String(raw || "audio/webm").split(";")[0].trim().toLowerCase();
  if (!base) return "audio/webm";
  if (base === "audio/x-m4a" || base === "audio/m4a") return "audio/mp4";
  if (base === "audio/x-wav" || base === "audio/wave") return "audio/wav";
  if (base === "audio/mp3") return "audio/mpeg";
  return base;
}

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  const candidate = fenced ? fenced[1] : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    return fallback;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  // Health endpoint
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Single-speaker Text-to-Speech
  app.post("/api/tts/generate", async (req, res) => {
    try {
      const {
        text,
        voice = "Kore",
        model = "gemini-3.8-flash-tts",
        language = "en-US",
        baseStyle = "",
        customStyle = "",
        stability,
        similarity,
        exaggeration,
        speed,
      } = req.body ?? {};

      if (typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Please enter text to synthesize." });
      }

      const safeVoice = ALLOWED_BASE_VOICES.has(voice) ? voice : "Kore";
      const safeModel = ALLOWED_TTS_MODELS.has(model) ? model : "gemini-3.8-flash-lite-tts";
      const safeLanguage = typeof language === "string" && language.trim() ? language.trim() : "en-US";
      const composedStyle = buildDeliveryStyle({
        baseStyle,
        customStyle,
        stability,
        similarity,
        exaggeration,
        speed,
      });

      // Automatically split long scripts on sentence boundaries (no hard 6k block!)
      const chunks = splitLongText(text.trim(), 2800);
      const buffers: Buffer[] = [];
      let finalMime = "audio/wav";
      let finalModel = safeModel;
      let anyCached = true;
      let usedFallbackModel = false;

      for (let i = 0; i < chunks.length; i++) {
        if (i > 0) await sleep(250);
        const result = await callTtsWithFallback({
          text: chunks[i],
          voice: safeVoice,
          preferredModel: safeModel,
          language: safeLanguage,
          style: composedStyle,
        });
        buffers.push(Buffer.from(result.data, "base64"));
        finalMime = result.mimeType;
        finalModel = result.model;
        if (!result.cached) anyCached = false;
        if (result.usedFallbackModel) usedFallbackModel = true;
      }

      const combined = concatWavBuffers(buffers);
      return res.json({
        audioBase64: combined.toString("base64"),
        mimeType: finalMime,
        model: finalModel,
        voice: safeVoice,
        styleApplied: composedStyle,
        cached: anyCached,
        usedFallbackModel,
      });
    } catch (err) {
      const { status, message, fallbackEligible } = extractApiError(err);
      console.error("TTS generate error:", message);
      return res.status(status).json({ error: message, fallbackEligible });
    }
  });

  // Multi-speaker Studio Dialogue / Podcast TTS
  app.post("/api/tts/dialogue", async (req, res) => {
    try {
      const { turns } = req.body ?? {};
      if (!Array.isArray(turns) || turns.length === 0) {
        return res.status(400).json({ error: "Add at least one dialogue turn to generate audio." });
      }
      if (turns.length > 100) {
        return res.status(400).json({ error: "Please keep dialogue under 100 turns per generation." });
      }

      interface DialogueTurnInput {
        speakerName: string;
        baseVoice: string;
        style?: string;
        text: string;
      }

      const cleanTurns: DialogueTurnInput[] = turns
        .filter((t: unknown) => t && typeof t === "object")
        .map((t: Record<string, unknown>) => ({
          speakerName: String(t.speakerName || "Speaker").replace(/[:\n]/g, "").trim().slice(0, 40) || "Speaker",
          baseVoice: ALLOWED_BASE_VOICES.has(String(t.baseVoice)) ? String(t.baseVoice) : "Kore",
          style: typeof t.style === "string" ? t.style.trim() : "",
          text: typeof t.text === "string" ? t.text.trim() : "",
        }))
        .filter((t) => t.text.length > 0);

      if (cleanTurns.length === 0) {
        return res.status(400).json({ error: "Dialogue lines cannot be empty." });
      }

      // Unique speakers map preserving voice assignment
      const speakerMap = new Map<string, string>();
      for (const turn of cleanTurns) {
        if (!speakerMap.has(turn.speakerName)) {
          speakerMap.set(turn.speakerName, turn.baseVoice);
        }
      }

      const inputBlocks = cleanTurns.map((turn) => ({
        type: "text" as const,
        text: `${turn.speakerName}: ${turn.text}`,
        annotations: [
          {
            type: "speech_metadata" as const,
            speaker: turn.speakerName,
            style: turn.style || "Natural, expressive studio conversation",
          },
        ],
      }));

      const interaction = await audioAi.interactions.create({
        model: "gemini-3.8-flash-tts",
        input: inputBlocks,
        response_format: { type: "audio" },
        generation_config: {
          speech_config: {
            speakers: Array.from(speakerMap.entries()).map(([speaker, voice]) => ({
              speaker,
              voice,
            })),
          },
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        return res.status(502).json({ error: "No dialogue audio was returned. Please try again." });
      }

      return res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || "audio/wav",
        speakerCount: speakerMap.size,
        turnCount: cleanTurns.length,
      });
    } catch (err) {
      const { status, message, fallbackEligible } = extractApiError(err);
      console.error("Dialogue TTS error:", message);
      return res.status(status).json({ error: message, fallbackEligible });
    }
  });

  // Voice Design: craft 3 custom voice personas & synthesize real audio previews
  app.post("/api/voices/design", async (req, res) => {
    try {
      const {
        prompt,
        previewText,
        attributes = {},
        preferredBaseVoice = "auto",
        language = "en-US",
        languageLabel = "English",
      } = req.body ?? {};
      const safeLanguage = typeof language === "string" && language.trim() ? language.trim() : "en-US";
      const safeLanguageLabel = typeof languageLabel === "string" && languageLabel.trim() ? languageLabel.trim() : "English";

      if (typeof prompt !== "string" || prompt.trim().length < 5) {
        return res.status(400).json({ error: "Describe the voice you want to create (at least a few words)." });
      }

      const sampleText =
        typeof previewText === "string" && previewText.trim().length >= 10
          ? previewText.trim().slice(0, 600)
          : "Every great story begins with a voice that makes you stop and listen. Close your eyes for a second and imagine where we could go from here.";

      const attrSummary = [
        attributes.gender && `Gender: ${attributes.gender}`,
        attributes.age && `Age: ${attributes.age}`,
        attributes.accent && `Accent: ${attributes.accent}`,
        attributes.tone && `Tone: ${attributes.tone}`,
      ]
        .filter(Boolean)
        .join(", ");

      const baseVoiceConstraint =
        preferredBaseVoice !== "auto" && ALLOWED_BASE_VOICES.has(preferredBaseVoice)
          ? `Use baseVoice "${preferredBaseVoice}" for all 3 variations, but give each a clearly distinct pitch, pacing, and acoustic delivery stylePrompt.`
          : `Choose the best matching baseVoice for each candidate strictly from: "Kore", "Puck", "Charon", "Fenrir", "Zephyr". Vary the baseVoice or delivery texture across the 3 options so the user gets meaningful creative choice.`;

      const designInteraction = await ai.interactions.create({
        model: "gemini-helium",
        input: `Design 3 distinct custom voice persona candidates matching this Voice Design brief:
Brief: "${prompt.trim()}"
Target language: ${safeLanguageLabel} (${safeLanguage})
${attrSummary ? `Selected attributes: ${attrSummary}` : ""}

${baseVoiceConstraint}

For each candidate provide:
- label: short memorable variation label (2-3 words, e.g. "Warm Velvet", "Crisp Studio", "Intimate Calm")
- baseVoice: one of "Kore", "Puck", "Charon", "Fenrir", "Zephyr"
- stylePrompt: detailed acoustic & acting direction for TTS (25-45 words describing timbre, resonance, accent, age feel, pacing, micro-intonation, and studio mic warmth)
- summary: concise 1-sentence human description of how this take sounds
- gender: "Female" | "Male" | "Neutral"
- age: "Young" | "Middle Aged" | "Old"
- accent: single short accent label (e.g. "American", "British", "Australian", "Indian", "Irish", "Neutral")
- category: one of "Narration", "Conversational", "Characters", "News", "Social Media", "Audiobook"
- suggestedName: a realistic, distinctive single first name for this voice (e.g. "Elena", "Marcus", "Sora", "Devon", "Claire", "Mateo")`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "array",
            items: {
              type: "object",
              properties: {
                label: { type: "string" },
                baseVoice: { type: "string" },
                stylePrompt: { type: "string" },
                summary: { type: "string" },
                gender: { type: "string" },
                age: { type: "string" },
                accent: { type: "string" },
                category: { type: "string" },
                suggestedName: { type: "string" },
              },
              required: [
                "label",
                "baseVoice",
                "stylePrompt",
                "summary",
                "gender",
                "age",
                "accent",
                "category",
                "suggestedName",
              ],
            },
          },
        },
      });

      interface DesignedCandidate {
        label: string;
        baseVoice: string;
        stylePrompt: string;
        summary: string;
        gender: string;
        age: string;
        accent: string;
        category: string;
        suggestedName: string;
      }

      const fallbackCandidates: DesignedCandidate[] = [
        {
          label: "Balanced Studio",
          baseVoice: preferredBaseVoice !== "auto" && ALLOWED_BASE_VOICES.has(preferredBaseVoice) ? preferredBaseVoice : "Kore",
          stylePrompt: `${prompt.trim()}. Warm close-mic clarity, natural cadence, balanced resonance.`,
          summary: "Balanced interpretation with clean studio warmth.",
          gender: attributes.gender || "Neutral",
          age: attributes.age || "Middle Aged",
          accent: attributes.accent || "Neutral",
          category: "Narration",
          suggestedName: "Clara",
        },
        {
          label: "Intimate Close",
          baseVoice: preferredBaseVoice !== "auto" && ALLOWED_BASE_VOICES.has(preferredBaseVoice) ? preferredBaseVoice : "Zephyr",
          stylePrompt: `${prompt.trim()}. Soft intimate proximity, relaxed tempo, gentle breathiness.`,
          summary: "Softer, closer perspective suited for storytelling.",
          gender: attributes.gender || "Neutral",
          age: attributes.age || "Middle Aged",
          accent: attributes.accent || "Neutral",
          category: "Audiobook",
          suggestedName: "Noel",
        },
        {
          label: "Bright Presence",
          baseVoice: preferredBaseVoice !== "auto" && ALLOWED_BASE_VOICES.has(preferredBaseVoice) ? preferredBaseVoice : "Puck",
          stylePrompt: `${prompt.trim()}. Crisp articulation, lively engaging energy, forward presence.`,
          summary: "Brighter, energetic delivery with sharp diction.",
          gender: attributes.gender || "Neutral",
          age: attributes.age || "Young",
          accent: attributes.accent || "Neutral",
          category: "Conversational",
          suggestedName: "Julian",
        },
      ];

      const rawCandidates = safeJsonParse<DesignedCandidate[]>(designInteraction.output_text, fallbackCandidates).slice(0, 3);
      const candidates = rawCandidates.length > 0 ? rawCandidates : fallbackCandidates;

      // Synthesize sequentially with lite fallback so we don't blast 3 parallel requests and trigger 429
      const results = [];
      let usedLocalPreview = false;

      for (let idx = 0; idx < candidates.length; idx++) {
        const cand = candidates[idx];
        const safeVoice = ALLOWED_BASE_VOICES.has(cand.baseVoice) ? cand.baseVoice : "Kore";
        let audioBase64 = "";
        let mimeType = "audio/wav";

        try {
          if (idx > 0) await sleep(350);
          const tts = await callTtsWithFallback({
            text: sampleText,
            voice: safeVoice,
            preferredModel: "gemini-3.8-flash-lite-tts",
            language: safeLanguage,
            style: cand.stylePrompt,
          });
          audioBase64 = tts.data;
          mimeType = tts.mimeType;
        } catch (ttsErr) {
          if (isQuotaError(ttsErr)) {
            usedLocalPreview = true;
          } else {
            throw ttsErr;
          }
        }

        results.push({
          id: `design_${Date.now()}_${idx}`,
          label: cand.label,
          baseVoice: safeVoice,
          stylePrompt: cand.stylePrompt,
          summary: cand.summary,
          gender: cand.gender,
          age: cand.age,
          accent: cand.accent,
          language: safeLanguage,
          languageLabel: safeLanguageLabel,
          category: cand.category,
          suggestedName: cand.suggestedName,
          audioBase64,
          mimeType,
        });
      }

      return res.json({ previews: results, previewText: sampleText, usedLocalPreview });
    } catch (err) {
      const { status, message, fallbackEligible } = extractApiError(err);
      console.error("Voice design error:", message);
      return res.status(status).json({ error: message, fallbackEligible });
    }
  });

  // Analyze uploaded/recorded voice sample to craft a matching custom voice persona
  app.post("/api/voices/analyze", async (req, res) => {
    try {
      const {
        audioBase64,
        mimeType = "audio/webm",
        previewText,
        language = "en-US",
        languageLabel = "English",
      } = req.body ?? {};
      const safeLanguage = typeof language === "string" && language.trim() ? language.trim() : "en-US";
      const safeLanguageLabel = typeof languageLabel === "string" && languageLabel.trim() ? languageLabel.trim() : "English";
      if (typeof audioBase64 !== "string" || !audioBase64.trim()) {
        return res.status(400).json({ error: "Please upload or record a voice sample first." });
      }

      const sampleText =
        typeof previewText === "string" && previewText.trim().length >= 10
          ? previewText.trim().slice(0, 500)
          : "Hello, this is a preview of my newly matched studio voice. Listen closely to the cadence, tone, and warmth as I read this line aloud.";

      const cleanMime = normalizeAudioMime(mimeType);
      const analysisInteraction = await ai.interactions.create({
        model: "gemini-helium",
        generation_config: { thinking_level: "minimal" },
        input: [
          {
            type: "audio",
            mime_type: cleanMime,
            data: audioBase64,
          },
          {
            type: "text",
            text: `Listen carefully to the speaker's voice in this audio clip and describe its acoustic profile so we can recreate a matching voice persona in our TTS engine.
Return JSON with:
- baseVoice: closest match strictly from ["Kore", "Puck", "Charon", "Fenrir", "Zephyr"]
- stylePrompt: detailed 30-50 word TTS delivery prompt matching the speaker's pitch register, timbre, warmth, breathiness, accent, rhythm, articulation, and energy
- summary: concise 1-sentence human summary of the vocal character
- gender: "Female" | "Male" | "Neutral"
- age: "Young" | "Middle Aged" | "Old"
- accent: short label (e.g. "American", "British", "Indian", "Australian", "Neutral")
- category: one of "Narration", "Conversational", "Characters", "News", "Social Media", "Audiobook"
- suggestedName: realistic first name suggestion for saving this voice`,
          },
        ],
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              baseVoice: { type: "string" },
              stylePrompt: { type: "string" },
              summary: { type: "string" },
              gender: { type: "string" },
              age: { type: "string" },
              accent: { type: "string" },
              category: { type: "string" },
              suggestedName: { type: "string" },
            },
            required: ["baseVoice", "stylePrompt", "summary", "gender", "age", "accent", "category", "suggestedName"],
          },
        },
      });

      const parsed = safeJsonParse<{
        baseVoice: string;
        stylePrompt: string;
        summary: string;
        gender: string;
        age: string;
        accent: string;
        category: string;
        suggestedName: string;
      }>(analysisInteraction.output_text, {
        baseVoice: "Kore",
        stylePrompt: "Warm, articulate natural voice with balanced pacing and clean close-mic presence.",
        summary: "Natural studio voice matched from your audio reference.",
        gender: "Neutral",
        age: "Middle Aged",
        accent: "Neutral",
        category: "Conversational",
        suggestedName: "Custom Voice",
      });

      const safeVoice = ALLOWED_BASE_VOICES.has(parsed.baseVoice) ? parsed.baseVoice : "Kore";

      let previewAudioBase64 = "";
      let previewMimeType = "audio/wav";
      try {
        const tts = await callTtsWithFallback({
          text: sampleText,
          voice: safeVoice,
          preferredModel: "gemini-3.8-flash-lite-tts",
          language: safeLanguage,
          style: parsed.stylePrompt,
        });
        previewAudioBase64 = tts.data;
        previewMimeType = tts.mimeType;
      } catch (ttsErr) {
        if (!isQuotaError(ttsErr)) throw ttsErr;
      }

      return res.json({
        preview: {
          id: `analyzed_${Date.now()}`,
          label: "Matched Persona",
          baseVoice: safeVoice,
          stylePrompt: parsed.stylePrompt,
          summary: parsed.summary,
          gender: parsed.gender,
          age: parsed.age,
          accent: parsed.accent,
          language: safeLanguage,
          languageLabel: safeLanguageLabel,
          category: parsed.category,
          suggestedName: parsed.suggestedName,
          audioBase64: previewAudioBase64,
          mimeType: previewMimeType,
        },
        previewText: sampleText,
      });
    } catch (err) {
      const { status, message, fallbackEligible } = extractApiError(err);
      console.error("Voice analyze error:", message);
      return res.status(status).json({ error: message, fallbackEligible });
    }
  });

  // Speech-to-Text transcription
  app.post("/api/stt/transcribe", async (req, res) => {
    try {
      const { audioBase64, mimeType = "audio/wav" } = req.body ?? {};
      if (typeof audioBase64 !== "string" || !audioBase64.trim()) {
        return res.status(400).json({ error: "Please upload or record an audio clip to transcribe." });
      }

      const cleanSttMime = normalizeAudioMime(mimeType);
      const interaction = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            data: audioBase64,
            mime_type: cleanSttMime,
          },
          {
            type: "text",
            text: "Transcribe this audio accurately with proper punctuation and paragraph breaks.",
          },
        ],
        store: false,
      });

      return res.json({
        transcript: (interaction.output_text || "").trim(),
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      console.error("STT error:", message);
      return res.status(status).json({ error: message });
    }
  });

  // Helper: Generate sample preview scripts or multi-speaker podcast scripts
  app.post("/api/scripts/generate", async (req, res) => {
    try {
      const { mode = "tts", topic = "", voiceDescription = "" } = req.body ?? {};

      if (mode === "dialogue") {
        const interaction = await ai.interactions.create({
          model: "gemini-helium",
          input: `Write a lively, natural 4-line podcast dialogue between two hosts discussing: "${topic.trim() || "why great voice design transforms storytelling"}".
Include subtle natural tags like <breath>, <laugh>, |yeah|, or |mhm| where realistic (at most 1-2 per line).
Return JSON array of objects with: speakerIndex (0 or 1), text (1-2 sentences), direction (2-4 word acting note).`,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  speakerIndex: { type: "integer" },
                  text: { type: "string" },
                  direction: { type: "string" },
                },
                required: ["speakerIndex", "text", "direction"],
              },
            },
          },
        });
        const lines = safeJsonParse<Array<{ speakerIndex: number; text: string; direction: string }>>(
          interaction.output_text,
          []
        );
        return res.json({ lines });
      }

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input:
          mode === "voice_preview"
            ? `Write one vivid, natural 2-sentence voiceover preview script (25-40 words) tailored to showcase this voice persona: "${voiceDescription.trim() || "warm expressive storyteller"}". Return plain text only, no quotes.`
            : `Write a crisp, expressive 3-sentence voiceover script (45-65 words) about: "${topic.trim() || "the craft of sound design"}". Return plain text only, no quotes.`,
        store: false,
      });

      return res.json({ text: (interaction.output_text || "").trim() });
    } catch (err) {
      const { status, message } = extractApiError(err);
      console.error("Script generate error:", message);
      return res.status(status).json({ error: message });
    }
  });

  // Explicit JSON 404 for unknown API routes (prevents HTML 404 responses)
  app.all("/api/*", (_req, res) => {
    res.status(404).json({ error: "API route not found.", fallbackEligible: true });
  });

  // Dev: mount Vite middlewares; Prod: serve built dist/
  if (process.env.NODE_ENV === "production") {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Voicez studio server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
