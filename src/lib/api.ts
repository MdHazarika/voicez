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

async function postJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const isQuota = res.status === 429 || Boolean(data?.fallbackEligible);
    throw new ApiError(
      data?.error || `Request failed (${res.status}).`,
      res.status,
      isQuota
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
