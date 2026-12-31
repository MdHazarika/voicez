import { BaseVoiceId, TtsModelId, VoicePreviewCandidate } from "../types/studio";

export class ApiError extends Error {
  status: number;
  fallbackEligible: boolean;

  constructor(message: string, status: number, fallbackEligible = false) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fallbackEligible = fallbackEligible;
  }
}

let backendUnavailable = false;
let backendProbePromise: Promise<boolean> | null = null;

export function isBackendUnavailable(): boolean {
  return backendUnavailable;
}

export function markBackendUnavailable(): void {
  backendUnavailable = true;
}

/**
 * Quietly probes GET /api/health once on boot to detect static hosts (e.g. Netlify)
 * where no Express backend exists, avoiding repeated 404 network calls.
 */
export function probeBackendHealth(): Promise<boolean> {
  if (backendUnavailable) return Promise.resolve(false);
  if (backendProbePromise) return backendProbePromise;
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return Promise.resolve(false);
  }

  backendProbePromise = (async () => {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 12000);
      const res = await fetch("/api/health", {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      }).finally(() => window.clearTimeout(timeout));

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        backendUnavailable = true;
        return false;
      }
      if (!res.ok) {
        return false;
      }
      const data = await res.json().catch(() => null);
      if (!data || data.ok !== true) {
        backendUnavailable = true;
        return false;
      }
      return true;
    } catch {
      // Do NOT permanently lock out the backend on a cold-start timeout or transient blip
      backendProbePromise = null;
      return false;
    }
  })();

  return backendProbePromise;
}

function isFallbackStatus(status: number): boolean {
  return (
    status === 0 ||
    status === 404 ||
    status === 405 ||
    status === 429 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

async function postJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  if (backendUnavailable) {
    throw new ApiError("Cloud backend unavailable on this host.", 404, true);
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new ApiError("You are currently offline.", 0, true);
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Unable to reach audio server.", 0, true);
  }

  const contentType = res.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const data = isJson ? await res.json().catch(() => ({})) : {};

  // Static hosts like Netlify return HTML 404 or SPA fallback HTML (200) for /api/*
  if (!isJson && (res.ok || res.status === 404 || res.status === 405)) {
    backendUnavailable = true;
    throw new ApiError("Cloud backend unavailable on this host.", 404, true);
  }

  if (!res.ok) {
    const hasExplicitFlag = typeof data?.fallbackEligible === "boolean";
    const eligible = !isJson
      ? true
      : hasExplicitFlag
        ? Boolean(data.fallbackEligible)
        : isFallbackStatus(res.status);
    throw new ApiError(
      data?.error || `Request failed (${res.status}).`,
      res.status,
      eligible
    );
  }

  return data as T;
}

export interface GenerateTtsParams {
  text: string;
  voice: BaseVoiceId;
  model: TtsModelId;
  language: string;
  baseStyle: string;
  customStyle: string;
  stability: number;
  similarity: number;
  exaggeration: number;
  speed: number;
}

export function generateTtsAudio(params: GenerateTtsParams) {
  return postJson<{
    audioBase64: string;
    mimeType: string;
    model: string;
    voice: BaseVoiceId;
    styleApplied: string;
    cached?: boolean;
    usedFallbackModel?: boolean;
  }>("/api/tts/generate", params as unknown as Record<string, unknown>);
}

export interface DialogueTurnPayload {
  speakerName: string;
  baseVoice: BaseVoiceId;
  style: string;
  text: string;
}

export function generateDialogueAudio(turns: DialogueTurnPayload[]) {
  return postJson<{
    audioBase64: string;
    mimeType: string;
    speakerCount: number;
    turnCount: number;
  }>("/api/tts/dialogue", { turns });
}

export function designVoicePersonas(params: {
  prompt: string;
  previewText: string;
  attributes: { gender?: string; age?: string; accent?: string; tone?: string };
  preferredBaseVoice: BaseVoiceId | "auto";
  language?: string;
  languageLabel?: string;
}) {
  return postJson<{
    previews: VoicePreviewCandidate[];
    previewText: string;
    usedLocalPreview?: boolean;
  }>("/api/voices/design", params);
}

export function analyzeVoiceSample(params: {
  audioBase64: string;
  mimeType: string;
  previewText: string;
  language?: string;
  languageLabel?: string;
}) {
  return postJson<{
    preview: VoicePreviewCandidate;
    previewText: string;
  }>("/api/voices/analyze", params);
}

export function transcribeAudio(params: { audioBase64: string; mimeType: string }) {
  return postJson<{ transcript: string }>("/api/stt/transcribe", params);
}

export function generateScript(params: {
  mode: "tts" | "voice_preview" | "dialogue";
  topic?: string;
  voiceDescription?: string;
}) {
  return postJson<{
    text?: string;
    lines?: Array<{ speakerIndex: number; text: string; direction: string }>;
  }>("/api/scripts/generate", params);
}
