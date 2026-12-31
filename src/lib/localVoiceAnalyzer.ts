import { BaseVoiceId, VoicePreviewCandidate } from "../types/studio";

export function normalizeAudioMimeType(raw?: string): string {
  const base = String(raw || "audio/webm").split(";")[0].trim().toLowerCase();
  if (!base) return "audio/webm";
  if (base === "audio/x-m4a" || base === "audio/m4a") return "audio/mp4";
  if (base === "audio/x-wav" || base === "audio/wave") return "audio/wav";
  if (base === "audio/mp3") return "audio/mpeg";
  return base;
}

/**
 * Estimates fundamental vocal pitch (Hz) using normalized autocorrelation
 * across voiced frames of decoded PCM samples.
 */
function estimatePitchHz(samples: Float32Array, sampleRate: number): number {
  const frameSize = Math.min(2048, samples.length);
  if (frameSize < 512) return 165;

  const minLag = Math.floor(sampleRate / 340); // ~340 Hz max voice F0
  const maxLag = Math.floor(sampleRate / 70);  // ~70 Hz min voice F0
  const hop = Math.max(frameSize, Math.floor(samples.length / 10));
  const estimates: number[] = [];

  for (let start = 0; start + frameSize <= samples.length; start += hop) {
    let energy = 0;
    for (let i = 0; i < frameSize; i++) {
      const s = samples[start + i];
      energy += s * s;
    }
    const rms = Math.sqrt(energy / frameSize);
    if (rms < 0.015) continue; // skip silence frames

    let bestLag = -1;
    let bestCorr = 0;
    for (let lag = minLag; lag <= Math.min(maxLag, frameSize - 2); lag++) {
      let corr = 0;
      let normA = 0;
      let normB = 0;
      for (let i = 0; i < frameSize - lag; i += 2) {
        const a = samples[start + i];
        const b = samples[start + i + lag];
        corr += a * b;
        normA += a * a;
        normB += b * b;
      }
      const denom = Math.sqrt(normA * normB);
      const r = denom > 0 ? corr / denom : 0;
      if (r > bestCorr) {
        bestCorr = r;
        bestLag = lag;
      }
    }

    if (bestLag > 0 && bestCorr > 0.35) {
      estimates.push(sampleRate / bestLag);
    }
  }

  if (estimates.length === 0) return 165;
  estimates.sort((a, b) => a - b);
  return estimates[Math.floor(estimates.length / 2)];
}

/**
 * Analyzes a recorded or uploaded audio sample directly in the browser via
 * Web Audio API to estimate pitch register, energy, and vocal brightness.
 */
export async function analyzeVoiceSampleLocally(
  blob: Blob,
  opts: {
    language: string;
    languageLabel: string;
    accentHint?: string;
  }
): Promise<VoicePreviewCandidate> {
  let pitchHz = 165;
  let rms = 0.08;
  let brightness = 0.08;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const buf = await blob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(buf.slice(0));
      const ch = decoded.getChannelData(0);

      pitchHz = estimatePitchHz(ch, decoded.sampleRate);

      let sumSq = 0;
      let zcr = 0;
      for (let i = 0; i < ch.length; i++) {
        sumSq += ch[i] * ch[i];
        if (i > 0 && ((ch[i] >= 0 && ch[i - 1] < 0) || (ch[i] < 0 && ch[i - 1] >= 0))) {
          zcr++;
        }
      }
      rms = Math.sqrt(sumSq / Math.max(1, ch.length));
      brightness = zcr / Math.max(1, ch.length);
    } finally {
      await ctx.close().catch(() => undefined);
    }
  } catch {
    // Keep neutral acoustic defaults if browser cannot decode the clip
  }

  let gender: "Female" | "Male" | "Neutral" = "Neutral";
  let baseVoice: BaseVoiceId = "Kore";
  let registerDesc = "balanced mid-range register";

  if (pitchHz < 140) {
    gender = "Male";
    baseVoice = brightness > 0.09 ? "Fenrir" : "Charon";
    registerDesc = "deep, resonant baritone register";
  } else if (pitchHz < 178) {
    gender = "Male";
    baseVoice = brightness > 0.1 ? "Puck" : "Fenrir";
    registerDesc = "warm mid-low speaking register";
  } else if (pitchHz < 205) {
    gender = "Female";
    baseVoice = brightness > 0.11 ? "Zephyr" : "Kore";
    registerDesc = "smooth warm alto register";
  } else {
    gender = "Female";
    baseVoice = brightness > 0.12 ? "Zephyr" : "Kore";
    registerDesc = "bright, clear upper register";
  }

  const toneDesc =
    rms > 0.14
      ? "confident forward projection and lively pacing"
      : rms < 0.05
        ? "soft, intimate close-mic presence and calm cadence"
        : "natural, relaxed conversational warmth";

  const textureDesc =
    brightness > 0.12 ? "crisp articulation" : "smooth rounded timbre";

  const accent =
    opts.accentHint ||
    (opts.languageLabel && opts.languageLabel !== "English" ? opts.languageLabel : "Neutral");

  const roundedPitch = Math.round(pitchHz);
  const stylePrompt = `Natural ${gender.toLowerCase()} voice in a ${registerDesc} (~${roundedPitch} Hz) with ${textureDesc}, ${toneDesc}, and clear studio diction.`;

  return {
    id: `local_analyzed_${Date.now()}`,
    label: "On-Device Match",
    baseVoice,
    stylePrompt,
    summary: `Matched from your recording (~${roundedPitch} Hz ${registerDesc}) with ${textureDesc} and ${toneDesc}.`,
    gender,
    age: "Middle Aged",
    accent,
    language: opts.language || "en-US",
    languageLabel: opts.languageLabel || "English",
    category: "Conversational",
    suggestedName: "My Voice",
    audioBase64: "",
    mimeType: "audio/wav",
  };
}
