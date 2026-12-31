import { useMemo, useState } from "react";
import { Check, Loader2, Play, Plus, Search, X } from "lucide-react";
import { VoiceProfile } from "../types/studio";
import { VoiceOrb } from "./VoiceOrb";

interface VoicePickerModalProps {
  open: boolean;
  voices: VoiceProfile[];
  selectedVoiceId: string;
  previewingVoiceId: string | null;
  onSelect: (voice: VoiceProfile) => void;
  onPreview: (voice: VoiceProfile) => void;
  onCreateVoice: () => void;
  onClose: () => void;
}

export function VoicePickerModal({
  open,
  voices,
  selectedVoiceId,
  previewingVoiceId,
  onSelect,
  onPreview,
  onCreateVoice,
  onClose,
}: VoicePickerModalProps) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | "custom" | "default">("all");
  const [languageFilter, setLanguageFilter] = useState("All");

  const availableLanguages = useMemo(() => {
    const set = new Set<string>();
    for (const v of voices) {
      if (v.languageLabel) set.add(v.languageLabel);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [voices]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return voices.filter((v) => {
      if (tab === "custom" && v.source !== "custom") return false;
      if (tab === "default" && v.source === "custom") return false;
      if (languageFilter !== "All" && (v.languageLabel || "English") !== languageFilter) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.accent.toLowerCase().includes(q) ||
        (v.languageLabel || "").toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q) ||
        v.gender.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q)
      );
    });
  }, [voices, query, tab, languageFilter]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-[#231A12]/38 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <div className="bento-linen relative z-10 flex max-h-[82vh] w-full max-w-[620px] flex-col overflow-hidden rounded-[28px] shadow-[0_24px_64px_rgba(35,26,18,0.22)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[#E2D5C5] px-5 py-4">
          <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[#231A12]">
            Select a voice
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onCreateVoice();
              }}
              className="espresso-cta inline-flex h-8.5 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-medium cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Create voice
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-full border border-[#D4C2AD] bg-[#FAF6F0] text-[#5C4A3A] hover:text-[#231A12] cursor-pointer"
              aria-label="Close voice picker"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search & filter */}
        <div className="flex flex-col gap-3 border-b border-[#E2D5C5] px-5 py-3.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A6553]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name, Hindi, Assamese, accent..."
                className="w-full rounded-full border border-[#D9CBB8] bg-[#FAF6F0] py-2 pl-10 pr-4 text-[13px] text-[#231A12] placeholder:text-[#8F7B68] focus:border-[#9E7559] focus:outline-none"
              />
            </div>
            <select
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              className="rounded-full border border-[#D9CBB8] bg-[#FAF6F0] px-3.5 py-2 text-[12.5px] text-[#231A12] focus:border-[#9E7559] focus:outline-none shrink-0"
              aria-label="Filter voices by language"
            >
              <option value="All">All languages</option>
              {availableLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "all", label: `All (${voices.length})` },
                { id: "custom", label: "My Voices" },
                { id: "default", label: "Library" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  tab === t.id
                    ? "bg-[#231A12] text-[#FAF5EE]"
                    : "border border-[#D9CBB8] bg-[#FAF6F0] text-[#5C4A3A] hover:text-[#231A12]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Voice list */}
        <div className="studio-scroll flex-1 overflow-y-auto p-3">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-[14px] font-medium text-[#231A12]">
                {tab === "custom" ? "No custom voices yet" : "No voices match your search"}
              </p>
              <p className="mt-1 text-[12.5px] text-[#6E5A49]">
                {tab === "custom"
                  ? "Design your first voice from a prompt or audio sample."
                  : "Try clearing your search filter."}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {filtered.map((voice) => {
                const selected = voice.id === selectedVoiceId;
                const isPreviewing = previewingVoiceId === voice.id;
                return (
                  <div
                    key={voice.id}
                    className={`flex items-center justify-between gap-3 rounded-2xl border px-3 py-2.5 transition-colors ${
                      selected
                        ? "border-[#AE8368] bg-[#E2CEB8]"
                        : "border-transparent hover:border-[#DFD1BF] hover:bg-[#FAF6F0]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(voice);
                        onClose();
                      }}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                    >
                      <VoiceOrb gradient={voice.orbGradient} image={voice.orbImage} name={voice.name} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[13.5px] font-semibold text-[#231A12]">{voice.name}</span>
                          {voice.source === "custom" ? (
                            <span className="text-[11px] font-medium text-[#7D583F]">· Custom</span>
                          ) : null}
                        </div>
                        <div className="truncate text-[12px] text-[#5C4A3A]">
                          {voice.languageLabel || "English"} · {voice.accent} · {voice.gender} · {voice.category}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPreview(voice)}
                        disabled={isPreviewing}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#D4C2AD] bg-[#FAF6F0] text-[#231A12] hover:bg-[#D9C3AA] disabled:opacity-60 cursor-pointer"
                        aria-label={`Preview ${voice.name}`}
                      >
                        {isPreviewing ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7D583F]" />
                        ) : (
                          <Play className="h-3.5 w-3.5 ml-0.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSelect(voice);
                          onClose();
                        }}
                        className={`inline-flex h-8 min-w-[58px] items-center justify-center rounded-full px-3 text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          selected
                            ? "bg-[#231A12] text-[#FAF5EE]"
                            : "border border-[#D4C2AD] bg-[#FAF6F0] text-[#231A12] hover:bg-[#231A12] hover:text-[#FAF5EE]"
                        }`}
                      >
                        {selected ? <Check className="h-3.5 w-3.5" /> : "Use"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
