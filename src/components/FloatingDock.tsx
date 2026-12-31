import { AudioWaveform, Compass, FileAudio, Layers, Wand2 } from "lucide-react";
import { StudioView } from "../types/studio";

interface FloatingDockProps {
  activeView: StudioView;
  onSelectView: (view: StudioView) => void;
}

const DOCK_ITEMS: Array<{
  id: StudioView;
  label: string;
  icon: typeof Compass;
}> = [
  { id: "voices", label: "Explore", icon: Compass },
  { id: "tts", label: "Speak", icon: AudioWaveform },
  { id: "voice-design", label: "Create", icon: Wand2 },
  { id: "studio", label: "Dialogue", icon: Layers },
  { id: "stt", label: "Transcribe", icon: FileAudio },
];

export function FloatingDock({ activeView, onSelectView }: FloatingDockProps) {
  return (
    <nav
      aria-label="Primary studio navigation"
      className="pointer-events-auto mx-auto flex max-w-full items-center gap-1 sm:gap-1.5 rounded-full border border-[#DFD1BF] bg-[#F3ECE1]/92 p-1.5 backdrop-blur-xl shadow-[0_14px_34px_rgba(74,52,32,0.14)]"
    >
      {DOCK_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = activeView === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectView(item.id)}
            title={item.label}
            aria-label={item.label}
            aria-current={active ? "page" : undefined}
            className={`flex h-10 sm:h-11 items-center justify-center gap-1.5 sm:gap-2 rounded-full transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0 ${
              active
                ? "bg-[#231A12] px-3.5 sm:px-4 text-[#FAF5EE] shadow-[0_6px_16px_rgba(35,26,18,0.2)]"
                : "w-10 text-[#665342] hover:bg-[#E7DAC9] hover:text-[#231A12] sm:w-auto sm:px-3.5"
            }`}
          >
            <Icon className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px] shrink-0" strokeWidth={active ? 2 : 1.7} />
            <span className={`text-[12px] sm:text-[12.5px] font-medium ${active ? "inline" : "hidden sm:inline"}`}>
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
