import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { ORB_GRADIENTS, VOICE_CATEGORIES } from "../data/voices";
import { VoiceCategory, VoicePreviewCandidate, VoiceProfile } from "../types/studio";
import { VoiceOrb } from "./VoiceOrb";

interface SaveVoiceModalProps {
  candidate: VoicePreviewCandidate | null;
  previewText: string;
  onSave: (voice: VoiceProfile, useImmediately: boolean) => void;
  onClose: () => void;
}

export function SaveVoiceModal({ candidate, previewText, onSave, onClose }: SaveVoiceModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<VoiceCategory>("Narration");
  const [orbGradient, setOrbGradient] = useState(ORB_GRADIENTS[0]);

  useEffect(() => {
    if (!candidate) return;
    setName(candidate.suggestedName || "Custom Voice");
    setDescription(candidate.summary || "");
    const matchedCat = VOICE_CATEGORIES.find(
      (c) => c.toLowerCase() === String(candidate.category || "").toLowerCase()
    );
    setCategory(matchedCat || "Narration");
    setOrbGradient(ORB_GRADIENTS[Math.floor(Math.random() * ORB_GRADIENTS.length)]);
  }, [candidate]);

  if (!candidate) return null;

  const normalizeGender = (g: string): "Female" | "Male" | "Neutral" => {
    if (/female/i.test(g)) return "Female";
    if (/male/i.test(g)) return "Male";
    return "Neutral";
  };

  const normalizeAge = (a: string): "Young" | "Middle Aged" | "Old" => {
    if (/young/i.test(a)) return "Young";
    if (/old/i.test(a)) return "Old";
    return "Middle Aged";
  };

  const handleConfirm = (useImmediately: boolean) => {
    const trimmedName = name.trim() || candidate.suggestedName || "Custom Voice";
    const profile: VoiceProfile = {
      id: `custom_${Date.now()}`,
      name: trimmedName,
      baseVoice: candidate.baseVoice,
      stylePrompt: candidate.stylePrompt,
      description: description.trim() || candidate.summary,
      gender: normalizeGender(candidate.gender),
      age: normalizeAge(candidate.age),
      accent: candidate.accent || "Neutral",
      category,
      source: "custom",
      language: candidate.language || "en-US",
      languageLabel: candidate.languageLabel || "English",
      orbGradient,
      sampleText: previewText,
      createdAt: Date.now(),
    };
    onSave(profile, useImmediately);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-[#231A12]/38 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <div className="bento-linen relative z-10 w-full max-w-[460px] rounded-[28px] p-6 shadow-[0_24px_64px_rgba(35,26,18,0.22)]">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <VoiceOrb gradient={orbGradient} name={name || "Voice"} size="lg" />
            <div>
              <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[#231A12]">
                Save to My Voices
              </h2>
              <p className="text-[12.5px] text-[#5C4A3A]">
                {candidate.languageLabel || "English"} · {candidate.accent} · {candidate.gender}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#D4C2AD] bg-[#FAF6F0] text-[#5C4A3A] hover:text-[#231A12] cursor-pointer"
            aria-label="Close save dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor="save-voice-name" className="mb-1.5 block text-[12.5px] font-medium text-[#4A3B2E]">
              Voice name
            </label>
            <input
              id="save-voice-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Alistair Documentary"
              className="w-full rounded-full border border-[#D9CBB8] bg-[#FAF6F0] px-4 py-2.5 text-[13.5px] text-[#231A12] focus:border-[#9E7559] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="save-voice-desc" className="mb-1.5 block text-[12.5px] font-medium text-[#4A3B2E]">
              Description
            </label>
            <textarea
              id="save-voice-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full resize-none rounded-2xl border border-[#D9CBB8] bg-[#FAF6F0] px-4 py-2.5 text-[13px] text-[#231A12] focus:border-[#9E7559] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="save-voice-cat" className="mb-1.5 block text-[12.5px] font-medium text-[#4A3B2E]">
              Category
            </label>
            <select
              id="save-voice-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as VoiceCategory)}
              className="w-full rounded-full border border-[#D9CBB8] bg-[#FAF6F0] px-4 py-2.5 text-[13px] text-[#231A12] focus:border-[#9E7559] focus:outline-none"
            >
              {VOICE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="mb-2 block text-[12.5px] font-medium text-[#4A3B2E]">Avatar orb</span>
            <div className="flex flex-wrap gap-2">
              {ORB_GRADIENTS.map((g, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setOrbGradient(g)}
                  className={`h-7.5 w-7.5 rounded-full transition-transform cursor-pointer ${
                    orbGradient === g ? "ring-2 ring-[#231A12] ring-offset-2 ring-offset-[#F3ECE1] scale-105" : "hover:scale-105"
                  }`}
                  style={{ background: g }}
                  aria-label={`Choose color style ${idx + 1}`}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => handleConfirm(false)}
            className="rounded-full border border-[#D4C2AD] bg-[#FAF6F0] px-4 py-2 text-[13px] font-medium text-[#231A12] hover:bg-[#E2CEB8] cursor-pointer whitespace-nowrap"
          >
            Save voice
          </button>
          <button
            type="button"
            onClick={() => handleConfirm(true)}
            className="espresso-cta rounded-full px-5 py-2 text-[13px] font-medium cursor-pointer whitespace-nowrap"
          >
            Save & use now
          </button>
        </div>
      </div>
    </div>
  );
}
