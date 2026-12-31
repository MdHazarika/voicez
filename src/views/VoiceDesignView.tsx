import { useEffect, useRef, useState } from "react";
import {
  Loader2,
  Mic,
  Pause,
  PenLine,
  Play,
  Square,
  Upload,
  Wand2,
} from "lucide-react";
import { BASE_VOICES, LANGUAGES, ORB_GRADIENTS } from "../data/voices";
import {
  ApiError,
  analyzeVoiceSample,
  designVoicePersonas,
  generateScript,
  isBackendUnavailable,
} from "../lib/api";
import { base64ToBlob, fileToBase64, formatTime } from "../lib/audioStore";
import { speakLocalText, stopAllLocalSpeech } from "../lib/localSpeech";
import { analyzeVoiceSampleLocally, normalizeAudioMimeType } from "../lib/localVoiceAnalyzer";
import { BaseVoiceId, VoicePreviewCandidate, VoiceProfile } from "../types/studio";
import { SaveVoiceModal } from "../components/SaveVoiceModal";
import { BrandMark } from "../components/BrandMark";

interface VoiceDesignViewProps {
  onSaveVoice: (voice: VoiceProfile, useImmediately: boolean) => void;
}

const GENDER_OPTIONS = ["Female", "Male", "Neutral"];
const AGE_OPTIONS = ["Young", "Middle Aged", "Old"];
const ACCENT_OPTIONS = [
  "American",
  "British",
  "Indian",
  "Assamese",
  "Hindi",
  "Bengali",
  "Tamil",
  "Spanish",
  "French",
  "Arabic",
  "Japanese",
  "Australian",
  "Neutral",
];
const TONE_OPTIONS = ["Warm", "Deep", "Crisp", "Airy", "Raspy", "Energetic", "Calm"];

const PROMPT_EXAMPLES = [
  "A warm British documentary narrator in his late 50s with calm authority, crisp consonants, and gentle storytelling poise.",
  "A warm Assamese storyteller with soft Brahmaputra valley cadence, expressive warmth, and gentle literary rhythm.",
  "A silky Hindi audiobook narrator with calm Mumbai studio diction, intimate depth, and emotional clarity.",
];

const LOCAL_PREVIEW_LINES: Record<string, string> = {
  hi: "नमस्ते, मैं आपकी अगली कहानी के लिए तैयार हूँ। हर शब्द को गर्मजोशी और स्पष्टता के साथ सुनिए।",
  as: "নমস্কাৰ, মই আপোনাৰ পৰৱৰ্তী কাহিনীৰ বাবে সাজু। প্ৰতিটো শব্দ মৰম আৰু স্পষ্টতাৰে শুনক।",
  bn: "নমস্কার, আমি আপনার পরবর্তী গল্পের জন্য প্রস্তুত। প্রতিটি শব্দ উষ্ণতা ও স্পষ্টতার সাথে শুনুন।",
  es: "Hola, cada gran historia comienza con una voz que invita a escuchar con atención.",
  fr: "Bonjour, chaque belle histoire commence par une voix chaleureuse et naturelle.",
};

function buildLocalPreviewText(language: string, tone: string, accent: string): string {
  const prefix = language.toLowerCase().split("-")[0];
  if (LOCAL_PREVIEW_LINES[prefix]) return LOCAL_PREVIEW_LINES[prefix];
  return `Here is a ${tone.toLowerCase()} ${accent} voice crafted in Voicez Studio. Close your eyes for a moment, and imagine where this story takes you next.`;
}

function pickLocalBaseVoices(gender: string, preferred: BaseVoiceId | "auto"): BaseVoiceId[] {
  if (preferred !== "auto") return [preferred, preferred, preferred];
  if (gender === "Female") return ["Kore", "Zephyr", "Puck"];
  if (gender === "Male") return ["Charon", "Fenrir", "Puck"];
  return ["Zephyr", "Kore", "Puck"];
}

