import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Menu, X } from "lucide-react";
import { BUILT_IN_VOICES, DEFAULT_TTS_SETTINGS, SAMPLE_SCRIPTS } from "./data/voices";
import { ApiError, generateTtsAudio, isBackendUnavailable, probeBackendHealth } from "./lib/api";
import {
  LocalSpeakController,
  LocalTrackState,
  speakLocalDialogue,
  speakLocalText,
  stopAllLocalSpeech,
} from "./lib/localSpeech";
import {
  addCharsUsed,
  base64ToBlob,
  deleteAudioBlob,
  downloadBlob,
  loadAudioBlob,
  loadCharsUsed,
  loadCustomVoices,
  loadHistoryMeta,
  sanitizeFilename,
  saveAudioBlob,
  saveCustomVoices,
  saveHistoryMeta,
} from "./lib/audioStore";
import {
  getAndroidBrowserIntentUrl,
  getInstallUrl,
  useOnlineStatus,
  usePWAInstall,
} from "./lib/pwaInstall";
import { ActiveTrack, HistoryItem, StudioView, TtsSettings, VoiceProfile } from "./types/studio";
import { Sidebar } from "./components/Sidebar";
import { FloatingDock } from "./components/FloatingDock";
import { AudioPlayerBar } from "./components/AudioPlayerBar";
import { LocalSpeechBar } from "./components/LocalSpeechBar";
import { VoicePickerModal } from "./components/VoicePickerModal";
import { InstallAppButton } from "./components/InstallAppButton";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { TextToSpeechView } from "./views/TextToSpeechView";
import { VoiceDesignView } from "./views/VoiceDesignView";
import { VoicesLibraryView } from "./views/VoicesLibraryView";
import { StudioDialogueView } from "./views/StudioDialogueView";
import { SpeechToTextView } from "./views/SpeechToTextView";

const VIEW_TITLES: Record<StudioView, string> = {
  voices: "Explore",
  tts: "Text to Speech",
  "voice-design": "Create Voice",
  studio: "Dialogue",
  stt: "Transcribe",
};

