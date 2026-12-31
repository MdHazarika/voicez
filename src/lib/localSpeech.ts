export interface LocalSpeakOptions {
  text: string;
  language?: string;
  gender?: "Female" | "Male" | "Neutral" | string;
  voiceName?: string;
  speed?: number;
  exaggeration?: number;
  onStart?: () => void;
  onProgress?: (ratio: number) => void;
  onEnd?: () => void;
  onError?: (msg: string) => void;
}

export interface LocalSpeakController {
  pause: () => void;
  resume: () => void;
  stop: () => void;
  isPaused: () => boolean;
}

export interface LocalTrackState {
  id: string;
  title: string;
  subtitle: string;
  orbGradient: string;
  isPlaying: boolean;
  isPaused: boolean;
  progress: number;
  speed: number;
}

export function isLocalSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

export function stripAudioTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/\|[^|]+\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitIntoChunks(text: string, maxLen = 190): string[] {
  const clean = stripAudioTags(text);
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const sentences = clean.match(/[^.!?।]+[.!?।]*/g) || [clean];
  const chunks: string[] = [];
  let current = "";

  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if ((current + " " + trimmed).trim().length <= maxLen) {
      current = (current + " " + trimmed).trim();
    } else {
      if (current) chunks.push(current);
      if (trimmed.length <= maxLen) {
        current = trimmed;
      } else {
        const words = trimmed.split(/\s+/);
        let sub = "";
        for (const w of words) {
          if ((sub + " " + w).trim().length <= maxLen) {
            sub = (sub + " " + w).trim();
          } else {
            if (sub) chunks.push(sub);
            sub = w;
          }
        }
        current = sub;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function loadBrowserVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!isLocalSpeechSupported()) return Promise.resolve([]);
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener("voiceschanged", finish, { once: true });
    setTimeout(finish, 450);
  });
}

const FEMALE_HINTS = /female|samantha|victoria|karen|moira|tessa|fiona|veena|lekha|aditi|zira|aria|jenny|sonia|libby|neerja|heera|kalpana|priya|ananya|kavya|maya|swara|tanya|aisha|noor|sara|emma|clara|rachel|bella|elli|grace|nicole/i;
const MALE_HINTS = /male|daniel|alex|fred|oliver|george|thomas|rishi|prabhat|madhur|david|mark|guy|ryan|william|eric|christopher|arjun|aarav|rohan|amit|rahul|adam|antoni|arnold|josh|sam|liam/i;

function pickBestVoice(
  voices: SpeechSynthesisVoice[],
  language = "en-US",
  gender?: string
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  const target = language.toLowerCase();
  const baseLang = target.split("-")[0];

  const exactMatches = voices.filter((v) => v.lang.toLowerCase() === target);
  const langMatches =
    exactMatches.length > 0
      ? exactMatches
      : voices.filter((v) => v.lang.toLowerCase().startsWith(baseLang));

  // If Assamese isn't installed on the OS, fall back nicely to Bengali or Hindi which share script cadence
  const pool =
    langMatches.length > 0
      ? langMatches
      : baseLang === "as"
        ? voices.filter((v) => /^(bn|hi)/i.test(v.lang))
        : voices.filter((v) => /^en/i.test(v.lang));

  const candidates = pool.length > 0 ? pool : voices;

  const score = (v: SpeechSynthesisVoice) => {
    let s = 0;
    if (/natural|neural|google|premium|enhanced|online/i.test(v.name)) s += 6;
    if (v.lang.toLowerCase() === target) s += 4;
    else if (v.lang.toLowerCase().startsWith(baseLang)) s += 2;
    if (gender === "Female" && FEMALE_HINTS.test(v.name)) s += 3;
    if (gender === "Male" && MALE_HINTS.test(v.name)) s += 3;
    return s;
  };

  return [...candidates].sort((a, b) => score(b) - score(a))[0] || null;
}

let activeStopper: (() => void) | null = null;

export function stopAllLocalSpeech(): void {
  if (activeStopper) {
    activeStopper();
    activeStopper = null;
  }
  if (isLocalSpeechSupported()) {
    window.speechSynthesis.cancel();
  }
}