function buildLocalDesignPersonas(params: {
  prompt: string;
  gender: string;
  age: string;
  accent: string;
  tone: string;
  language: string;
  languageLabel: string;
  preferredBaseVoice: BaseVoiceId | "auto";
}): VoicePreviewCandidate[] {
  const baseList = pickLocalBaseVoices(params.gender, params.preferredBaseVoice);
  const takes: Array<{
    suffix: string;
    label: string;
    nameFemale: string;
    nameMale: string;
    nameNeutral: string;
    summary: string;
    styleTail: string;
    category: VoicePreviewCandidate["category"];
  }> = [
    {
      suffix: "balanced",
      label: "Balanced Studio",
      nameFemale: "Meera",
      nameMale: "Julian",
      nameNeutral: "River",
      summary: `${params.tone}, poised ${params.accent} ${params.gender.toLowerCase()} persona shaped for narration, podcasts, and everyday storytelling.`,
      styleTail: "balanced natural pacing, clear studio articulation",
      category: "Narration",
    },
    {
      suffix: "intimate",
      label: "Intimate Close",
      nameFemale: "Aria",
      nameMale: "Daniel",
      nameNeutral: "Rowan",
      summary: `Closer, softer ${params.age.toLowerCase()} ${params.accent} delivery with gentle breathiness and warm literary cadence.`,
      styleTail: "close-mic intimacy, unhurried emotional pauses",
      category: "Audiobook",
    },
    {
      suffix: "bright",
      label: "Bright Presence",
      nameFemale: "Nadia",
      nameMale: "Arjun",
      nameNeutral: "Skye",
      summary: `Crisp, confident ${params.accent} voice with forward energy tailored for creators, explainers, and broadcast reads.`,
      styleTail: "crisp forward diction, lively engaging tone",
      category: "Conversational",
    },
  ];

  const stamp = Date.now();
  return takes.map((take, idx) => {
    const suggestedName =
      params.gender === "Female"
        ? take.nameFemale
        : params.gender === "Male"
          ? take.nameMale
          : take.nameNeutral;
    return {
      id: `local_design_${stamp}_${take.suffix}`,
      label: take.label,
      suggestedName,
      baseVoice: baseList[idx],
      stylePrompt: `${params.prompt.trim() || `${params.tone} ${params.age} ${params.accent} ${params.gender} voice`}. ${take.styleTail}.`,
      summary: take.summary,
      gender: params.gender,
      age: params.age,
      accent: params.accent,
      category: take.category,
      language: params.language,
      languageLabel: params.languageLabel,
      audioBase64: "",
      mimeType: "local/speech",
    };
  });
}