export default function App() {
  const [activeView, setActiveView] = useState<StudioView>("voices");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const pwa = usePWAInstall();
  const isOnline = useOnlineStatus();

  const [customVoices, setCustomVoices] = useState<VoiceProfile[]>(() => loadCustomVoices());
  const allVoices = useMemo(() => [...customVoices, ...BUILT_IN_VOICES], [customVoices]);

  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(() => {
    const custom = loadCustomVoices();
    return custom[0]?.id || BUILT_IN_VOICES[0].id;
  });

  const selectedVoice = useMemo(
    () => allVoices.find((v) => v.id === selectedVoiceId) || allVoices[0],
    [allVoices, selectedVoiceId]
  );

  const [ttsText, setTtsText] = useState<string>(SAMPLE_SCRIPTS[0].text);
  const [ttsSettings, setTtsSettings] = useState<TtsSettings>({ ...DEFAULT_TTS_SETTINGS });
  const [isGeneratingTts, setIsGeneratingTts] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);

  const [history, setHistory] = useState<HistoryItem[]>(() => loadHistoryMeta());
  const [charsUsed, setCharsUsed] = useState<number>(() => loadCharsUsed());

  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [activeTrack, setActiveTrack] = useState<ActiveTrack | null>(null);
  const [localTrack, setLocalTrack] = useState<LocalTrackState | null>(null);
  const [autoPlaySignal, setAutoPlaySignal] = useState(0);
  const activeUrlRef = useRef<string | null>(null);
  const localControllerRef = useRef<LocalSpeakController | null>(null);
  const previewBlobCacheRef = useRef<Map<string, { blob: Blob; mimeType: string }>>(new Map());

  useEffect(() => {
    void probeBackendHealth();
    return () => {
      if (activeUrlRef.current) URL.revokeObjectURL(activeUrlRef.current);
      stopAllLocalSpeech();
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3000);
  };

  const playLocalVoice = (
    text: string,
    voice: VoiceProfile,
    title: string,
    subtitle: string,
    speed: number,
    exaggeration: number
  ) => {
    setActiveTrack(null);
    const id = `local_${Date.now()}`;
    const controller = speakLocalText({
      text,
      language: voice.language || ttsSettings.language || "en-US",
      gender: voice.gender,
      voiceName: voice.name,
      speed,
      exaggeration,
      onStart: () => {
        setLocalTrack({
          id,
          title,
          subtitle,
          orbGradient: voice.orbGradient,
          isPlaying: true,
          isPaused: false,
          progress: 0.08,
          speed,
        });
      },
      onProgress: (ratio) => {
        setLocalTrack((curr) =>
          curr && curr.id === id ? { ...curr, progress: Math.max(0.08, ratio) } : curr
        );
      },
      onEnd: () => {
        setLocalTrack((curr) => (curr && curr.id === id ? null : curr));
      },
      onError: (msg) => {
        setLocalTrack(null);
        showToast(msg);
      },
    });
    localControllerRef.current = controller;
  };

  const playBlob = (
    id: string,
    blob: Blob,
    mimeType: string,
    title: string,
    subtitle: string,
    orbGradient: string,
    playbackRate = 1
  ) => {
    stopAllLocalSpeech();
    setLocalTrack(null);
    if (activeUrlRef.current) URL.revokeObjectURL(activeUrlRef.current);
    const url = URL.createObjectURL(blob);
    activeUrlRef.current = url;
    setActiveTrack({ id, title, subtitle, orbGradient, url, mimeType, blob, playbackRate });
    setAutoPlaySignal((n) => n + 1);
  };

  const handleSelectVoice = (voice: VoiceProfile) => {
    setSelectedVoiceId(voice.id);
    if (voice.language) {
      setTtsSettings((prev) => ({ ...prev, language: voice.language! }));
    }
  };

  const handleGenerateTts = async () => {
    if (!ttsText.trim() || isGeneratingTts) return;
    setTtsError(null);

    const trimmed = ttsText.trim();
    const snippetTitle = trimmed.slice(0, 38) + (trimmed.length > 38 ? "…" : "");

    // Free Unlimited device voice mode (zero API quota, zero credits, works offline & on static hosts)
    if (ttsSettings.model === "local-free" || !navigator.onLine || isBackendUnavailable()) {
      const nextCount = addCharsUsed(trimmed.length);
      setCharsUsed(nextCount);
      const localItem: HistoryItem = {
        id: `local_${Date.now()}`,
        text: trimmed,
        voiceId: selectedVoice.id,
        voiceName: selectedVoice.name,
        voiceOrb: selectedVoice.orbGradient,
        model: "local-free",
        language: ttsSettings.language,
        charCount: trimmed.length,
        createdAt: Date.now(),
        mimeType: "local/speech",
        type: "tts",
      };
      const nextHistory = [localItem, ...history].slice(0, 60);
      setHistory(nextHistory);
      saveHistoryMeta(nextHistory);
      playLocalVoice(
        trimmed,
        selectedVoice,
        snippetTitle,
        `${selectedVoice.name} · Free`,
        ttsSettings.speed,
        ttsSettings.exaggeration
      );
      if (!navigator.onLine && ttsSettings.model !== "local-free") {
        showToast("Offline — playing free unlimited voice");
      }
      return;
    }

    setIsGeneratingTts(true);
    try {
      const res = await generateTtsAudio({
        text: trimmed,
        voice: selectedVoice.baseVoice,
        model: ttsSettings.model,
        language: ttsSettings.language,
        baseStyle: selectedVoice.stylePrompt,
        customStyle: ttsSettings.customStyle,
        stability: ttsSettings.stability,
        similarity: ttsSettings.similarity,
        exaggeration: ttsSettings.exaggeration,
        speed: ttsSettings.speed,
      });

      const blob = base64ToBlob(res.audioBase64, res.mimeType || "audio/wav");
      const id = `clip_${Date.now()}`;
      await saveAudioBlob(id, blob);

      const newItem: HistoryItem = {
        id,
        text: trimmed,
        voiceId: selectedVoice.id,
        voiceName: selectedVoice.name,
        voiceOrb: selectedVoice.orbGradient,
        model: res.model,
        language: ttsSettings.language,
        charCount: trimmed.length,
        createdAt: Date.now(),
        mimeType: res.mimeType || "audio/wav",
        type: "tts",
      };

      const nextHistory = [newItem, ...history].slice(0, 60);
      setHistory(nextHistory);
      saveHistoryMeta(nextHistory);
      setCharsUsed(addCharsUsed(newItem.charCount));

      playBlob(
        id,
        blob,
        newItem.mimeType,
        snippetTitle,
        selectedVoice.name,
        selectedVoice.orbGradient,
        ttsSettings.speed
      );
    } catch (err) {
      if (err instanceof ApiError && err.fallbackEligible) {
        setTtsError(null);
        setCharsUsed(addCharsUsed(trimmed.length));
        const fallbackItem: HistoryItem = {
          id: `local_${Date.now()}`,
          text: trimmed,
          voiceId: selectedVoice.id,
          voiceName: selectedVoice.name,
          voiceOrb: selectedVoice.orbGradient,
          model: "local-free",
          language: ttsSettings.language,
          charCount: trimmed.length,
          createdAt: Date.now(),
          mimeType: "local/speech",
          type: "tts",
        };
        const nextHistory = [fallbackItem, ...history].slice(0, 60);
        setHistory(nextHistory);
        saveHistoryMeta(nextHistory);
        playLocalVoice(
          trimmed,
          selectedVoice,
          snippetTitle,
          `${selectedVoice.name} · Free`,
          ttsSettings.speed,
          ttsSettings.exaggeration
        );
        showToast(
          err.status === 429
            ? "Cloud limit hit — playing free unlimited voice"
            : "Playing with Voicez Free on your device"
        );
      } else {
        setTtsError(err instanceof Error ? err.message : "Speech generation failed.");
      }
    } finally {
      setIsGeneratingTts(false);
    }
  };

  const handlePreviewVoice = async (voice: VoiceProfile) => {
    const sample =
      voice.sampleText ||
      `Hello, I'm ${voice.name}. This is a preview of my voice ready for your next project.`;

    if (ttsSettings.model === "local-free" || !navigator.onLine || isBackendUnavailable()) {
      playLocalVoice(
        sample,
        voice,
        `${voice.name} preview`,
        `${voice.languageLabel || "English"} · Free`,
        1,
        20
      );
      return;
    }

    setPreviewingVoiceId(voice.id);
    try {
      const cached = previewBlobCacheRef.current.get(voice.id);
      if (cached) {
        playBlob(
          `preview_${voice.id}_${Date.now()}`,
          cached.blob,
          cached.mimeType,
          `${voice.name} preview`,
          `${voice.languageLabel || "English"} · ${voice.category}`,
          voice.orbGradient,
          1
        );
        return;
      }

      const res = await generateTtsAudio({
        text: sample,
        voice: voice.baseVoice,
        model: "gemini-3.8-flash-tts",
        language: voice.language || "en-US",
        baseStyle: voice.stylePrompt,
        customStyle: "",
        stability: 55,
        similarity: 75,
        exaggeration: 20,
        speed: 1,
      });

      const blob = base64ToBlob(res.audioBase64, res.mimeType || "audio/wav");
      previewBlobCacheRef.current.set(voice.id, { blob, mimeType: res.mimeType || "audio/wav" });
      playBlob(
        `preview_${voice.id}_${Date.now()}`,
        blob,
        res.mimeType || "audio/wav",
        `${voice.name} preview`,
        `${voice.languageLabel || "English"} · ${voice.category}`,
        voice.orbGradient,
        1
      );
    } catch (err) {
      if (err instanceof ApiError && err.fallbackEligible) {
        playLocalVoice(
          sample,
          voice,
          `${voice.name} preview`,
          `${voice.languageLabel || "English"} · Free`,
          1,
          20
        );
        showToast(
          err.status === 429
            ? "Cloud limit hit — playing free preview"
            : "Playing Voicez Free (device voice)"
        );
      } else {
        showToast(err instanceof Error ? err.message : "Unable to preview voice.");
      }
    } finally {
      setPreviewingVoiceId(null);
    }
  };

  const handleSaveCustomVoice = (voice: VoiceProfile, useImmediately: boolean) => {
    const next = [voice, ...customVoices];
    setCustomVoices(next);
    saveCustomVoices(next);
    if (useImmediately) {
      handleSelectVoice(voice);
      setActiveView("tts");
      showToast(`"${voice.name}" saved and selected`);
    } else {
      setActiveView("voices");
      showToast(`"${voice.name}" saved to My Voices`);
    }
  };

  const handleDeleteCustomVoice = (voiceId: string) => {
    const target = customVoices.find((v) => v.id === voiceId);
    const next = customVoices.filter((v) => v.id !== voiceId);
    setCustomVoices(next);
    saveCustomVoices(next);
    previewBlobCacheRef.current.delete(voiceId);
    if (selectedVoiceId === voiceId) {
      setSelectedVoiceId(BUILT_IN_VOICES[0].id);
    }
    if (target) showToast(`Removed "${target.name}"`);
  };

  const handlePlayHistory = async (item: HistoryItem) => {
    if (item.mimeType === "local/speech") {
      const matchedVoice = allVoices.find((v) => v.id === item.voiceId) || selectedVoice;
      const snippetTitle = item.text.slice(0, 38) + (item.text.length > 38 ? "…" : "");
      playLocalVoice(item.text, matchedVoice, snippetTitle, `${item.voiceName} · Free`, 1, 20);
      return;
    }
    const blob = await loadAudioBlob(item.id);
    if (!blob) {
      const matchedVoice = allVoices.find((v) => v.id === item.voiceId) || selectedVoice;
      const snippetTitle = item.text.slice(0, 38) + (item.text.length > 38 ? "…" : "");
      playLocalVoice(item.text, matchedVoice, snippetTitle, `${item.voiceName} · Free`, 1, 20);
      showToast("Playing free device voice replay");
      return;
    }
    const snippetTitle = item.text.slice(0, 38) + (item.text.length > 38 ? "…" : "");
    playBlob(item.id, blob, item.mimeType, snippetTitle, item.voiceName, item.voiceOrb, 1);
  };

  const handleDownloadHistory = async (item: HistoryItem) => {
    if (item.mimeType === "local/speech") {
      showToast("Free device voice plays live. Pick Multilingual/Flash to export WAV.");
      return;
    }
    const blob = await loadAudioBlob(item.id);
    if (!blob) {
      showToast("Audio clip is no longer cached locally.");
      return;
    }
    downloadBlob(blob, `${sanitizeFilename(item.voiceName)}-${sanitizeFilename(item.text)}.wav`);
  };

  const handleDeleteHistory = async (id: string) => {
    await deleteAudioBlob(id);
    const next = history.filter((h) => h.id !== id);
    setHistory(next);
    saveHistoryMeta(next);
    if (activeTrack?.id === id) setActiveTrack(null);
  };

  const handleDialogueGenerated = async (payload: {
    blob: Blob;
    mimeType: string;
    title: string;
    subtitle: string;
    orbGradient: string;
    text: string;
    charCount: number;
  }) => {
    const id = `dlg_${Date.now()}`;
    await saveAudioBlob(id, payload.blob);
    const newItem: HistoryItem = {
      id,
      text: payload.text,
      voiceId: "dialogue",
      voiceName: payload.title,
      voiceOrb: payload.orbGradient,
      model: "gemini-3.8-flash-tts",
      language: "en-US",
      charCount: payload.charCount,
      createdAt: Date.now(),
      mimeType: payload.mimeType,
      type: "dialogue",
    };
    const nextHistory = [newItem, ...history].slice(0, 60);
    setHistory(nextHistory);
    saveHistoryMeta(nextHistory);
    setCharsUsed(addCharsUsed(payload.charCount));
    playBlob(id, payload.blob, payload.mimeType, payload.title, payload.subtitle, payload.orbGradient, 1);
  };

  const handlePlayLocalDialogue = (payload: {
    segments: Array<{ text: string; language?: string; gender?: string }>;
    title: string;
    subtitle: string;
    orbGradient: string;
    text: string;
    charCount: number;
  }) => {
    setActiveTrack(null);
    const id = `local_dlg_${Date.now()}`;
    const localItem: HistoryItem = {
      id,
      text: payload.text,
      voiceId: "dialogue",
      voiceName: payload.title,
      voiceOrb: payload.orbGradient,
      model: "local-free",
      language: payload.segments[0]?.language || "en-US",
      charCount: payload.charCount,
      createdAt: Date.now(),
      mimeType: "local/speech",
      type: "dialogue",
    };
    const nextHistory = [localItem, ...history].slice(0, 60);
    setHistory(nextHistory);
    saveHistoryMeta(nextHistory);
    setCharsUsed(addCharsUsed(payload.charCount));

    const controller = speakLocalDialogue(payload.segments, {
      onStart: () => {
        setLocalTrack({
          id,
          title: payload.title,
          subtitle: payload.subtitle,
          orbGradient: payload.orbGradient,
          isPlaying: true,
          isPaused: false,
          progress: 0.08,
          speed: 1,
        });
      },
      onProgress: (ratio) => {
        setLocalTrack((curr) =>
          curr && curr.id === id ? { ...curr, progress: Math.max(0.08, ratio) } : curr
        );
      },
      onEnd: () => {
        setLocalTrack((curr) => (curr && curr.id === id ? null : curr));
      },
    });
    localControllerRef.current = controller;
  };

  const showInAppBanner = pwa.inAppInfo.isInApp && !pwa.isInstalled && !bannerDismissed;
  const androidIntentUrl = getAndroidBrowserIntentUrl(getInstallUrl());

  return (
    <div className="linen-grid-bg relative flex h-dvh w-full max-w-full flex-col overflow-hidden text-[#231A12]">
      {/* Gentle in-app browser handoff banner (Instagram, TikTok, Facebook, etc.) */}
      {showInAppBanner ? (
        <div className="relative z-30 flex items-center justify-between gap-2 border-b border-[#C9B399] bg-[#E2CEB8] px-3.5 py-2 text-[12px] text-[#231A12]">
          <div className="flex min-w-0 items-center gap-2">
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#5C4330]" />
            <span className="truncate">
              Opened in <strong>{pwa.inAppInfo.appName || "an app"}</strong>. Open in browser to download.
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {pwa.inAppInfo.isAndroid ? (
              <a
                href={androidIntentUrl}
                className="rounded-full bg-[#231A12] px-3 py-1 text-[11.5px] font-medium text-[#FAF5EE] whitespace-nowrap"
              >
                Open Chrome
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[#5C4330] hover:bg-[#D2BCA3] cursor-pointer"
              aria-label="Dismiss browser notice"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Minimal warm linen top bar with prominent Download App button */}
      <header className="relative z-20 flex h-[68px] shrink-0 items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#DFD1BF] bg-[#F3ECE1]/92 text-[#231A12] shadow-[0_6px_16px_rgba(74,52,32,0.08)] backdrop-blur-md transition-colors hover:bg-[#E2CEB8] cursor-pointer shrink-0"
          aria-label="Open menu"
        >
          <Menu className="h-[18px] w-[18px]" strokeWidth={1.85} />
        </button>

        <span className="truncate font-display text-[17px] font-semibold tracking-[-0.02em] text-[#231A12] whitespace-nowrap">
          {VIEW_TITLES[activeView]}
        </span>

        <InstallAppButton
          isInstalled={pwa.isInstalled}
          canPromptNatively={pwa.canPromptNatively}
          inAppInfo={pwa.inAppInfo}
          installParamRequested={pwa.installParamRequested}
          onClearInstallParamRequest={pwa.clearInstallParamRequest}
          onPromptInstall={pwa.promptInstall}
        />
      </header>

      {/* Main Content */}
      <main className="relative z-10 min-h-0 flex-1 overflow-hidden">
        {activeView === "voices" ? (
          <VoicesLibraryView
            voices={allVoices}
            selectedVoiceId={selectedVoice.id}
            previewingVoiceId={previewingVoiceId}
            charsUsed={charsUsed}
            searchOpen={false}
            onSelectVoice={(voice) => {
              handleSelectVoice(voice);
              setActiveView("tts");
              showToast(`Using "${voice.name}" (${voice.languageLabel || "English"})`);
            }}
            onPreviewVoice={handlePreviewVoice}
            onDeleteVoice={handleDeleteCustomVoice}
            onOpenVoiceDesign={() => setActiveView("voice-design")}
          />
        ) : null}

        {activeView === "tts" ? (
          <TextToSpeechView
            text={ttsText}
            onTextChange={setTtsText}
            selectedVoice={selectedVoice}
            settings={ttsSettings}
            onSettingsChange={setTtsSettings}
            history={history}
            isGenerating={isGeneratingTts}
            error={ttsError}
            onGenerate={handleGenerateTts}
            onOpenVoicePicker={() => setVoicePickerOpen(true)}
            onOpenVoiceDesign={() => setActiveView("voice-design")}
            onPlayHistory={handlePlayHistory}
            onDownloadHistory={handleDownloadHistory}
            onReuseHistory={(item) => {
              setTtsText(item.text);
              if (item.voiceId !== "dialogue" && allVoices.some((v) => v.id === item.voiceId)) {
                setSelectedVoiceId(item.voiceId);
              }
              showToast("Loaded script into editor");
            }}
            onDeleteHistory={handleDeleteHistory}
          />
        ) : null}

        {activeView === "voice-design" ? (
          <VoiceDesignView onSaveVoice={handleSaveCustomVoice} />
        ) : null}

        {activeView === "studio" ? (
          <StudioDialogueView
            voices={allVoices}
            onGenerated={handleDialogueGenerated}
            onPlayLocalDialogue={handlePlayLocalDialogue}
          />
        ) : null}

        {activeView === "stt" ? (
          <SpeechToTextView
            onSendToTts={(transcript) => {
              setTtsText(transcript);
              setActiveView("tts");
              showToast("Transcript loaded in Text to Speech");
            }}
          />
        ) : null}
      </main>

      {/* Bottom Floating Layer: Audio Player / Free Speech Bar + Floating Capsule Dock */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2.5 px-4 pb-4 sm:pb-5">
        <LocalSpeechBar
          track={localTrack}
          onTogglePause={() => {
            const ctrl = localControllerRef.current;
            if (!ctrl || !localTrack) return;
            if (ctrl.isPaused()) {
              ctrl.resume();
              setLocalTrack((curr) => (curr ? { ...curr, isPaused: false } : null));
            } else {
              ctrl.pause();
              setLocalTrack((curr) => (curr ? { ...curr, isPaused: true } : null));
            }
          }}
          onStop={() => {
            stopAllLocalSpeech();
            setLocalTrack(null);
          }}
        />
        <AudioPlayerBar
          track={activeTrack}
          autoPlaySignal={autoPlaySignal}
          onClose={() => setActiveTrack(null)}
        />
        <FloatingDock activeView={activeView} onSelectView={setActiveView} />
      </div>

      {/* Warm linen slide-over navigation drawer */}
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        charsUsed={charsUsed}
        customVoiceCount={customVoices.length}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        isInstalled={pwa.isInstalled}
        canPromptNatively={pwa.canPromptNatively}
        inAppInfo={pwa.inAppInfo}
        installParamRequested={pwa.installParamRequested}
        onClearInstallParamRequest={pwa.clearInstallParamRequest}
        onPromptInstall={pwa.promptInstall}
      />

      {/* Voice Picker Modal */}
      <VoicePickerModal
        open={voicePickerOpen}
        voices={allVoices}
        selectedVoiceId={selectedVoice.id}
        previewingVoiceId={previewingVoiceId}
        onSelect={(v) => handleSelectVoice(v)}
        onPreview={handlePreviewVoice}
        onCreateVoice={() => setActiveView("voice-design")}
        onClose={() => setVoicePickerOpen(false)}
      />

      {/* Offline indicator */}
      <OfflineIndicator online={isOnline} />

      {/* Warm espresso toast */}
      {toast ? (
        <div
          role="status"
          className="fixed top-[76px] left-1/2 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-2xl bg-[#231A12] px-4 py-2 text-center text-[12.5px] font-medium leading-snug text-[#FAF5EE] shadow-[0_10px_26px_rgba(35,26,18,0.22)] break-words"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
