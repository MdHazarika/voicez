import { WifiOff } from "lucide-react";

interface OfflineIndicatorProps {
  online: boolean;
}

export function OfflineIndicator({ online }: OfflineIndicatorProps) {
  if (online) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 left-4 z-50 inline-flex items-center gap-2 rounded-full border border-[#9E7559] bg-[#231A12] px-4 py-2 text-[12.5px] font-medium text-[#FAF5EE] shadow-[0_10px_24px_rgba(35,26,18,0.28)]"
    >
      <WifiOff className="h-3.5 w-3.5 text-[#E2CEB8]" />
      <span>Offline — saved voices stay available</span>
    </div>
  );
}
