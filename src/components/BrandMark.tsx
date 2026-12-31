interface BrandMarkProps {
  size?: number;
  tone?: "espresso" | "taupe" | "light";
  className?: string;
}

export function BrandMark({ size = 24, tone = "espresso", className = "" }: BrandMarkProps) {
  const stroke =
    tone === "light" ? "#FAF5EE" : tone === "taupe" ? "#9E7559" : "#231A12";
  const rays = Array.from({ length: 8 }, (_, i) => i * 45);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <circle cx="24" cy="24" r="8.5" stroke={stroke} strokeWidth="2.4" />
      {rays.map((angle) => (
        <line
          key={angle}
          x1="24"
          y1="5.5"
          x2="24"
          y2="10.5"
          stroke={stroke}
          strokeWidth="2.4"
          strokeLinecap="round"
          transform={`rotate(${angle} 24 24)`}
        />
      ))}
    </svg>
  );
}
