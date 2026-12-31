import { useState } from "react";
import { ArrowDown, ArrowUp, Loader2, PenLine, Plus, Trash2 } from "lucide-react";
import { AUDIO_TAGS } from "../data/voices";
import {
  ApiError,
  generateDialogueAudio,
  generateScript,
  isBackendUnavailable,
} from "../lib/api";
import { base64ToBlob } from "../lib/audioStore";
import { speakLocalDialogue } from "../lib/localSpeech";
import { DialogueTurn, VoiceProfile } from "../types/studio";
import { VoiceOrb } from "../components/VoiceOrb";

interface StudioDialogueViewProps {
  voices: VoiceProfile[];
  onGenerated: (payload: {
    blob: Blob;
    mimeType: string;
    title: string;
    subtitle: string;
    orbGradient: string;
    text: string;
    charCount: number;
  }) => void;
  onPlayLocalDialogue?: (payload: {
    segments: Array<{ text: string; language?: string; gender?: string }>;
    title: string;
    subtitle: string;
    orbGradient: string;
    text: string;
    charCount: number;
  }) => void;
}

export function StudioDialogueView({
  voices,
  onGenerated,
  onPlayLocalDialogue,
}: StudioDialogueViewProps) {
  const firstVoice = voices[0]?.id || "rachel";
  const secondVoice = voices[1]?.id || voices[0]?.id || "adam";

  const [turns, setTurns] = useState<DialogueTurn[]>([
    {
      id: "turn_1",
      voiceId: firstVoice,
      direction: "Warm, upbeat host",
      text: "Welcome back! <breath> Today we're talking about what makes a synthetic voice feel unmistakably human.",
    },
    {
      id: "turn_2",
      voiceId: secondVoice,
      direction: "Curious, thoughtful co-host",
      text: "Honestly, |yeah| it's the tiny things—a breath before a big idea, or a smile you can actually hear. <laugh>",
    },
  ]);

  const [topic, setTopic] = useState("");
  const [isWriting, setIsWriting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const voiceById = (id: string) => voices.find((v) => v.id === id) || voices[0];
  const totalChars = turns.reduce((sum, t) => sum + t.text.length, 0);

  const updateTurn = (id: string, patch: Partial<DialogueTurn>) => {
    setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const addTurn = () => {
    const lastVoiceId = turns[turns.length - 1]?.voiceId;
    const altVoice = voices.find((v) => v.id !== lastVoiceId) || voices[0];
    setTurns((prev) => [
      ...prev,
      {
        id: `turn_${Date.now()}`,
        voiceId: altVoice.id,
        direction: "Natural conversation",
        text: "",
      },
    ]);
  };

  const moveTurn = (index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= turns.length) return;
    setTurns((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const removeTurn = (id: string) => {
    if (turns.length <= 1) return;
    setTurns((prev) => prev.filter((t) => t.id !== id));
  };

  const applyLocalDialogueDraft = () => {
    const speakerA = voiceById(turns[0]?.voiceId || firstVoice).id;
    const speakerB = voiceById(
      turns.find((t) => t.voiceId !== speakerA)?.voiceId || secondVoice
    ).id;
    const subject = topic.trim() || "what makes a story unforgettable";
    const stamp = Date.now();
    setTurns([
      {
        id: `turn_${stamp}_0`,
        voiceId: speakerA,
        direction: "Warm, upbeat host",
        text: `Welcome back everyone. Today we're diving into ${subject} and why it matters right now.`,
      },
      {
        id: `turn_${stamp}_1`,
        voiceId: speakerB,
        direction: "Curious, thoughtful co-host",
        text: `I'm glad we're talking about this. Most people overlook the subtle pacing and emotion behind it.`,
      },
      {
        id: `turn_${stamp}_2`,
        voiceId: speakerA,
        direction: "Engaged, encouraging",
        text: `Exactly! When the tone feels natural and relaxed, listeners stay connected from the very first line.`,
      },
      {
        id: `turn_${stamp}_3`,
        voiceId: speakerB,
        direction: "Smiling, wrapping up",
        text: `Couldn't agree more. Let's keep it honest, clear, and fun every single episode.`,
      },
    ]);
  };

  const handleAutoWrite = async () => {
    setIsWriting(true);
    setError(null);
    try {
      if (isBackendUnavailable() || !navigator.onLine) {
        applyLocalDialogueDraft();
        return;
      }
      const res = await generateScript({
        mode: "dialogue",
        topic: topic.trim() || "designing expressive human voices for podcasts and film",
      });
      if (Array.isArray(res.lines) && res.lines.length > 0) {
        const speakerA = voiceById(turns[0]?.voiceId || firstVoice).id;
        const speakerB = voiceById(
          turns.find((t) => t.voiceId !== speakerA)?.voiceId || secondVoice
        ).id;
        setTurns(
          res.lines.map((line, idx) => ({
            id: `turn_${Date.now()}_${idx}`,
            voiceId: line.speakerIndex === 1 ? speakerB : speakerA,
            direction: line.direction || "Natural conversation",
            text: line.text || "",
          }))
        );
      } else {
        applyLocalDialogueDraft();
      }
    } catch {
      applyLocalDialogueDraft();
    } finally {
      setIsWriting(false);
    }
  };

  const playDialogueLocally = (nonEmpty: DialogueTurn[]) => {
    const segments = nonEmpty.map((t) => {
      const v = voiceById(t.voiceId);
      return {
        text: t.text.trim(),
        language: v.language || "en-US",
        gender: v.gender,
      };
    });
    const uniqueNames = Array.from(new Set(nonEmpty.map((t) => voiceById(t.voiceId).name)));
    const title = `Dialogue · ${uniqueNames.slice(0, 2).join(" & ")}${uniqueNames.length > 2 ? ` +${uniqueNames.length - 2}` : ""}`;
    const subtitle = `${uniqueNames.length} speakers · Free`;
    if (onPlayLocalDialogue) {
      onPlayLocalDialogue({
        segments,
        title,
        subtitle,
        orbGradient: voiceById(nonEmpty[0].voiceId).orbGradient,
        text: nonEmpty.map((t) => `${voiceById(t.voiceId).name}: ${t.text.trim()}`).join("\n"),
        charCount: totalChars,
      });
    } else {
      speakLocalDialogue(segments, {});
    }
  };

  const handleGenerate = async () => {
    const nonEmpty = turns.filter((t) => t.text.trim().length > 0);
    if (nonEmpty.length === 0) {
      setError("Add dialogue text to at least one turn.");
      return;
    }
    setError(null);

    if (isBackendUnavailable() || !navigator.onLine) {
      playDialogueLocally(nonEmpty);
      return;
    }

    setIsGenerating(true);
    try {
      const payload = nonEmpty.map((t) => {
        const v = voiceById(t.voiceId);
        return {
          speakerName: v.name,
          baseVoice: v.baseVoice,
          style: [v.stylePrompt, t.direction].filter(Boolean).join(". "),
          text: t.text.trim(),
        };
      });
      const res = await generateDialogueAudio(payload);
      const blob = base64ToBlob(res.audioBase64, res.mimeType || "audio/wav");
      const uniqueNames = Array.from(new Set(payload.map((p) => p.speakerName)));
      onGenerated({
        blob,
        mimeType: res.mimeType || "audio/wav",
        title: `Dialogue · ${uniqueNames.slice(0, 2).join(" & ")}${uniqueNames.length > 2 ? ` +${uniqueNames.length - 2}` : ""}`,
        subtitle: `${res.speakerCount} speakers · ${res.turnCount} turns`,
        orbGradient: voiceById(nonEmpty[0].voiceId).orbGradient,
        text: payload.map((p) => `${p.speakerName}: ${p.text}`).join("\n"),
        charCount: totalChars,
      });
    } catch (err) {
      if (err instanceof ApiError && err.fallbackEligible) {
        setError(null);
        playDialogueLocally(nonEmpty);
      } else {
        setError(err instanceof Error ? err.message : "Failed to generate dialogue audio.");
      }
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="studio-scroll h-full overflow-x-hidden overflow-y-auto px-4 pt-2 pb-44 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-[920px] space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-[26px] font-semibold tracking-[-0.025em] text-[#231A12]">
              Studio dialogue
            </h1>
            <p className="mt-1 text-[13.5px] text-[#5C4A3A]">
              Direct multi-speaker podcasts and screenplays across default and custom voices.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating || totalChars === 0}
            className="espresso-cta inline-flex h-10 items-center justify-center gap-2 rounded-full px-5 text-[13.5px] font-medium disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Rendering...
              </>
            ) : (
              "Generate dialogue"
            )}
          </button>
        </div>

        {/* Script draft bar */}
        <div className="bento-sand flex flex-col gap-2.5 rounded-[24px] p-2 sm:flex-row sm:items-center sm:rounded-full">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Topic to auto-write a 2-speaker script..."
            className="flex-1 bg-transparent px-4 py-1.5 text-[13.5px] text-[#231A12] placeholder:text-[#6B5745] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAutoWrite}
            disabled={isWriting}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[#D4C2AD] bg-[#FAF6F0] px-4 text-[12.5px] font-medium text-[#231A12] hover:bg-[#F3ECE1] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            {isWriting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7D583F]" />
            ) : (
              <PenLine className="h-3.5 w-3.5 text-[#7D583F]" />
            )}
            {isWriting ? "Drafting..." : "Draft script"}
          </button>
        </div>

        {error ? (
          <div className="rounded-2xl border border-[#C7857B] bg-[#F7E5E2] px-4 py-2.5 text-[13px] text-[#7E241C]">
            {error}
          </div>
        ) : null}

        {/* Alternating linen / oatmeal turn cards */}
        <div className="space-y-3.5">
          {turns.map((turn, idx) => {
            const speaker = voiceById(turn.voiceId);
            const surfaceClass = idx % 2 === 0 ? "bento-linen" : "bento-oat";
            return (
              <div
                key={turn.id}
                className={`${surfaceClass} rounded-[26px] p-4 sm:p-5 space-y-3`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <VoiceOrb
                      gradient={speaker.orbGradient}
                      image={speaker.orbImage}
                      name={speaker.name}
                      size="sm"
                    />
                    <select
                      value={turn.voiceId}
                      onChange={(e) => updateTurn(turn.id, { voiceId: e.target.value })}
                      className="rounded-full border border-[#D4C2AD] bg-[#FAF6F0] px-3 py-1.5 text-[12.5px] font-medium text-[#231A12] focus:border-[#9E7559] focus:outline-none"
                      aria-label={`Speaker for line ${idx + 1}`}
                    >
                      {voices.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} {v.source === "custom" ? "(Custom)" : `· ${v.languageLabel || v.accent}`}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={turn.direction}
                      onChange={(e) => updateTurn(turn.id, { direction: e.target.value })}
                      placeholder="Acting note"
                      className="w-[170px] sm:w-[200px] rounded-full border border-[#D4C2AD] bg-[#FAF6F0] px-3 py-1.5 text-[12px] text-[#3F3125] placeholder:text-[#8A7562] focus:border-[#9E7559] focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveTurn(idx, -1)}
                      disabled={idx === 0}
                      className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-full text-[#5C4A3A] hover:bg-[#FAF6F0]/70 hover:text-[#231A12] disabled:opacity-30 cursor-pointer"
                      aria-label="Move turn up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveTurn(idx, 1)}
                      disabled={idx === turns.length - 1}
                      className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-full text-[#5C4A3A] hover:bg-[#FAF6F0]/70 hover:text-[#231A12] disabled:opacity-30 cursor-pointer"
                      aria-label="Move turn down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeTurn(turn.id)}
                      disabled={turns.length <= 1}
                      className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-full text-[#7A6553] hover:bg-[#DFC6C0] hover:text-[#8F2A22] disabled:opacity-30 cursor-pointer"
                      aria-label="Remove turn"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={turn.text}
                  onChange={(e) => updateTurn(turn.id, { text: e.target.value })}
                  placeholder={`What does ${speaker.name} say?`}
                  className="w-full resize-none rounded-2xl border border-[#D4C2AD]/80 bg-[#FAF6F0] px-4 py-3 text-[14px] leading-relaxed text-[#231A12] placeholder:text-[#8A7562] focus:border-[#9E7559] focus:outline-none"
                />

                <div className="flex flex-wrap items-center gap-1.5">
                  {AUDIO_TAGS.map((tag) => (
                    <button
                      key={tag.tag}
                      type="button"
                      onClick={() =>
                        updateTurn(turn.id, {
                          text: `${turn.text}${turn.text && !turn.text.endsWith(" ") ? " " : ""}${tag.tag} `,
                        })
                      }
                      className="rounded-full border border-[#D4C2AD] bg-[#FAF6F0] px-2.5 py-0.5 font-mono text-[11px] text-[#4E3E30] hover:bg-[#231A12] hover:text-[#FAF5EE] cursor-pointer"
                    >
                      {tag.tag}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={addTurn}
            className="inline-flex h-9.5 items-center gap-1.5 rounded-full border border-[#D4C2AD] bg-[#F3ECE1] px-4 text-[13px] font-medium text-[#231A12] hover:bg-[#E2CEB8] cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4 text-[#7D583F]" />
            Add turn
          </button>
          <span className="font-mono text-[12px] text-[#5C4A3A] tabular-nums">
            {turns.length} {turns.length === 1 ? "turn" : "turns"} · {totalChars.toLocaleString()} chars
          </span>
        </div>
      </div>
    </div>
  );
}
