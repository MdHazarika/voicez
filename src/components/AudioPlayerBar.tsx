import { useEffect, useRef, useState } from "react";
import { Download, Pause, Play, RotateCcw, RotateCw, X } from "lucide-react";
import { ActiveTrack } from "../types/studio";
import { downloadBlob, extractWaveformPeaks, formatTime, sanitizeFilename } from "../lib/audioStore";
import { VoiceOrb } from "./VoiceOrb";

interface AudioPlayerBarProps {
  track: ActiveTrack | null;
  autoPlaySignal: number;
  onClose: () => void;
  onPlayingChange?: (playing: boolean) => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

export function AudioPlayerBar({ track, autoPlaySignal, onClose, onPlayingChange }: AudioPlayerBarProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [peaks, setPeaks] = useState<number[]>(() =>
    Array.from({ length: 56 }, (_, i) => 0.22 + 0.55 * Math.abs(Math.sin(i * 0.38)))
  );

  useEffect(() => {
    let cancelled = false;
    if (!track) return;
    extractWaveformPeaks(track.blob, 56).then((p) => {
      if (!cancelled) setPeaks(p);
    });
    return () => {
      cancelled = true;
    };
  }, [track]);

  useEffect(() => {
    if (!track) return;
    const nextRate = track.playbackRate && track.playbackRate >= 0.7 && track.playbackRate <= 2 ? track.playbackRate : 1;
    setPlaybackRate(nextRate);
    setCurrentTime(0);
    setDuration(0);
  }, [track?.id]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !track) return;
    audio.playbackRate = playbackRate;
  }, [playbackRate, track]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !track || autoPlaySignal === 0) return;
    audio.currentTime = 0;
    audio.playbackRate = track.playbackRate && track.playbackRate >= 0.7 && track.playbackRate <= 2 ? track.playbackRate : 1;
    audio.play().catch(() => undefined);
  }, [autoPlaySignal, track?.id]);

  useEffect(() => {
    onPlayingChange?.(isPlaying);
  }, [isPlaying, onPlayingChange]);

  if (!track) return null;

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play().catch(() => undefined);
    } else {
      audio.pause();
    }
  };

  const skip = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = Math.max(0, Math.min(audio.duration || 0, audio.currentTime + delta));
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate);
    setPlaybackRate(SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length]);
  };

  const handleSeek = (ratio: number) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    audio.currentTime = Math.max(0, Math.min(duration, ratio * duration));
    setCurrentTime(audio.currentTime);
  };

  const handleDownload = () => {
    const ext = track.mimeType.includes("mpeg") ? "mp3" : "wav";
    downloadBlob(track.blob, `${sanitizeFilename(track.title)}.${ext}`);
  };

  return (
    <div className="pointer-events-auto mx-auto w-full max-w-[920px] rounded-full border border-[#DFD1BF] bg-[#F3ECE1]/95 px-3 py-2 backdrop-blur-xl shadow-[0_14px_34px_rgba(74,52,32,0.16)]">
      <audio
        ref={audioRef}
        src={track.url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0);
          e.currentTarget.playbackRate = playbackRate;
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(duration);
        }}
      />

      <div className="flex items-center gap-3">
        {/* Track meta */}
        <div className="flex min-w-0 w-[135px] sm:w-[190px] items-center gap-2.5 shrink-0">
          <VoiceOrb gradient={track.orbGradient} name={track.subtitle} size="sm" />
          <div className="min-w-0">
            <div className="truncate text-[12.5px] font-semibold text-[#231A12]">{track.title}</div>
            <div className="truncate text-[11px] text-[#6E5A49]">{track.subtitle}</div>
          </div>
        </div>

        {/* Transport & waveform */}
        <div className="flex flex-1 min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => skip(-10)}
            className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-full text-[#5C4A3A] hover:bg-[#E7DAC9] hover:text-[#231A12] cursor-pointer shrink-0"
            aria-label="Skip back 10 seconds"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            className="espresso-cta inline-flex h-9 w-9 items-center justify-center rounded-full cursor-pointer shrink-0"
            aria-label={isPlaying ? "Pause audio" : "Play audio"}
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5 fill-[#FAF5EE]" /> : <Play className="h-3.5 w-3.5 fill-[#FAF5EE] ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={() => skip(10)}
            className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-full text-[#5C4A3A] hover:bg-[#E7DAC9] hover:text-[#231A12] cursor-pointer shrink-0"
            aria-label="Skip forward 10 seconds"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>

          <div className="hidden md:flex flex-1 items-center gap-2.5 pl-1">
            <span className="font-mono text-[11px] text-[#6E5A49] tabular-nums w-8 text-right">
              {formatTime(currentTime)}
            </span>
            <div
              className="relative flex flex-1 h-7 items-center gap-[2px] cursor-pointer group"
              role="slider"
              aria-label="Seek audio position"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(currentTime)}
              tabIndex={0}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                handleSeek((e.clientX - rect.left) / rect.width);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") skip(3);
                if (e.key === "ArrowLeft") skip(-3);
              }}
            >
              {peaks.map((peak, i) => {
                const ratio = i / Math.max(1, peaks.length - 1);
                const filled = ratio <= progress;
                return (
                  <span
                    key={i}
                    className={`flex-1 rounded-full transition-colors duration-100 ${
                      filled ? "bg-[#9E7559]" : "bg-[#D9CBB8] group-hover:bg-[#C3AE94]"
                    }`}
                    style={{ height: `${Math.max(16, Math.round(peak * 100))}%` }}
                  />
                );
              })}
            </div>
            <span className="font-mono text-[11px] text-[#6E5A49] tabular-nums w-8">
              {formatTime(duration)}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={cycleSpeed}
            className="hidden sm:inline-flex h-8 min-w-[40px] items-center justify-center rounded-full px-2 font-mono text-[11px] font-medium text-[#5C4A3A] tabular-nums hover:bg-[#E7DAC9] hover:text-[#231A12] cursor-pointer"
            title="Playback speed"
          >
            {playbackRate}×
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#D4C2AD] bg-[#FAF6F0] text-[#231A12] hover:bg-[#E2CEB8] cursor-pointer"
            title="Download WAV"
            aria-label="Download audio"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#7A6553] hover:bg-[#E7DAC9] hover:text-[#231A12] cursor-pointer"
            aria-label="Close player"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
