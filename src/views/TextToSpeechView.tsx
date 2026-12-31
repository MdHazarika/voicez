import { useMemo, useRef, useState } from "react";
import {
  ChevronRight,
  Download,
  Loader2,
  PenLine,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import {
  AUDIO_TAGS,
  DEFAULT_TTS_SETTINGS,
  LANGUAGES,
  SAMPLE_SCRIPTS,
  STYLE_PRESETS,
  TTS_MODELS,
} from "../data/voices";
import { HistoryItem, TtsSettings, VoiceProfile } from "../types/studio";
import { formatRelativeDate } from "../lib/audioStore";
import { generateScript, isBackendUnavailable } from "../lib/api";
import { VoiceOrb } from "../components/VoiceOrb";
import { BrandMark } from "../components/BrandMark";

interface TextToSpeechViewProps {
  text: string;
  onTextChange: (value: string) => void;
  selectedVoice: VoiceProfile;
  settings: TtsSettings;
  onSettingsChange: (next: TtsSettings) => void;
  history: HistoryItem[];
  isGenerating: boolean;
  error: string | null;
  onGenerate: () => void;
  onOpenVoicePicker: () => void;
  onOpenVoiceDesign: () => void;
  onPlayHistory: (item: HistoryItem) => void;
  onDownloadHistory: (item: HistoryItem) => void;
  onReuseHistory: (item: HistoryItem) => void;
  onDeleteHistory: (id: string) => void;
}

export function TextToSpeechView({
  text,
  onTextChange,
  selectedVoice,
  settings,
  onSettingsChange,
  history,
  isGenerating,
  error,
  onGenerate,
  onOpenVoicePicker,
  onOpenVoiceDesign,
  onPlayHistory,
  onDownloadHistory,
  onReuseHistory,
  onDeleteHistory,
}: TextToSpeechViewProps) {
  const [inspectorTab, setInspectorTab] = useState<"settings" | "history">("settings");
  const [historyQuery, setHistoryQuery] = useState("");
  const [writingScript, setWritingScript] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (item) =>
        item.text.toLowerCase().includes(q) || item.voiceName.toLowerCase().includes(q)
    );
  }, [history, historyQuery]);

  const insertTagAtCursor = (tag: string) => {
    const el = textareaRef.current;
    if (!el) {
      onTextChange(`${text}${text.endsWith(" ") || !text ? "" : " "}${tag} `);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const prefix = start > 0 && text[start - 1] !== " " && text[start - 1] !== "\n" ? " " : "";
    const suffix = end < text.length && text[end] !== " " && text[end] !== "\n" ? " " : "";
    const updated = `${text.slice(0, start)}${prefix}${tag}${suffix}${text.slice(end)}`;
    onTextChange(updated);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + prefix.length + tag.length + suffix.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const pickLocalDraft = () => {
    const langPrefix = (settings.language || selectedVoice.language || "en").split("-")[0];
    const matching = SAMPLE_SCRIPTS.find(
      (s) => s.language && s.language.toLowerCase().startsWith(langPrefix)
    );
    if (matching) return matching.text;
    const alt = SAMPLE_SCRIPTS.find((s) => s.text !== text) || SAMPLE_SCRIPTS[0];
    return alt.text;
  };

  const handleAutoWrite = async () => {
    setWritingScript(true);
    try {
      if (isBackendUnavailable() || !navigator.onLine) {
        onTextChange(pickLocalDraft());
        return;
      }
      const res = await generateScript({
        mode: "tts",
        topic: `${selectedVoice.category} voiceover piece showcasing a ${selectedVoice.languageLabel || "English"} ${selectedVoice.accent.toLowerCase()} voice`,
      });
      if (res.text) {
        onTextChange(res.text);
      } else {
        onTextChange(pickLocalDraft());
      }
    } catch {
      onTextChange(pickLocalDraft());
    } finally {
      setWritingScript(false);
    }
  };

  // No hard character limit: long scripts auto-chunk on the server or play freely on device

  return (
    <div className="studio-scroll flex h-full min-h-0 flex-col overflow-x-hidden overflow-y-auto px-4 pt-2 pb-44 sm:px-6 lg:overflow-hidden lg:flex-row lg:px-8 lg:pb-36 lg:gap-6">
      {/* Main Script Composer */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="mx-auto flex w-full min-w-0 max-w-[780px] flex-1 min-h-0 flex-col gap-4">
          {/* Voice intro header */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-3 min-w-0">
              <BrandMark size={24} tone="espresso" />
              <div className="min-w-0">
                <p className="truncate text-[14.5px] text-[#4E3E30]">
                  Speaking as{" "}
                  <button
                    type="button"
                    onClick={onOpenVoicePicker}
                    className="font-semibold text-[#231A12] underline decoration-[#B58D72] decoration-2 underline-offset-4 hover:text-[#7D583F] cursor-pointer"
                  >
                    {selectedVoice.name}
                  </button>
                </p>
                <p className="truncate text-[12px] text-[#6E5A49]">
                  {selectedVoice.languageLabel || "English"} · {selectedVoice.accent} · {selectedVoice.category}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAutoWrite}
              disabled={writingScript}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-full border border-[#DFD1BF] bg-[#F3ECE1] px-3.5 text-[12px] font-medium text-[#231A12] hover:bg-[#E2CEB8] disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {writingScript ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7D583F]" />
              ) : (
                <PenLine className="h-3.5 w-3.5 text-[#7D583F]" />
              )}
              {writingScript ? "Drafting..." : "Draft script"}
            </button>
          </div>

          {/* Sample language pills */}
          <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto pb-0.5 studio-scroll">
            {SAMPLE_SCRIPTS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => {
                  onTextChange(sample.text);
                  if (sample.language) {
                    onSettingsChange({ ...settings, language: sample.language });
                  }
                }}
                className="rounded-full border border-[#DFD1BF] bg-[#F3ECE1] px-3 py-1.5 text-[12px] font-medium text-[#4E3E30] transition-colors hover:bg-[#E2CEB8] hover:text-[#231A12] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {sample.label}
              </button>
            ))}
          </div>

          {/* Warm linen script composer card */}
          <div className="bento-linen flex flex-1 min-h-[240px] flex-col rounded-[28px] p-1 transition-colors focus-within:border-[#AE8368]">
            <textarea
              ref={textareaRef}
              value={text}
              onChange={(e) => onTextChange(e.target.value)}
              placeholder="Type or paste any script in English, Hindi, Assamese, or 30+ languages..."
              className="studio-scroll flex-1 w-full resize-none rounded-t-[24px] bg-transparent px-5 pt-5 pb-3 text-[15.5px] leading-[1.72] text-[#231A12] placeholder:text-[#8A7562] focus:outline-none sm:px-6"
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && text.trim() && !isGenerating) {
                  e.preventDefault();
                  onGenerate();
                }
              }}
            />

            {settings.model === "gemini-3.8-flash-tts" ? (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-[#E2D5C5] px-5 py-2.5 sm:px-6">
                <span className="mr-1 text-[11.5px] font-medium text-[#6E5A49]">Tags</span>
                {AUDIO_TAGS.map((item) => (
                  <button
                    key={item.tag}
                    type="button"
                    onClick={() => insertTagAtCursor(item.tag)}
                    className="rounded-full border border-[#D4C2AD] bg-[#FAF6F0] px-2.5 py-0.5 font-mono text-[11px] text-[#4E3E30] transition-colors hover:bg-[#E2CEB8] hover:text-[#231A12] cursor-pointer whitespace-nowrap"
                  >
                    {item.tag}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {/* Bottom capsule composer bar */}
          <div className="bento-sand flex items-center justify-between gap-3 rounded-full py-2 pl-3 pr-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenVoicePicker}
                className="flex min-w-0 items-center gap-2 rounded-full border border-[#CEBA9F] bg-[#FAF6F0] py-1 pl-1 pr-3 text-[12.5px] font-medium text-[#231A12] hover:bg-[#F3ECE1] cursor-pointer whitespace-nowrap shrink-0"
              >
                <VoiceOrb
                  gradient={selectedVoice.orbGradient}
                  image={selectedVoice.orbImage}
                  name={selectedVoice.name}
                  size="sm"
                />
                <span className="truncate max-w-[110px] sm:max-w-none">{selectedVoice.name}</span>
              </button>
              <span className="truncate font-mono text-[12px] tabular-nums text-[#564333]">
                {text.length.toLocaleString()} chars · Unlimited
              </span>
            </div>

            <button
              type="button"
              onClick={onGenerate}
              disabled={isGenerating || !text.trim()}
              className="espresso-cta inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-[13.5px] font-semibold disabled:opacity-45 disabled:shadow-none cursor-pointer whitespace-nowrap shrink-0"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Generating</span>
                </>
              ) : (
                <>
                  <span>Generate</span>
                  <Send className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>

          {error ? (
            <div className="rounded-2xl border border-[#C7857B] bg-[#F7E5E2] px-4 py-2.5 text-[13px] text-[#7E241C]">
              {error}
            </div>
          ) : null}
        </div>
      </div>

      {/* Right Settings / History Panel */}
      <aside className="bento-linen mt-6 flex w-full shrink-0 flex-col rounded-[28px] overflow-hidden lg:mt-0 lg:w-[336px] lg:max-h-full">
        <div className="flex items-center gap-2 border-b border-[#E2D5C5] px-4 py-3">
          {(
            [
              { id: "settings", label: "Settings" },
              {
                id: "history",
                label: history.length > 0 ? `History (${history.length})` : "History",
              },
            ] as const
          ).map((tab) => {
            const active = inspectorTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setInspectorTab(tab.id)}
                className={`rounded-full px-4 py-1.5 text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-[#231A12] text-[#FAF5EE]"
                    : "text-[#5C4A3A] hover:bg-[#E7DAC9] hover:text-[#231A12]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="studio-scroll flex-1 overflow-y-auto px-5 py-4">
          {inspectorTab === "settings" ? (
            <div className="space-y-5">
              {/* Voice */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[#5C4A3A]">Voice</span>
                  <button
                    type="button"
                    onClick={onOpenVoiceDesign}
                    className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#7D583F] hover:text-[#231A12] cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    Create new
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onOpenVoicePicker}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#DFD1BF] bg-[#FAF6F0] p-2.5 text-left transition-colors hover:bg-[#E2CEB8] cursor-pointer"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <VoiceOrb
                      gradient={selectedVoice.orbGradient}
                      image={selectedVoice.orbImage}
                      name={selectedVoice.name}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-semibold text-[#231A12]">
                        {selectedVoice.name}
                      </div>
                      <div className="truncate text-[11.5px] text-[#6E5A49]">
                        {selectedVoice.languageLabel || "English"} · {selectedVoice.accent}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#6E5A49]" />
                </button>
              </div>

              {/* Model */}
              <div>
                <span className="mb-2 block text-[12px] font-medium text-[#5C4A3A]">Model</span>
                <div className="space-y-2">
                  {TTS_MODELS.map((m) => {
                    const active = settings.model === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSettingsChange({ ...settings, model: m.id })}
                        className={`w-full rounded-2xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                          active
                            ? "border-[#AE8368] bg-[#E2CEB8]"
                            : "border-[#DFD1BF] bg-[#FAF6F0] hover:bg-[#EFE5D7]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-[#231A12]">{m.name}</span>
                          {active ? (
                            <span className="text-[11px] font-semibold text-[#6F4C35]">Active</span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-[11.5px] text-[#5C4A3A]">{m.tagline}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Language */}
              <div>
                <label htmlFor="tts-language" className="mb-1.5 block text-[12px] font-medium text-[#5C4A3A]">
                  Language
                </label>
                <select
                  id="tts-language"
                  value={settings.language}
                  onChange={(e) => onSettingsChange({ ...settings, language: e.target.value })}
                  className="w-full rounded-full border border-[#D9CBB8] bg-[#FAF6F0] px-3.5 py-2 text-[13px] text-[#231A12] focus:border-[#9E7559] focus:outline-none"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Delivery direction */}
              <div>
                <label htmlFor="tts-style" className="mb-1.5 block text-[12px] font-medium text-[#5C4A3A]">
                  Delivery direction
                </label>
                <input
                  id="tts-style"
                  type="text"
                  value={settings.customStyle}
                  onChange={(e) => onSettingsChange({ ...settings, customStyle: e.target.value })}
                  placeholder="Warm, measured documentary host"
                  className="w-full rounded-full border border-[#D9CBB8] bg-[#FAF6F0] px-3.5 py-2 text-[12.5px] text-[#231A12] placeholder:text-[#8A7562] focus:border-[#9E7559] focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {STYLE_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onSettingsChange({ ...settings, customStyle: preset.prompt })}
                      className="rounded-full border border-[#D4C2AD] bg-[#FAF6F0] px-2.5 py-1 text-[11.5px] font-medium text-[#4E3E30] hover:bg-[#E2CEB8] hover:text-[#231A12] cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sliders */}
              <div className="space-y-4 border-t border-[#E2D5C5] pt-4">
                {[
                  {
                    label: "Speed",
                    val: `${settings.speed.toFixed(2)}×`,
                    min: 0.7,
                    max: 1.4,
                    step: 0.05,
                    num: settings.speed,
                    onChange: (n: number) => onSettingsChange({ ...settings, speed: n }),
                    left: "Slower",
                    right: "Faster",
                  },
                  {
                    label: "Stability",
                    val: `${settings.stability}%`,
                    min: 0,
                    max: 100,
                    step: 5,
                    num: settings.stability,
                    onChange: (n: number) => onSettingsChange({ ...settings, stability: n }),
                    left: "Expressive",
                    right: "Stable",
                  },
                  {
                    label: "Similarity",
                    val: `${settings.similarity}%`,
                    min: 0,
                    max: 100,
                    step: 5,
                    num: settings.similarity,
                    onChange: (n: number) => onSettingsChange({ ...settings, similarity: n }),
                    left: "Low",
                    right: "High",
                  },
                  {
                    label: "Style exaggeration",
                    val: `${settings.exaggeration}%`,
                    min: 0,
                    max: 100,
                    step: 5,
                    num: settings.exaggeration,
                    onChange: (n: number) => onSettingsChange({ ...settings, exaggeration: n }),
                    left: "Subtle",
                    right: "Dramatic",
                  },
                ].map((s) => (
                  <div key={s.label}>
                    <div className="mb-1.5 flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[#3F3125]">{s.label}</span>
                      <span className="font-mono text-[11.5px] font-semibold text-[#7D583F] tabular-nums">
                        {s.val}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={s.num}
                      onChange={(e) => s.onChange(Number(e.target.value))}
                      className="studio-slider"
                      aria-label={s.label}
                    />
                    <div className="mt-1 flex justify-between text-[11px] text-[#7A6553]">
                      <span>{s.left}</span>
                      <span>{s.right}</span>
                    </div>
                  </div>
                ))}

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => onSettingsChange({ ...DEFAULT_TTS_SETTINGS })}
                    className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#6E5A49] hover:text-[#231A12] cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset values
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7A6553]" />
                <input
                  type="text"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Search history..."
                  className="w-full rounded-full border border-[#D9CBB8] bg-[#FAF6F0] py-2 pl-9 pr-3 text-[12.5px] text-[#231A12] placeholder:text-[#8A7562] focus:border-[#9E7559] focus:outline-none"
                />
              </div>

              {filteredHistory.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-[13.5px] font-semibold text-[#231A12]">
                    {history.length === 0 ? "No generations yet" : "No matching clips"}
                  </p>
                  <p className="mt-1 text-[12px] text-[#6E5A49]">
                    Generated clips appear here for instant replay and download.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredHistory.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-[#DFD1BF] bg-[#FAF6F0] p-3.5"
                    >
                      <p className="line-clamp-2 text-[13px] leading-snug text-[#231A12]">
                        {item.text}
                      </p>
                      <div className="mt-1.5 flex items-center gap-1.5 text-[11.5px] text-[#6E5A49]">
                        <span className="truncate max-w-[110px] font-medium text-[#3F3125]">
                          {item.voiceName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeDate(item.createdAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{item.charCount}c</span>
                      </div>
                      <div className="mt-2.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPlayHistory(item)}
                          className="inline-flex h-7.5 items-center gap-1 rounded-full border border-[#D4C2AD] bg-[#F3ECE1] px-3 text-[11.5px] font-medium text-[#231A12] hover:bg-[#E2CEB8] cursor-pointer"
                        >
                          <Play className="h-3 w-3 ml-0.5 text-[#7D583F]" />
                          Play
                        </button>
                        <button
                          type="button"
                          onClick={() => onReuseHistory(item)}
                          className="inline-flex h-7.5 items-center rounded-full px-2.5 text-[11.5px] font-medium text-[#5C4A3A] hover:bg-[#E7DAC9] hover:text-[#231A12] cursor-pointer"
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => onDownloadHistory(item)}
                          className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-full text-[#5C4A3A] hover:bg-[#E7DAC9] hover:text-[#231A12] cursor-pointer"
                          aria-label="Download clip"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteHistory(item.id)}
                          className="ml-auto inline-flex h-7.5 w-7.5 items-center justify-center rounded-full text-[#7A6553] hover:bg-[#DFC6C0] hover:text-[#8F2A22] cursor-pointer"
                          aria-label="Delete clip"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