export function VoiceDesignView({ onSaveVoice }: VoiceDesignViewProps) {
  const [mode, setMode] = useState<"prompt" | "sample">("prompt");

  const [prompt, setPrompt] = useState(PROMPT_EXAMPLES[0]);
  const [previewText, setPreviewText] = useState(
    "Every unforgettable story begins with a voice that makes you stop and listen. Close your eyes for a moment, and imagine where this journey leads next."
  );
  const [gender, setGender] = useState("Male");
  const [age, setAge] = useState("Middle Aged");
  const [accent, setAccent] = useState("British");
  const [tone, setTone] = useState("Warm");
  const [language, setLanguage] = useState("en-US");
  const [baseVoice, setBaseVoice] = useState<BaseVoiceId | "auto">("auto");

  const [sampleBlob, setSampleBlob] = useState<Blob | null>(null);
  const [sampleUrl, setSampleUrl] = useState<string | null>(null);
  const [sampleName, setSampleName] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [isWritingPreview, setIsWritingPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previews, setPreviews] = useState<VoicePreviewCandidate[]>([]);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [saveTarget, setSaveTarget] = useState<VoicePreviewCandidate | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (sampleUrl) URL.revokeObjectURL(sampleUrl);
      Object.values(previewUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
      audioRef.current?.pause();
    };
  }, [sampleUrl]);

  const stopPreviewAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    stopAllLocalSpeech();
    setPlayingId(null);
  };

  const togglePlayPreview = (cand: VoicePreviewCandidate) => {
    if (playingId === cand.id) {
      stopPreviewAudio();
      return;
    }
    stopPreviewAudio();

    if (!cand.audioBase64) {
      setPlayingId(cand.id);
      speakLocalText({
        text: previewText,
        language: cand.language || language,
        gender: cand.gender,
        speed: 1,
        onEnd: () => setPlayingId(null),
        onError: () => setPlayingId(null),
      });
      return;
    }

    let url = previewUrlsRef.current[cand.id];
    if (!url) {
      const blob = base64ToBlob(cand.audioBase64, cand.mimeType || "audio/wav");
      url = URL.createObjectURL(blob);
      previewUrlsRef.current[cand.id] = url;
    }
    const audio = new Audio(url);
    audioRef.current = audio;
    setPlayingId(cand.id);
    audio.onended = () => setPlayingId(null);
    audio.play().catch(() => setPlayingId(null));
  };

  const handleAutoWritePreview = async () => {
    setIsWritingPreview(true);
    setError(null);
    const selectedLang = LANGUAGES.find((l) => l.code === language);
    try {
      if (isBackendUnavailable() || !navigator.onLine) {
        setPreviewText(buildLocalPreviewText(language, tone, accent));
        return;
      }
      const res = await generateScript({
        mode: "voice_preview",
        voiceDescription: `${tone} ${age} ${accent} ${gender} voice. ${prompt}`,
      });
      if (res.text) setPreviewText(res.text);
    } catch {
      setPreviewText(buildLocalPreviewText(selectedLang?.code || language, tone, accent));
    } finally {
      setIsWritingPreview(false);
    }
  };

  const handleGeneratePreviews = async () => {
    stopPreviewAudio();
    setError(null);
    setIsGenerating(true);
    const selectedLang = LANGUAGES.find((l) => l.code === language);
    const applyLocalFallback = () => {
      const localPreviews = buildLocalDesignPersonas({
        prompt,
        gender,
        age,
        accent,
        tone,
        language,
        languageLabel: selectedLang?.group || "English",
        preferredBaseVoice: baseVoice,
      });
      Object.values(previewUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
      previewUrlsRef.current = {};
      setPreviews(localPreviews);
      if (localPreviews[0]) {
        setTimeout(() => togglePlayPreview(localPreviews[0]), 120);
      }
    };

    try {
      if (isBackendUnavailable() || !navigator.onLine) {
        applyLocalFallback();
        return;
      }
      const res = await designVoicePersonas({
        prompt,
        previewText,
        attributes: { gender, age, accent, tone },
        preferredBaseVoice: baseVoice,
        language,
        languageLabel: selectedLang?.group || "English",
      });
      Object.values(previewUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
      previewUrlsRef.current = {};
      setPreviews(res.previews);
      if (res.previews[0]) {
        setTimeout(() => togglePlayPreview(res.previews[0]), 120);
      }
    } catch (err) {
      const shouldFallback =
        !(err instanceof ApiError) ||
        err.fallbackEligible ||
        err.status === 404 ||
        err.status === 429 ||
        err.status >= 500 ||
        err.status === 0;
      if (shouldFallback) {
        applyLocalFallback();
      } else {
        setError(err instanceof Error ? err.message : "Failed to generate voice previews.");
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleFileChange = (file: File | null) => {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setError("Audio sample must be under 15 MB.");
      return;
    }
    setError(null);
    if (sampleUrl) URL.revokeObjectURL(sampleUrl);
    setSampleBlob(file);
    setSampleName(file.name);
    setSampleUrl(URL.createObjectURL(file));
  };

  const toggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (sampleUrl) URL.revokeObjectURL(sampleUrl);
        setSampleBlob(blob);
        setSampleName("Microphone recording");
        setSampleUrl(URL.createObjectURL(blob));
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordSeconds(0);
      setIsRecording(true);
      recordTimerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setError("Microphone access denied. Upload an audio file instead.");
    }
  };

  const handleAnalyzeSample = async () => {
    if (!sampleBlob) {
      setError("Record or upload an audio clip first.");
      return;
    }
    stopPreviewAudio();
    setError(null);
    setIsGenerating(true);
    const selectedLang = LANGUAGES.find((l) => l.code === language);
    const cleanMime = normalizeAudioMimeType(sampleBlob.type);

    try {
      if (!navigator.onLine || isBackendUnavailable()) {
        throw new ApiError("Local analysis", 404, true);
      }
      const base64 = await fileToBase64(sampleBlob);
      const res = await analyzeVoiceSample({
        audioBase64: base64,
        mimeType: cleanMime,
        previewText,
        language,
        languageLabel: selectedLang?.group || "English",
      });
      Object.values(previewUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
      previewUrlsRef.current = {};
      setPreviews([res.preview]);
      setTimeout(() => togglePlayPreview(res.preview), 120);
    } catch (err) {
      // Fallback to real on-device pitch/energy/brightness acoustic matching if API is unavailable (404/429/5xx/offline)
      const shouldFallbackLocally =
        !(err instanceof ApiError) ||
        err.fallbackEligible ||
        err.status === 404 ||
        err.status === 429 ||
        err.status >= 500 ||
        err.status === 0;

      if (shouldFallbackLocally) {
        const localMatch = await analyzeVoiceSampleLocally(sampleBlob, {
          language,
          languageLabel: selectedLang?.group || "English",
          accentHint: accent,
        });
        Object.values(previewUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
        previewUrlsRef.current = {};
        setPreviews([localMatch]);
        setTimeout(() => togglePlayPreview(localMatch), 120);
      } else {
        setError(err instanceof Error ? err.message : "Failed to analyze voice sample.");
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const renderOptionGroup = (
    label: string,
    options: string[],
    selected: string,
    onSelect: (val: string) => void
  ) => (
    <div>
      <span className="mb-2 block text-[12px] font-medium text-[#5C4A3A]">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = selected === opt;
          return (
            <button
              key={opt}
              type="button"
              onClick={() => onSelect(opt)}
              className={`rounded-full px-3 py-1 text-[12px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? "bg-[#231A12] text-[#FAF5EE]"
                  : "border border-[#D9CBB8] bg-[#FAF6F0] text-[#4E3E30] hover:bg-[#E2CEB8] hover:text-[#231A12]"
              }`}
            >
              {opt}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="studio-scroll h-full overflow-x-hidden overflow-y-auto px-4 pt-2 pb-44 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-[1040px] space-y-6">
        {/* Warm Sandstone Hero Card */}
        <div className="bento-sand rounded-[28px] px-6 py-8 text-center">
          <div className="flex flex-col items-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3ECE1] border border-[#D8C7B2]">
              <BrandMark size={26} tone="espresso" />
            </div>
            <h1 className="mt-4 font-display text-[26px] sm:text-[28px] font-semibold tracking-[-0.03em] text-[#231A12]">
              Create a voice
            </h1>
            <p className="mt-1.5 max-w-[480px] text-[13.5px] text-[#4F3D2F]">
              Describe any voice persona in English, Hindi, Assamese, or 30+ languages—or match one from an audio clip.
            </p>

            <div className="mt-5 flex items-center gap-1 rounded-full border border-[#CBB69D] bg-[#F3ECE1] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("prompt");
                  setError(null);
                }}
                className={`rounded-full px-4 py-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  mode === "prompt"
                    ? "bg-[#231A12] text-[#FAF5EE]"
                    : "text-[#5C4A3A] hover:text-[#231A12]"
                }`}
              >
                Voice Design
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("sample");
                  setError(null);
                }}
                className={`rounded-full px-4 py-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  mode === "sample"
                    ? "bg-[#231A12] text-[#FAF5EE]"
                    : "text-[#5C4A3A] hover:text-[#231A12]"
                }`}
              >
                From audio sample
              </button>
            </div>
          </div>
        </div>

        {/* Two-column builder */}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:items-start">
          <div className="bento-linen rounded-[28px] p-5 sm:p-6 space-y-6">
            {mode === "prompt" ? (
              <>
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label htmlFor="voice-prompt" className="text-[13px] font-semibold text-[#231A12]">
                      Voice description
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const idx = PROMPT_EXAMPLES.indexOf(prompt);
                        setPrompt(PROMPT_EXAMPLES[(idx + 1) % PROMPT_EXAMPLES.length]);
                      }}
                      className="text-[12px] font-semibold text-[#7D583F] hover:text-[#231A12] cursor-pointer"
                    >
                      Try example
                    </button>
                  </div>
                  <textarea
                    id="voice-prompt"
                    rows={3}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Describe age, accent, timbre, warmth, speaking pace, and personality..."
                    className="w-full resize-none rounded-2xl border border-[#D9CBB8] bg-[#FAF6F0] px-4 py-3 text-[14px] leading-relaxed text-[#231A12] placeholder:text-[#8A7562] focus:border-[#9E7559] focus:outline-none"
                  />
                </div>

                <div className="space-y-4">
                  {renderOptionGroup("Gender", GENDER_OPTIONS, gender, setGender)}
                  {renderOptionGroup("Age", AGE_OPTIONS, age, setAge)}
                  {renderOptionGroup("Accent", ACCENT_OPTIONS, accent, setAccent)}
                  {renderOptionGroup("Vocal quality", TONE_OPTIONS, tone, setTone)}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="voice-design-lang" className="mb-1.5 block text-[12px] font-medium text-[#5C4A3A]">
                      Language
                    </label>
                    <select
                      id="voice-design-lang"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      className="w-full rounded-full border border-[#D9CBB8] bg-[#FAF6F0] px-3.5 py-2.5 text-[13px] text-[#231A12] focus:border-[#9E7559] focus:outline-none"
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="base-timbre" className="mb-1.5 block text-[12px] font-medium text-[#5C4A3A]">
                      Timbre anchor
                    </label>
                    <select
                      id="base-timbre"
                      value={baseVoice}
                      onChange={(e) => setBaseVoice(e.target.value as BaseVoiceId | "auto")}
                      className="w-full rounded-full border border-[#D9CBB8] bg-[#FAF6F0] px-3.5 py-2.5 text-[13px] text-[#231A12] focus:border-[#9E7559] focus:outline-none"
                    >
                      <option value="auto">Automatic (3 takes)</option>
                      {BASE_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} — {v.trait}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <h2 className="text-[15.5px] font-semibold text-[#231A12]">Reference audio sample</h2>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-[#5C4A3A]">
                    Record 5–20 seconds of clear speech or upload an audio clip. We analyze pitch, cadence, accent, and warmth to build a matching custom voice persona.
                  </p>
                </div>

                <div className="rounded-[22px] border border-dashed border-[#BEA68B] bg-[#FAF6F0] p-6 text-center">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                  />
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={toggleRecording}
                      className={`inline-flex h-10 items-center gap-2 rounded-full px-5 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        isRecording
                          ? "bg-[#9F2A22] text-white hover:bg-[#82211B]"
                          : "espresso-cta"
                      }`}
                    >
                      {isRecording ? (
                        <>
                          <Square className="h-3.5 w-3.5 fill-white" />
                          Stop ({formatTime(recordSeconds)})
                        </>
                      ) : (
                        <>
                          <Mic className="h-4 w-4" />
                          Record voice
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex h-10 items-center gap-2 rounded-full border border-[#D4C2AD] bg-[#F3ECE1] px-5 text-[13px] font-medium text-[#231A12] hover:bg-[#E2CEB8] cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="h-4 w-4" />
                      Upload audio
                    </button>
                  </div>

                  {sampleUrl ? (
                    <div className="mt-5 rounded-2xl border border-[#DFD1BF] bg-[#F3ECE1] p-3 text-left">
                      <div className="mb-2 flex items-center justify-between text-[12px] font-medium text-[#231A12]">
                        <span className="truncate">{sampleName}</span>
                        <span className="text-[#7D583F]">Ready</span>
                      </div>
                      <audio src={sampleUrl} controls className="w-full h-9" />
                    </div>
                  ) : (
                    <p className="mt-4 text-[12px] text-[#7A6553]">MP3, WAV, M4A, or WebM up to 15 MB</p>
                  )}
                </div>
              </>
            )}

            <div className="border-t border-[#E2D5C5] pt-5">
              <div className="mb-2 flex items-center justify-between">
                <label htmlFor="design-preview-text" className="text-[12.5px] font-medium text-[#4E3E30]">
                  Text to preview
                </label>
                <button
                  type="button"
                  onClick={handleAutoWritePreview}
                  disabled={isWritingPreview}
                  className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#7D583F] hover:text-[#231A12] disabled:opacity-60 cursor-pointer"
                >
                  {isWritingPreview ? <Loader2 className="h-3 w-3 animate-spin" /> : <PenLine className="h-3 w-3" />}
                  Auto-generate
                </button>
              </div>
              <textarea
                id="design-preview-text"
                rows={3}
                value={previewText}
                onChange={(e) => setPreviewText(e.target.value)}
                className="w-full resize-none rounded-2xl border border-[#D9CBB8] bg-[#FAF6F0] px-4 py-3 text-[13.5px] leading-relaxed text-[#231A12] focus:border-[#9E7559] focus:outline-none"
              />
            </div>

            {error ? (
              <div className="rounded-2xl border border-[#C7857B] bg-[#F7E5E2] px-4 py-2.5 text-[12.5px] text-[#7E241C]">
                {error}
              </div>
            ) : null}

            <button
              type="button"
              onClick={mode === "prompt" ? handleGeneratePreviews : handleAnalyzeSample}
              disabled={isGenerating || (mode === "sample" && !sampleBlob) || !previewText.trim()}
              className="espresso-cta flex h-12 w-full items-center justify-center gap-2 rounded-full text-[14.5px] font-medium disabled:opacity-45 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {mode === "prompt" ? "Generating 3 voice previews..." : "Analyzing voice sample..."}
                </>
              ) : (
                <>
                  <Wand2 className="h-4 w-4" />
                  {mode === "prompt" ? "Generate voice previews" : "Analyze & create voice"}
                </>
              )}
            </button>
          </div>

          {/* Previews column */}
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-[#231A12]">
                Voice previews
              </h2>
              {previews.length > 0 ? (
                <span className="font-mono text-[12px] text-[#6E5A49] tabular-nums">
                  {previews.length} {previews.length === 1 ? "take" : "takes"}
                </span>
              ) : null}
            </div>

            {isGenerating ? (
              <div className="space-y-3">
                {[0, 1, 2].slice(0, mode === "sample" ? 1 : 3).map((i) => (
                  <div key={i} className="bento-linen rounded-[24px] p-5 animate-pulse">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-[#DFD1BF]" />
                      <div className="space-y-2 flex-1">
                        <div className="h-3.5 w-32 rounded bg-[#DFD1BF]" />
                        <div className="h-3 w-48 rounded bg-[#E7DAC9]" />
                      </div>
                    </div>
                    <div className="mt-4 h-10 w-full rounded-full bg-[#E7DAC9]" />
                  </div>
                ))}
              </div>
            ) : previews.length === 0 ? (
              <div className="bento-oat rounded-[26px] border-dashed px-6 py-16 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3ECE1] border border-[#D4C2AD]">
                  <BrandMark size={22} tone="espresso" />
                </div>
                <p className="text-[14.5px] font-semibold text-[#231A12]">
                  Generated voices appear here
                </p>
                <p className="mx-auto mt-1.5 max-w-[320px] text-[12.5px] leading-relaxed text-[#4F3D2F]">
                  {mode === "prompt"
                    ? "We synthesize three distinct takes so you can audition and save your favorite directly to My Voices."
                    : "Listen to your matched voice persona preview before saving it to My Voices."}
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {previews.map((cand, idx) => {
                  const isPlaying = playingId === cand.id;
                  const gradient = ORB_GRADIENTS[idx % ORB_GRADIENTS.length];
                  return (
                    <div
                      key={cand.id}
                      className="bento-linen rounded-[24px] p-5 transition-colors hover:border-[#CDB8A0]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="h-10 w-10 shrink-0 rounded-full ring-2 ring-[#FAF6F0]"
                            style={{ background: gradient }}
                          />
                          <div className="min-w-0">
                            <div className="truncate font-display text-[15px] font-semibold text-[#231A12]">
                              {cand.suggestedName} · {cand.label}
                            </div>
                            <div className="truncate text-[12px] text-[#5C4A3A]">
                              {cand.languageLabel || "English"} · {cand.accent} · {cand.gender}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSaveTarget(cand)}
                          className="espresso-cta rounded-full px-3.5 py-1.5 text-[12px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Save voice
                        </button>
                      </div>

                      <p className="mt-3 text-[12.5px] leading-relaxed text-[#4E3E30]">
                        {cand.summary}
                      </p>

                      <div className="mt-4 flex items-center gap-3 rounded-full border border-[#DFD1BF] bg-[#FAF6F0] px-2.5 py-2">
                        <button
                          type="button"
                          onClick={() => togglePlayPreview(cand)}
                          className="espresso-cta inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full cursor-pointer"
                          aria-label={isPlaying ? "Pause preview" : "Play preview"}
                        >
                          {isPlaying ? (
                            <Pause className="h-3.5 w-3.5 fill-[#FAF5EE]" />
                          ) : (
                            <Play className="h-3.5 w-3.5 fill-[#FAF5EE] ml-0.5" />
                          )}
                        </button>
                        <div className="flex flex-1 items-center gap-[3px] h-6 overflow-hidden pr-2">
                          {Array.from({ length: 34 }, (_, i) => {
                            const h = 24 + Math.round(70 * Math.abs(Math.sin(i * 0.55 + idx * 1.4)));
                            return (
                              <span
                                key={i}
                                className={`flex-1 rounded-full ${
                                  isPlaying ? "bg-[#9E7559] waveform-bar-active" : "bg-[#D9CBB8]"
                                }`}
                                style={{
                                  height: `${h}%`,
                                  animationDelay: isPlaying ? `${(i % 7) * 90}ms` : undefined,
                                }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <SaveVoiceModal
        candidate={saveTarget}
        previewText={previewText}
        onSave={(voice, useImmediately) => {
          setSaveTarget(null);
          onSaveVoice(voice, useImmediately);
        }}
        onClose={() => setSaveTarget(null)}
      />
    </div>
  );
}
