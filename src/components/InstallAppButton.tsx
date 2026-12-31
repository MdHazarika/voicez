import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MoreHorizontal,
  Share,
  Smartphone,
  X,
} from "lucide-react";
import {
  getAndroidBrowserIntentUrl,
  getInstallUrl,
  InAppBrowserInfo,
} from "../lib/pwaInstall";

interface InstallAppButtonProps {
  isInstalled: boolean;
  canPromptNatively: boolean;
  inAppInfo: InAppBrowserInfo;
  installParamRequested: boolean;
  onClearInstallParamRequest: () => void;
  onPromptInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
  variant?: "header" | "drawer";
  onActionDone?: () => void;
}

export function InstallAppButton({
  isInstalled,
  canPromptNatively,
  inAppInfo,
  installParamRequested,
  onClearInstallParamRequest,
  onPromptInstall,
  variant = "header",
  onActionDone,
}: InstallAppButtonProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  const installUrl = getInstallUrl();
  const androidIntentUrl = getAndroidBrowserIntentUrl(installUrl);

  // Auto-open install flow when user arrives from an in-app browser via ?install=1
  useEffect(() => {
    if (variant !== "header") return;
    if (!installParamRequested || isInstalled || inAppInfo.isInApp) return;

    let cancelled = false;
    const attempt = async () => {
      if (canPromptNatively) {
        const result = await onPromptInstall();
        if (!cancelled && result === "accepted") {
          setJustInstalled(true);
        }
        onClearInstallParamRequest();
      } else {
        setModalOpen(true);
        onClearInstallParamRequest();
      }
    };

    const timer = window.setTimeout(attempt, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    variant,
    installParamRequested,
    isInstalled,
    inAppInfo.isInApp,
    canPromptNatively,
    onPromptInstall,
    onClearInstallParamRequest,
  ]);

  if (isInstalled || justInstalled) return null;

  const handleClick = async () => {
    if (inAppInfo.isInApp) {
      setModalOpen(true);
      return;
    }

    if (canPromptNatively) {
      const outcome = await onPromptInstall();
      if (outcome === "accepted") {
        setJustInstalled(true);
        onActionDone?.();
        return;
      }
      if (outcome === "unavailable") {
        setModalOpen(true);
      }
      return;
    }

    setModalOpen(true);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(installUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for restricted WebViews
      const el = document.createElement("textarea");
      el.value = installUrl;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      try {
        document.execCommand("copy");
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } finally {
        document.body.removeChild(el);
      }
    }
  };

  return (
    <>
      {variant === "header" ? (
        <button
          type="button"
          onClick={handleClick}
          className="espresso-cta inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-3.5 sm:px-4 text-[12.5px] font-medium cursor-pointer whitespace-nowrap shrink-0"
          aria-label="Download Voicez App"
        >
          <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={2.1} />
          <span>Download App</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="bento-sand flex h-11 w-full items-center justify-center gap-2 rounded-full text-[13.5px] font-semibold text-[#231A12] hover:brightness-97 transition-all cursor-pointer whitespace-nowrap"
        >
          <Download className="h-4 w-4" strokeWidth={2} />
          Download App
        </button>
      )}

      {modalOpen ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[#231A12]/40 backdrop-blur-xs"
            onClick={() => setModalOpen(false)}
            aria-hidden="true"
          />
          <div className="bento-linen relative z-10 w-full max-w-[420px] rounded-[28px] p-6 text-[#231A12] shadow-[0_24px_64px_rgba(35,26,18,0.22)]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="bento-sand flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-[#231A12]">
                  {inAppInfo.isInApp ? (
                    <ExternalLink className="h-5 w-5" strokeWidth={1.85} />
                  ) : (
                    <Smartphone className="h-5 w-5" strokeWidth={1.85} />
                  )}
                </div>
                <div>
                  <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[#231A12]">
                    {inAppInfo.isInApp ? "Open in browser" : "Download Voicez"}
                  </h2>
                  <p className="text-[12.5px] text-[#6B5745]">
                    {inAppInfo.isInApp
                      ? `You're viewing inside ${inAppInfo.appName || "another app"}`
                      : "Install as an app on your home screen"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-full border border-[#DDD0C0] bg-[#FAF6F0] text-[#5C4A3A] hover:text-[#231A12] cursor-pointer shrink-0"
                aria-label="Close download dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {inAppInfo.isInApp ? (
              <div className="mt-5 space-y-4">
                <p className="text-[13.5px] leading-relaxed text-[#4E3E30]">
                  Apps like {inAppInfo.appName || "Instagram"} block direct downloads. Open Voicez in{" "}
                  {inAppInfo.isIOS ? "Safari" : "Chrome"} and the app download prompt will appear right away.
                </p>

                {inAppInfo.isAndroid ? (
                  <a
                    href={androidIntentUrl}
                    className="espresso-cta flex h-12 w-full items-center justify-center gap-2 rounded-full text-[14px] font-medium whitespace-nowrap"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Open in Chrome & Download
                  </a>
                ) : (
                  <div className="space-y-2.5 rounded-[20px] border border-[#E2D5C5] bg-[#FAF6F0] p-4 text-[13px] text-[#3F3125]">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E2CEB8] font-mono text-[11px] font-semibold text-[#231A12]">
                        1
                      </span>
                      <p className="leading-snug">
                        Tap the menu icon{" "}
                        <MoreHorizontal className="inline h-4 w-4 align-text-bottom text-[#231A12]" /> or{" "}
                        <Share className="inline h-3.5 w-3.5 align-text-bottom text-[#231A12]" /> in the corner.
                      </p>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E2CEB8] font-mono text-[11px] font-semibold text-[#231A12]">
                        2
                      </span>
                      <p className="leading-snug">
                        Choose <strong>Open in Safari</strong> (or external browser) to download the app.
                      </p>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[#D4C2AD] bg-[#FAF6F0] text-[13.5px] font-medium text-[#231A12] hover:bg-[#EFE6D9] transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 text-[#7D583F]" />
                      Link copied for browser
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      Copy link to open in browser
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                {canPromptNatively ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const outcome = await onPromptInstall();
                      if (outcome === "accepted") {
                        setJustInstalled(true);
                        setModalOpen(false);
                        onActionDone?.();
                      }
                    }}
                    className="espresso-cta flex h-12 w-full items-center justify-center gap-2 rounded-full text-[14px] font-medium cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    Install Voicez now
                  </button>
                ) : inAppInfo.isIOS ? (
                  <div className="space-y-2.5 rounded-[20px] border border-[#E2D5C5] bg-[#FAF6F0] p-4 text-[13px] text-[#3F3125]">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E2CEB8] font-mono text-[11px] font-semibold text-[#231A12]">
                        1
                      </span>
                      <p className="leading-snug">
                        Tap the <strong>Share</strong> icon{" "}
                        <Share className="inline h-3.5 w-3.5 align-text-bottom" /> at the bottom of Safari.
                      </p>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E2CEB8] font-mono text-[11px] font-semibold text-[#231A12]">
                        2
                      </span>
                      <p className="leading-snug">
                        Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 rounded-[20px] border border-[#E2D5C5] bg-[#FAF6F0] p-4 text-[13px] text-[#3F3125]">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E2CEB8] font-mono text-[11px] font-semibold text-[#231A12]">
                        1
                      </span>
                      <p className="leading-snug">
                        Open your browser menu (<strong>⋮</strong> or address bar install icon).
                      </p>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E2CEB8] font-mono text-[11px] font-semibold text-[#231A12]">
                        2
                      </span>
                      <p className="leading-snug">
                        Tap <strong>Install Voicez</strong> or <strong>Add to Home screen</strong>.
                      </p>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="flex h-10.5 w-full items-center justify-center gap-2 rounded-full border border-[#D4C2AD] bg-[#FAF6F0] text-[13px] font-medium text-[#231A12] hover:bg-[#EFE6D9] transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#7D583F]" />
                      App link copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy app link
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
