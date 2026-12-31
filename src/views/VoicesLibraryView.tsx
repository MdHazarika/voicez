import { useMemo, useState } from "react";
import {
  AudioWaveform,
  Check,
  Globe,
  Loader2,
  Mic,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { QUICK_LANGUAGE_FILTERS, VOICE_CATEGORIES } from "../data/voices";
import { VoiceProfile } from "../types/studio";
import { VoiceOrb } from "../components/VoiceOrb";
import { BrandMark } from "../components/BrandMark";

interface VoicesLibraryViewProps {
  voices: VoiceProfile[];
  selectedVoiceId: string;
  previewingVoiceId: string | null;
  charsUsed: number;
  searchOpen: boolean;
  onSelectVoice: (voice: VoiceProfile) => void;
  onPreviewVoice: (voice: VoiceProfile) => void;
  onDeleteVoice: (voiceId: string) => void;
  onOpenVoiceDesign: () => void;
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

function MiniSparkline({
  values,
  id,
}: {
  values: number[];
  id: string;
}) {
  const width = 92;
  const height = 42;
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const span = Math.max(1, max - min);
  const pts = values.map((v, i) => ({
    x: 4 + (i / Math.max(1, values.length - 1)) * (width - 8),
    y: height - 5 - ((v - min) / span) * (height - 12),
  }));
  const linePath = buildSmoothPath(pts);
  const areaPath = `${linePath} L ${pts[pts.length - 1].x} ${height} L ${pts[0].x} ${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-[38px] w-[72px] sm:w-[86px] shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#231A12" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#231A12" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${id})`} />
      <path
        d={linePath}
        fill="none"
        stroke="#231A12"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function VoicesLibraryView({
  voices,
  selectedVoiceId,
  previewingVoiceId,
  charsUsed,
  searchOpen,
  onSelectVoice,
  onPreviewVoice,
  onDeleteVoice,
  onOpenVoiceDesign,
}: VoicesLibraryViewProps) {
  const [tab, setTab] = useState<"explore" | "custom" | "default">("explore");
  const [query, setQuery] = useState("");
  const [languageFilter, setLanguageFilter] = useState<string>("All");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [genderFilter, setGenderFilter] = useState<string>("all");

  const customCount = useMemo(
    () => voices.filter((v) => v.source === "custom").length,
    [voices]
  );

  const availableLanguages = useMemo(() => {
    const set = new Set<string>();
    for (const v of voices) {
      if (v.languageLabel) set.add(v.languageLabel);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [voices]);

  const topLangDistribution = useMemo(() => {
    const preferred = ["English", "Hindi", "Assamese", "Bengali", "Spanish", "French"];
    const counts = new Map<string, number>();
    for (const v of voices) {
      const label = v.languageLabel || "English";
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    return preferred.map((label) => ({
      short: label === "Assamese" ? "Asm" : label.slice(0, 3),
      full: label,
      count: counts.get(label) || 0,
    }));
  }, [voices]);

  const categorySparkValues = useMemo(() => {
    const counts = VOICE_CATEGORIES.slice(0, 6).map(
      (cat) => voices.filter((v) => v.category === cat).length
    );
    return counts.length > 1 ? counts : [2, 5, 4, 8, 6, 9];
  }, [voices]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return voices.filter((v) => {
      if (tab === "custom" && v.source !== "custom") return false;
      if (tab === "default" && v.source !== "default") return false;
      if (categoryFilter !== "all" && v.category !== categoryFilter) return false;
      if (genderFilter !== "all" && v.gender !== genderFilter) return false;
      if (languageFilter !== "All" && (v.languageLabel || "English") !== languageFilter) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        v.accent.toLowerCase().includes(q) ||
        (v.languageLabel || "").toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q)
      );
    });
  }, [voices, tab, categoryFilter, genderFilter, languageFilter, query]);

  // Smooth chart geometry for the signature overview card
  const chartW = 360;
  const chartH = 128;
  const maxLangCount = Math.max(4, ...topLangDistribution.map((d) => d.count));
  const chartPoints = topLangDistribution.map((d, idx) => ({
    x: 24 + (idx / Math.max(1, topLangDistribution.length - 1)) * (chartW - 44),
    y: chartH - 18 - (d.count / maxLangCount) * (chartH - 36),
    label: d.short,
    count: d.count,
  }));
  const chartLine = buildSmoothPath(chartPoints);
  const chartArea = `${chartLine} L ${chartPoints[chartPoints.length - 1].x} ${chartH - 12} L ${chartPoints[0].x} ${chartH - 12} Z`;

  // Progress ring geometry
  const ringR = 54;
  const ringCirc = 2 * Math.PI * ringR;
  const ringProgress = Math.min(1, Math.max(0.18, voices.length / 75));
  const ringOffset = ringCirc * (1 - ringProgress);

  const formattedChars =
    charsUsed >= 1000 ? `${(charsUsed / 1000).toFixed(1)}k` : String(charsUsed);

  return (
    <div className="studio-scroll h-full w-full max-w-full overflow-x-hidden overflow-y-auto px-4 pt-2 pb-44 sm:px-6 lg:px-10">
      <div className="mx-auto w-full min-w-0 max-w-[1040px] space-y-5">
        {/* Signature Warm Bento Overview mirroring reference layout */}
        <section aria-label="Studio overview" className="w-full min-w-0 space-y-4">
          {/* Wide Linen Summary Card: Progress Ring + Smooth Language Distribution Area Chart */}
          <div className="bento-linen grid w-full min-w-0 gap-6 rounded-[28px] p-5 sm:p-7 md:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)] md:items-center">
            <div className="flex min-w-0 items-start gap-4 sm:gap-5">
              <div className="pt-0.5 shrink-0">
                <BrandMark size={28} tone="espresso" />
              </div>
              <div className="flex min-w-0 flex-1 flex-col items-start">
                <h2 className="font-display text-[19px] font-semibold tracking-[-0.02em] text-[#231A12]">
                  Studio Score
                </h2>
                <div className="relative mt-3 flex h-[132px] w-[132px] items-center justify-center">
                  <svg viewBox="0 0 132 132" className="h-full w-full -rotate-90" aria-hidden="true">
                    <circle
                      cx="66"
                      cy="66"
                      r={ringR}
                      fill="none"
                      stroke="#DDD0C0"
                      strokeWidth="11"
                    />
                    <circle
                      cx="66"
                      cy="66"
                      r={ringR}
                      fill="none"
                      stroke="#B58D72"
                      strokeWidth="11"
                      strokeLinecap="round"
                      strokeDasharray={ringCirc}
                      strokeDashoffset={ringOffset}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-display text-[34px] leading-none font-semibold tracking-[-0.03em] text-[#231A12] tabular-nums">
                      {voices.length}
                    </span>
                    <span className="mt-1 text-[12px] font-medium text-[#5C4A3A]">Voices</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right spline area chart */}
            <div className="min-w-0">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <h2 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[#231A12]">
                  Language Depth
                </h2>
                <span className="font-mono text-[11.5px] text-[#6E5A49] tabular-nums">
                  {availableLanguages.length} languages
                </span>
              </div>
              <div className="w-full min-w-0 overflow-hidden">
                <svg
                  viewBox={`0 0 ${chartW} ${chartH + 14}`}
                  className="h-[138px] w-full"
                  role="img"
                  aria-label="Voice counts across top studio languages"
                >
                  <defs>
                    <linearGradient id="langAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#B58D72" stopOpacity="0.48" />
                      <stop offset="100%" stopColor="#B58D72" stopOpacity="0.04" />
                    </linearGradient>
                  </defs>
                  {[0.25, 0.5, 0.75, 1].map((frac) => {
                    const y = chartH - 18 - frac * (chartH - 36);
                    return (
                      <line
                        key={frac}
                        x1="12"
                        x2={chartW - 10}
                        y1={y}
                        y2={y}
                        stroke="#D8C8B4"
                        strokeWidth="1"
                        strokeDasharray="2 3"
                      />
                    );
                  })}
                  <path d={chartArea} fill="url(#langAreaGrad)" />
                  <path
                    d={chartLine}
                    fill="none"
                    stroke="#A67C60"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                  {chartPoints.map((pt) => (
                    <g key={pt.label}>
                      <circle cx={pt.x} cy={pt.y} r="3.5" fill="#F3ECE1" stroke="#8C6449" strokeWidth="2" />
                      <text
                        x={pt.x}
                        y={chartH + 6}
                        textAnchor="middle"
                        className="fill-[#5C4A3A] text-[11px] font-medium"
                      >
                        {pt.label}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            </div>
          </div>

          {/* 4 Earth-Tone Bento Metric Cards: Sandstone, Linen, Warm Clay, Oatmeal */}
          <div className="grid w-full min-w-0 grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {/* Card 1: Sandstone */}
            <button
              type="button"
              onClick={() => {
                setTab("explore");
                setLanguageFilter("All");
              }}
              className="bento-sand flex min-w-0 flex-col justify-between rounded-[24px] p-4 sm:p-5 text-left transition-transform hover:-translate-y-0.5 cursor-pointer"
            >
              <Globe className="h-6 w-6 text-[#231A12]" strokeWidth={1.6} />
              <div className="mt-4">
                <div className="text-[14px] font-medium text-[#231A12]">Languages</div>
                <div className="mt-1 flex items-end justify-between gap-1">
                  <div className="min-w-0">
                    <div className="font-display text-[22px] leading-tight font-semibold text-[#231A12] tabular-nums">
                      {availableLanguages.length}
                    </div>
                    <div className="text-[11.5px] text-[#564333]">Global</div>
                  </div>
                  <MiniSparkline id="sparkSand" values={[2, 4, 3, 6, 4, 8]} />
                </div>
              </div>
            </button>

            {/* Card 2: Linen */}
            <button
              type="button"
              onClick={() => setTab("default")}
              className="bento-linen flex min-w-0 flex-col justify-between rounded-[24px] p-4 sm:p-5 text-left transition-transform hover:-translate-y-0.5 cursor-pointer"
            >
              <Mic className="h-6 w-6 text-[#231A12]" strokeWidth={1.6} />
              <div className="mt-4">
                <div className="text-[14px] font-medium text-[#231A12]">Library</div>
                <div className="mt-1 flex items-end justify-between gap-1">
                  <div className="min-w-0">
                    <div className="font-display text-[22px] leading-tight font-semibold text-[#231A12] tabular-nums">
                      {voices.length}
                    </div>
                    <div className="text-[11.5px] text-[#5C4A3A]">Voices</div>
                  </div>
                  <MiniSparkline id="sparkLinen" values={categorySparkValues} />
                </div>
              </div>
            </button>

            {/* Card 3: Warm Clay */}
            <button
              type="button"
              onClick={() => setTab("custom")}
              className="bento-clay flex min-w-0 flex-col justify-between rounded-[24px] p-4 sm:p-5 text-left transition-transform hover:-translate-y-0.5 cursor-pointer"
            >
              <Sparkles className="h-6 w-6 text-[#231A12]" strokeWidth={1.6} />
              <div className="mt-4">
                <div className="text-[14px] font-medium text-[#231A12]">Custom</div>
                <div className="mt-1 flex items-end justify-between gap-1">
                  <div className="min-w-0">
                    <div className="font-display text-[22px] leading-tight font-semibold text-[#231A12] tabular-nums">
                      {customCount}
                    </div>
                    <div className="text-[11.5px] text-[#3B2A1E]">Created</div>
                  </div>
                  <MiniSparkline
                    id="sparkClay"
                    values={[1, 2, 1.5, Math.max(3, customCount + 2), 2.5, Math.max(4, customCount + 3)]}
                  />
                </div>
              </div>
            </button>

            {/* Card 4: Oatmeal */}
            <button
              type="button"
              onClick={onOpenVoiceDesign}
              className="bento-oat flex min-w-0 flex-col justify-between rounded-[24px] p-4 sm:p-5 text-left transition-transform hover:-translate-y-0.5 cursor-pointer"
            >
              <AudioWaveform className="h-6 w-6 text-[#231A12]" strokeWidth={1.6} />
              <div className="mt-4">
                <div className="text-[14px] font-medium text-[#231A12]">Generated</div>
                <div className="mt-1 flex items-end justify-between gap-1">
                  <div className="min-w-0">
                    <div className="font-display text-[22px] leading-tight font-semibold text-[#231A12] tabular-nums">
                      {formattedChars}
                    </div>
                    <div className="text-[11.5px] text-[#4E3D2E]">Chars</div>
                  </div>
                  <MiniSparkline id="sparkOat" values={[1, 3, 3.2, 5.5, 5.2, 8.2]} />
                </div>
              </div>
            </button>
          </div>
        </section>

        {/* Horizontal language pill strip */}
        <div className="flex w-full min-w-0 max-w-full items-center gap-2 overflow-x-auto pb-1 studio-scroll">
          {QUICK_LANGUAGE_FILTERS.map((lang) => {
            const active = languageFilter === lang;
            return (
              <button
                key={lang}
                type="button"
                onClick={() => setLanguageFilter(lang)}
                className={`h-9 rounded-full px-4 text-[13px] font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-[#231A12] text-[#FAF5EE] shadow-[0_6px_14px_rgba(35,26,18,0.18)]"
                    : "border border-[#DFD1BF] bg-[#F3ECE1] text-[#4F3F31] hover:bg-[#E7DAC9] hover:text-[#231A12]"
                }`}
              >
                {lang === "All" ? "Top picks" : lang}
              </button>
            );
          })}
        </div>

        {/* Heading + compact controls */}
        <div className="flex w-full min-w-0 flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-[-0.025em] text-[#231A12]">
              {tab === "custom"
                ? "My voices"
                : languageFilter === "All"
                  ? "Trending voices"
                  : `${languageFilter} voices`}
            </h1>
            <p className="mt-0.5 text-[13.5px] text-[#635040]">
              {filtered.length} studio {filtered.length === 1 ? "voice" : "voices"} · English, Hindi, Assamese & global languages
            </p>
          </div>

          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
            <div className="flex items-center gap-1 rounded-full border border-[#DFD1BF] bg-[#F3ECE1] p-1">
              {(
                [
                  { id: "explore", label: "Explore" },
                  { id: "custom", label: `Mine${customCount ? ` (${customCount})` : ""}` },
                  { id: "default", label: "Default" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`rounded-full px-3 py-1 text-[12px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    tab === t.id
                      ? "bg-[#231A12] text-[#FAF5EE]"
                      : "text-[#5C4A3A] hover:text-[#231A12]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onOpenVoiceDesign}
              className="espresso-cta inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Create voice
            </button>
          </div>
        </div>

        {/* Search + responsive dropdown filters */}
        <div
          className={`flex w-full min-w-0 flex-col gap-2.5 lg:flex-row lg:items-center ${
            searchOpen ? "flex" : "flex"
          }`}
        >
          <div className="relative w-full min-w-0 lg:flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A6553]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search voices (Rachel, Pranjal, Aarav, Hindi...)"
              className="w-full min-w-0 rounded-full border border-[#DFD1BF] bg-[#F3ECE1] py-2.5 pl-10 pr-4 text-[13px] text-[#231A12] placeholder:text-[#867260] focus:border-[#9E7559] focus:bg-[#FAF6F0] focus:outline-none"
            />
          </div>

          <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:w-auto lg:shrink-0">
            <select
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              className="col-span-2 w-full min-w-0 rounded-full border border-[#DFD1BF] bg-[#F3ECE1] px-3.5 py-2 text-[12.5px] text-[#231A12] focus:border-[#9E7559] focus:outline-none sm:col-span-1 lg:w-auto"
              aria-label="Filter by language"
            >
              <option value="All">All languages ({voices.length})</option>
              {availableLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full min-w-0 rounded-full border border-[#DFD1BF] bg-[#F3ECE1] px-3.5 py-2 text-[12.5px] text-[#231A12] focus:border-[#9E7559] focus:outline-none lg:w-auto"
              aria-label="Filter by category"
            >
              <option value="all">All categories</option>
              {VOICE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value)}
              className="w-full min-w-0 rounded-full border border-[#DFD1BF] bg-[#F3ECE1] px-3.5 py-2 text-[12.5px] text-[#231A12] focus:border-[#9E7559] focus:outline-none lg:w-auto"
              aria-label="Filter by gender"
            >
              <option value="all">All genders</option>
              <option value="Female">Female</option>
              <option value="Male">Male</option>
              <option value="Neutral">Neutral</option>
            </select>
          </div>
        </div>

        {/* Ranked warm linen / sandstone voice cards */}
        {filtered.length === 0 ? (
          <div className="bento-linen rounded-[26px] border-dashed py-16 px-6 text-center">
            <p className="text-[15px] font-semibold text-[#231A12]">
              {tab === "custom" ? "You haven't created a voice yet" : "No voices match your filters"}
            </p>
            <p className="mt-1.5 text-[13px] text-[#635040]">
              {tab === "custom"
                ? "Open Voice Design to craft a voice from a prompt or audio sample."
                : "Try adjusting your search or language selection."}
            </p>
            {tab === "custom" ? (
              <button
                type="button"
                onClick={onOpenVoiceDesign}
                className="espresso-cta mt-5 inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-[13px] font-medium cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Create your first voice
              </button>
            ) : null}
          </div>
        ) : (
          <div className="grid w-full min-w-0 gap-3 md:grid-cols-2">
            {filtered.map((voice, index) => {
              const isSelected = voice.id === selectedVoiceId;
              const isPreviewing = previewingVoiceId === voice.id;
              return (
                <div
                  key={voice.id}
                  className={`group flex w-full min-w-0 items-center gap-2.5 sm:gap-3.5 overflow-hidden rounded-[22px] border px-3 sm:px-4 py-3 sm:py-3.5 transition-all ${
                    isSelected
                      ? "border-[#AE8368] bg-[#E2CEB8] shadow-[0_10px_24px_rgba(74,52,32,0.12)]"
                      : "border-[#E6DACB] bg-[#F3ECE1] shadow-[0_6px_18px_rgba(74,52,32,0.06)] hover:border-[#CDB8A0] hover:bg-[#EFE4D5]"
                  }`}
                >
                  <span className="w-5 shrink-0 text-center font-mono text-[12.5px] sm:text-[13px] text-[#7A6553] tabular-nums">
                    {index + 1}
                  </span>

                  <VoiceOrb
                    gradient={voice.orbGradient}
                    image={voice.orbImage}
                    name={voice.name}
                    size="md"
                  />

                  <button
                    type="button"
                    onClick={() => onSelectVoice(voice)}
                    className="min-w-0 flex-1 overflow-hidden text-left cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate font-display text-[14.5px] sm:text-[15px] font-semibold text-[#231A12]">
                        {voice.name}
                      </span>
                      {voice.source === "custom" ? (
                        <span className="text-[11px] font-semibold text-[#7D583F] shrink-0">· Custom</span>
                      ) : null}
                    </div>
                    <p className="truncate text-[12px] sm:text-[12.5px] text-[#5C4A3A]">
                      {voice.languageLabel || "English"} · {voice.category} · {voice.gender}
                    </p>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPreviewVoice(voice)}
                      disabled={isPreviewing}
                      className="inline-flex h-8.5 w-8.5 sm:h-9 sm:w-9 items-center justify-center rounded-full border border-[#D4C2AD] bg-[#FAF6F0] text-[#231A12] transition-colors hover:bg-[#D9C3AA] disabled:opacity-60 cursor-pointer"
                      aria-label={`Preview ${voice.name}`}
                      title="Preview voice"
                    >
                      {isPreviewing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7D583F]" />
                      ) : (
                        <Play className="h-3.5 w-3.5 ml-0.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectVoice(voice)}
                      className={`inline-flex h-8.5 sm:h-9 items-center justify-center rounded-full px-2.5 sm:px-3 text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        isSelected
                          ? "bg-[#231A12] text-[#FAF5EE]"
                          : "border border-[#D4C2AD] bg-[#FAF6F0] text-[#231A12] hover:bg-[#231A12] hover:text-[#FAF5EE]"
                      }`}
                    >
                      {isSelected ? <Check className="h-3.5 w-3.5" /> : "Use"}
                    </button>

                    {voice.source === "custom" ? (
                      <button
                        type="button"
                        onClick={() => onDeleteVoice(voice.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#7A6553] hover:bg-[#DFC6C0] hover:text-[#8F2A22] cursor-pointer"
                        aria-label={`Delete ${voice.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
