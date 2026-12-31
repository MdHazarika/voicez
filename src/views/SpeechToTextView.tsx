import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Copy, Download, FileAudio, Loader2, Mic, Square, Upload } from "lucide-react";
import { ApiError, isBackendUnavailable, transcribeAudio } from "../lib/api";
import { downloadBlob, fileToBase64, formatTime } from "../lib/audioStore";

interface SpeechRecognitionResultLike {
  transcript: string;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<{ 0: SpeechRecognitionResultLike; isFinal: boolean }>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechToTextViewProps {
  onSendToTts: (transcript: string) => void;
}

export function SpeechToTextView({ onSendToTts }: SpeechToTextViewProps) {
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [transcript, setTranscript] = useState("");
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const liveTranscriptRef = useRef<string>("");
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      if (timerRef.current) window.clearInterval(timerRef.current);
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore stop errors on unmount
      }
    };
  }, [audioUrl]);

  const setSelectedFile = (file: Blob, name: string) => {
    if (file.size > 15 * 1024 * 1024) {
      setError("Audio file must be smaller than 15 MB.");
      return;
    }
    setError(null);
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioBlob(file);
    setFileName(name);
    setAudioUrl(URL.createObjectURL(file));
  };

  const startLiveRecognition = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = navigator.language || "en-US";
      liveTranscriptRef.current = "";
      rec.onresult = (ev) => {
        let combined = "";
        for (let i = 0; i < ev.results.length; i++) {
          combined += ev.results[i][0]?.transcript || "";
        }
        const clean = combined.trim();
        liveTranscriptRef.current = clean;
        if (clean) setTranscript(clean);
      };
      rec.onerror = () => {
        // Ignore browser dictation errors; recorded audio clip still works
      };
      rec.start();
      recognitionRef.current = rec;
    } catch {
      recognitionRef.current = null;
    }
  };

  const toggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setIsRecording(false);
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        setSelectedFile(blob, "Microphone recording");
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      startLiveRecognition();
      setRecordSeconds(0);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setError("Microphone access denied. Upload an audio file instead.");
    }
  };

  const handleTranscribe = async () => {
    if (!audioBlob) {
      setError("Upload or record an audio clip first.");
      return;
    }
    setError(null);
    if (isBackendUnavailable() || !navigator.onLine) {
      if (liveTranscriptRef.current) {
        setTranscript(liveTranscriptRef.current);
        return;
      }
      setError(
        "File transcription needs the backend server. On this static site, tap Record audio to dictate live with your browser."
      );
      return;
    }
    setIsTranscribing(true);
    try {
      const base64 = await fileToBase64(audioBlob);
      const res = await transcribeAudio({
        audioBase64: base64,
        mimeType: audioBlob.type || "audio/wav",
      });
      setTranscript(res.transcript || "");
    } catch (err) {
      if (err instanceof ApiError && err.fallbackEligible) {
        if (liveTranscriptRef.current) {
          setTranscript(liveTranscriptRef.current);
          return;
        }
        setError(
          "File transcription needs the backend server. Tap Record audio to dictate live right in your browser."
        );
      } else {
        setError(err instanceof Error ? err.message : "Transcription failed.");
      }
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleCopy = async () => {
    if (!transcript) return;
    await navigator.clipboard.writeText(transcript).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadTxt = () => {
    if (!transcript) return;
    const blob = new Blob([transcript], { type: "text/plain;charset=utf-8" });
    downloadBlob(blob, "transcript.txt");
  };

  const wordCount = transcript.trim() ? transcript.trim().split(/\s+/).length : 0;

  return (
    <div className="studio-scroll h-full overflow-x-hidden overflow-y-auto px-4 pt-2 pb-44 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-[920px] space-y-6">
        <div>
          <h1 className="font-display text-[26px] font-semibold tracking-[-0.025em] text-[#231A12]">
            Speech to Text
          </h1>
          <p className="mt-1 text-[13.5px] text-[#5C4A3A]">
            Upload any audio clip or record live to transcribe speech accurately in seconds.
          </p>
        </div>

        {/* Upload / Record dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const f = e.dataTransfer.files?.[0];
            if (f) setSelectedFile(f, f.name);
          }}
          className={`rounded-[28px] border border-dashed p-8 text-center transition-colors shadow-[0_10px_26px_rgba(74,52,32,0.07)] ${
            dragActive
              ? "border-[#9E7559] bg-[#D9C3AA]"
              : "border-[#C2AA8F] bg-[#E2CEB8]"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setSelectedFile(f, f.name);
            }}
          />

          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#D4C2AD] bg-[#F3ECE1]">
            <FileAudio className="h-5 w-5 text-[#231A12]" strokeWidth={1.7} />
          </div>
          <p className="text-[14.5px] font-semibold text-[#231A12]">
            Drop an audio file here, browse, or record live
          </p>
          <p className="mt-1 text-[12.5px] text-[#564333]">MP3, WAV, M4A, OGG, or WebM up to 15 MB</p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-[#D4C2AD] bg-[#FAF6F0] px-5 text-[13px] font-medium text-[#231A12] hover:bg-[#F3ECE1] cursor-pointer whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              Choose file
            </button>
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
                  Record audio
                </>
              )}
            </button>
          </div>

          {audioUrl ? (
            <div className="mx-auto mt-6 max-w-[520px] rounded-2xl border border-[#DFD1BF] bg-[#FAF6F0] p-4 text-left">
              <div className="mb-2 flex items-center justify-between gap-2 text-[12.5px]">
                <span className="truncate font-medium text-[#231A12]">{fileName}</span>
                <span className="font-medium text-[#7D583F] shrink-0">Ready</span>
              </div>
              <audio src={audioUrl} controls className="w-full h-9" />
              <div className="mt-3.5 flex justify-end">
                <button
                  type="button"
                  onClick={handleTranscribe}
                  disabled={isTranscribing}
                  className="espresso-cta inline-flex h-9.5 items-center gap-2 rounded-full px-5 text-[13px] font-medium disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {isTranscribing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Transcribing...
                    </>
                  ) : (
                    "Transcribe audio"
                  )}
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {error ? (
          <div className="rounded-2xl border border-[#C7857B] bg-[#F7E5E2] px-4 py-2.5 text-[13px] text-[#7E241C]">
            {error}
          </div>
        ) : null}

        {/* Transcript Output */}
        <div className="bento-linen rounded-[28px] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2D5C5] px-5 py-3.5">
            <div className="flex items-center gap-2 text-[13px]">
              <span className="font-semibold text-[#231A12]">Transcript</span>
              {wordCount > 0 ? (
                <span className="font-mono text-[12px] text-[#6E5A49] tabular-nums">
                  · {wordCount} words · {transcript.length} chars
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                disabled={!transcript}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#D4C2AD] bg-[#FAF6F0] px-3 text-[12px] font-medium text-[#231A12] hover:bg-[#E2CEB8] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#7D583F]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={handleDownloadTxt}
                disabled={!transcript}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#D4C2AD] bg-[#FAF6F0] px-3 text-[12px] font-medium text-[#231A12] hover:bg-[#E2CEB8] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Export .txt
              </button>
              <button
                type="button"
                onClick={() => onSendToTts(transcript)}
                disabled={!transcript.trim()}
                className="espresso-cta inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-medium disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                Open in TTS
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <textarea
            rows={8}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Your transcribed text will appear here once processed..."
            className="w-full resize-none bg-transparent px-5 py-4 text-[14.5px] leading-[1.7] text-[#231A12] placeholder:text-[#8A7562] focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}
