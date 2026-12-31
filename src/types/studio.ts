export type BaseVoiceId = "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";

export type TtsModelId = "gemini-3.8-flash-tts" | "gemini-3.8-flash-lite-tts" | "local-free";

export type StudioView = "tts" | "voice-design" | "voices" | "studio" | "stt";

export type VoiceCategory =
  | "Narration"
  | "Conversational"
  | "Audiobook"
  | "News"
  | "Characters"
  | "Social Media";

export type VoiceSource = "default" | "explore" | "custom";

export interface VoiceProfile {
  id: string;
  name: string;
  baseVoice: BaseVoiceId;
  stylePrompt: string;
  description: string;
  gender: "Female" | "Male" | "Neutral";
  age: "Young" | "Middle Aged" | "Old";
  accent: string;
  category: VoiceCategory;
  source: VoiceSource;
  language?: string;
  languageLabel?: string;
  orbGradient: string;
  orbImage?: string;
  sampleText?: string;
  createdAt: number;
}

export interface VoicePreviewCandidate {
  id: string;
  label: string;
  baseVoice: BaseVoiceId;
  stylePrompt: string;
  summary: string;
  gender: string;
  age: string;
  accent: string;
  language?: string;
  languageLabel?: string;
  category: string;
  suggestedName: string;
  audioBase64: string;
  mimeType: string;
}

export interface TtsSettings {
  model: TtsModelId;
  language: string;
  customStyle: string;
  stability: number; // 0..100
  similarity: number; // 0..100
  exaggeration: number; // 0..100
  speed: number; // 0.7..1.4
}

export interface HistoryItem {
  id: string;
  text: string;
  voiceId: string;
  voiceName: string;
  voiceOrb: string;
  model: string;
  language: string;
  charCount: number;
  createdAt: number;
  mimeType: string;
  durationSec?: number;
  type: "tts" | "dialogue";
}

export interface ActiveTrack {
  id: string;
  title: string;
  subtitle: string;
  orbGradient: string;
  url: string;
  mimeType: string;
  blob: Blob;
  playbackRate?: number;
}

export interface DialogueTurn {
  id: string;
  voiceId: string;
  text: string;
  direction: string;
}