export function speakLocalText(opts: LocalSpeakOptions): LocalSpeakController {
  stopAllLocalSpeech();

  let stopped = false;
  let paused = false;

  const controller: LocalSpeakController = {
    pause: () => {
      if (!isLocalSpeechSupported() || stopped) return;
      paused = true;
      window.speechSynthesis.pause();
    },
    resume: () => {
      if (!isLocalSpeechSupported() || stopped) return;
      paused = false;
      window.speechSynthesis.resume();
    },
    stop: () => {
      stopped = true;
      paused = false;
      if (isLocalSpeechSupported()) {
        window.speechSynthesis.cancel();
      }
      if (activeStopper === controller.stop) {
        activeStopper = null;
      }
    },
    isPaused: () => paused,
  };

  activeStopper = controller.stop;

  if (!isLocalSpeechSupported()) {
    opts.onError?.("Your browser does not support built-in free speech.");
    return controller;
  }

  const chunks = splitIntoChunks(opts.text);
  if (chunks.length === 0) {
    opts.onEnd?.();
    return controller;
  }

  const rate = Math.max(0.65, Math.min(1.6, opts.speed ?? 1));
  const pitchOffset =
    opts.gender === "Female" ? 1.06 : opts.gender === "Male" ? 0.94 : 1.0;
  const exagShift = typeof opts.exaggeration === "number" ? (opts.exaggeration - 25) * 0.002 : 0;
  const pitch = Math.max(0.75, Math.min(1.3, pitchOffset + exagShift));

  loadBrowserVoices().then((voices) => {
    if (stopped) return;
    const chosenVoice = pickBestVoice(voices, opts.language, opts.gender);
    opts.onStart?.();

    const speakChunk = (index: number) => {
      if (stopped) return;
      if (index >= chunks.length) {
        opts.onProgress?.(1);
        opts.onEnd?.();
        if (activeStopper === controller.stop) activeStopper = null;
        return;
      }

      const utter = new SpeechSynthesisUtterance(chunks[index]);
      utter.rate = rate;
      utter.pitch = pitch;
      if (opts.language) utter.lang = opts.language;
      if (chosenVoice) utter.voice = chosenVoice;

      utter.onstart = () => {
        if (!stopped) opts.onProgress?.(index / chunks.length);
      };
      utter.onend = () => {
        if (!stopped) speakChunk(index + 1);
      };
      utter.onerror = (ev) => {
        if (stopped || ev.error === "canceled" || ev.error === "interrupted") return;
        // Skip failed chunk gracefully rather than aborting completely
        if (index + 1 < chunks.length) speakChunk(index + 1);
        else opts.onEnd?.();
      };

      window.speechSynthesis.speak(utter);
    };

    speakChunk(0);
  });

  return controller;
}

export interface LocalDialogueSegment {
  text: string;
  language?: string;
  gender?: string;
}

export function speakLocalDialogue(
  segments: LocalDialogueSegment[],
  callbacks: {
    onStart?: () => void;
    onProgress?: (ratio: number) => void;
    onEnd?: () => void;
  }
): LocalSpeakController {
  stopAllLocalSpeech();

  let stopped = false;
  let paused = false;

  const controller: LocalSpeakController = {
    pause: () => {
      if (!isLocalSpeechSupported() || stopped) return;
      paused = true;
      window.speechSynthesis.pause();
    },
    resume: () => {
      if (!isLocalSpeechSupported() || stopped) return;
      paused = false;
      window.speechSynthesis.resume();
    },
    stop: () => {
      stopped = true;
      paused = false;
      if (isLocalSpeechSupported()) window.speechSynthesis.cancel();
      if (activeStopper === controller.stop) activeStopper = null;
    },
    isPaused: () => paused,
  };

  activeStopper = controller.stop;

  if (!isLocalSpeechSupported() || segments.length === 0) {
    callbacks.onEnd?.();
    return controller;
  }

  loadBrowserVoices().then((voices) => {
    if (stopped) return;
    callbacks.onStart?.();

    const playTurn = (idx: number) => {
      if (stopped) return;
      if (idx >= segments.length) {
        callbacks.onProgress?.(1);
        callbacks.onEnd?.();
        if (activeStopper === controller.stop) activeStopper = null;
        return;
      }

      const seg = segments[idx];
      const clean = stripAudioTags(seg.text);
      if (!clean) {
        playTurn(idx + 1);
        return;
      }

      const utter = new SpeechSynthesisUtterance(clean);
      const voice = pickBestVoice(voices, seg.language || "en-US", seg.gender);
      if (voice) utter.voice = voice;
      if (seg.language) utter.lang = seg.language;
      utter.pitch = seg.gender === "Female" ? 1.07 : seg.gender === "Male" ? 0.93 : 1.0;

      utter.onstart = () => {
        if (!stopped) callbacks.onProgress?.(idx / segments.length);
      };
      utter.onend = () => {
        if (!stopped) playTurn(idx + 1);
      };
      utter.onerror = () => {
        if (!stopped) playTurn(idx + 1);
      };

      window.speechSynthesis.speak(utter);
    };

    playTurn(0);
  });

  return controller;
}
