import { useState } from "react";

interface VoiceOrbProps {
  gradient: string;
  image?: string;
  name: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<VoiceOrbProps["size"]>, string> = {
  sm: "h-7 w-7",
  md: "h-9 w-9",
  lg: "h-11 w-11",
  xl: "h-14 w-14",
};

export function VoiceOrb({ gradient, image, name, size = "md", className = "" }: VoiceOrbProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full ring-2 ring-[#FBF8F3]/85 shadow-[0_4px_12px_rgba(74,52,32,0.16)] ${SIZE_CLASSES[size]} ${className}`}
      style={{ background: gradient }}
      aria-hidden="true"
    >
      {image && !imgFailed ? (
        <img
          src={image}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full scale-[1.55] object-cover"
        />
      ) : (
        <div className="h-full w-full" style={{ background: gradient }}>
          <div
            className="h-full w-full"
            style={{
              background:
                "radial-gradient(circle at 28% 22%, rgba(255,248,238,0.68) 0%, rgba(255,255,255,0) 48%)",
            }}
          />
        </div>
      )}
    </div>
  );
}
