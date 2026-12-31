import {
  AudioWaveform,
  Compass,
  FileAudio,
  Layers,
  Plus,
  Wand2,
  X,
} from "lucide-react";
import { StudioView } from "../types/studio";
import { InAppBrowserInfo } from "../lib/pwaInstall";
import { BrandMark } from "./BrandMark";
import { InstallAppButton } from "./InstallAppButton";

interface SidebarProps {
  activeView: StudioView;
  onSelectView: (view: StudioView) => void;
  charsUsed: number;
  customVoiceCount: number;
  open: boolean;
  onClose: () => void;
  isInstalled: boolean;
  canPromptNatively: boolean;
  inAppInfo: InAppBrowserInfo;
  installParamRequested: boolean;
  onClearInstallParamRequest: () => void;
  onPromptInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
}

export function Sidebar({
  activeView,
  onSelectView,
  charsUsed,
  customVoiceCount,
  open,
  onClose,
  isInstalled,
  canPromptNatively,
  inAppInfo,
  installParamRequested,
  onClearInstallParamRequest,
  onPromptInstall,
}: SidebarProps) {
  if (!open) return null;

  const items: Array<{
    id: StudioView;
    label: string;
    icon: typeof Compass;
    meta?: string;
  }> = [
    {
      id: "voices",
      label: "Explore Voices",
      icon: Compass,
      meta: customVoiceCount > 0 ? `${customVoiceCount} custom` : undefined,
    },
    { id: "tts", label: "Text to Speech", icon: AudioWaveform },
    { id: "voice-design", label: "Voice Design", icon: Wand2 },
    { id: "studio", label: "Studio Dialogue", icon: Layers },
    { id: "stt", label: "Speech to Text", icon: FileAudio },
  ];

  const handleNav = (id: StudioView) => {
    onSelectView(id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        className="fixed inset-0 bg-[#231A12]/35 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-[288px] max-w-[84vw] flex-col justify-between border-r border-[#E2D5C5] bg-[#FBF8F3] px-4 py-5 shadow-[0_0_52px_rgba(74,52,32,0.18)]">
        <div className="space-y-5">
          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={() => handleNav("voices")}
              className="flex items-center gap-2.5 cursor-pointer whitespace-nowrap"
            >
              <BrandMark size={24} tone="espresso" />
              <span className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[#231A12]">
                Voicez
              </span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#DFD1BF] bg-[#F3ECE1] text-[#5C4A3A] hover:bg-[#E7DAC9] hover:text-[#231A12] cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleNav("voice-design")}
            className="espresso-cta flex h-11 w-full items-center justify-center gap-2 rounded-full text-[13.5px] font-medium cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Create a voice
          </button>

          <nav className="space-y-1.5" aria-label="Workspace menu">
            {items.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-left text-[14px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-[#E2CEB8] text-[#231A12]"
                      : "text-[#5C4A3A] hover:bg-[#F3ECE1] hover:text-[#231A12]"
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={active ? 2 : 1.7} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.meta ? (
                    <span className="font-mono text-[11px] tabular-nums text-[#7A6553] shrink-0">
                      {item.meta}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3">
          <InstallAppButton
            variant="drawer"
            isInstalled={isInstalled}
            canPromptNatively={canPromptNatively}
            inAppInfo={inAppInfo}
            installParamRequested={installParamRequested}
            onClearInstallParamRequest={onClearInstallParamRequest}
            onPromptInstall={onPromptInstall}
            onActionDone={onClose}
          />

          <div className="bento-linen rounded-[22px] p-4">
            <div className="flex items-center justify-between text-[12px] text-[#5C4A3A]">
              <span>Characters used</span>
              <span className="font-mono text-[11.5px] font-semibold text-[#231A12] tabular-nums">
                {charsUsed.toLocaleString()}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between text-[11.5px] font-medium text-[#7D583F]">
              <span>Limit</span>
              <span>Unlimited · Free</span>
            </div>
            <p className="mt-2 text-[11.5px] leading-relaxed text-[#7A6553]">
              Cloud voices auto-switch to unlimited free device voices whenever rate limits appear.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}
