import { Pause, Play, Square } from "lucide-react";
import { LocalTrackState } from "../lib/localSpeech";
import { VoiceOrb } from "./VoiceOrb";

interface LocalSpeechBarProps {
  track: LocalTrackState | null;
  onTogglePause: () => void;
  onStop: () => void;
}

export function LocalSpeechBar({ track, onTogglePause, onStop }: LocalSpeechBarProps) {
  if (!track) return null;

  return (
    <div className="pointer-events-auto mx-auto w-full max-w-[920px] rounded-full border border-[#DFD1BF] bg-[#F3ECE1]/95 px-3 py-2 backdrop-blur-xl shadow-[0_14px_34px_rgba(74,52,32,0.16)]">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 w-[145px] sm:w-[210px] items-center gap-2.5 shrink-0">
          <VoiceOrb gradient={track.orbGradient} name={track.subtitle} size="sm" />
          <div className="min-w-0">
            <div className="truncate text-[12.5px] font-semibold text-[#231A12]">{track.title}</div>
            <div className="truncate text-[11px] text-[#6E5A49]">{track.subtitle}</div>
          </div>
        </div>

        <div className="flex flex-1 min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onTogglePause}
            className="espresso-cta inline-flex h-9 w-9 items-center justify-center rounded-full cursor-pointer shrink-0"
            aria-label={track.isPaused ? "Resume voice" : "Pause voice"}
          >
            {track.isPaused ? (
              <Play className="h-3.5 w-3.5 fill-[#FAF5EE] ml-0.5" />
            ) : (
              <Pause className="h-3.5 w-3.5 fill-[#FAF5EE]" />
            )}
          </button>

          <div className="hidden sm:flex flex-1 items-center gap-2.5">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#D9CBB8]">
              <div
                className="h-full rounded-full bg-[#9E7559] transition-all duration-300"
                style={{ width: `${Math.max(8, Math.round(track.progress * 100))}%` }}
              />
            </div>
            <span className="text-[11px] font-medium text-[#7D583F] whitespace-nowrap">
              Free · Unlimited
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="hidden sm:inline font-mono text-[11px] text-[#5C4A3A] tabular-nums px-1.5">
            {track.speed.toFixed(2)}×
          </span>
          <button
            type="button"
            onClick={onStop}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#D4C2AD] bg-[#FAF6F0] text-[#231A12] hover:bg-[#E2CEB8] cursor-pointer"
            aria-label="Stop playback"
            title="Stop"
          >
            <Square className="h-3 w-3 fill-[#231A12]" />
          </button>
        </div>
      </div>
    </div>
  );
}
