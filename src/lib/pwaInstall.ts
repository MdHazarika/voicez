import { useCallback, useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export interface InAppBrowserInfo {
  isInApp: boolean;
  appName: string | null;
  isAndroid: boolean;
  isIOS: boolean;
}

export function detectInAppBrowser(): InAppBrowserInfo {
  if (typeof navigator === "undefined") {
    return { isInApp: false, appName: null, isAndroid: false, isIOS: false };
  }

  const ua = navigator.userAgent || "";
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);

  const rules: Array<{ pattern: RegExp; name: string }> = [
    { pattern: /Instagram/i, name: "Instagram" },
    { pattern: /Barcelona/i, name: "Threads" },
    { pattern: /FBAN|FBAV|FB_IAB/i, name: "Facebook" },
    { pattern: /Messenger/i, name: "Messenger" },
    { pattern: /TikTok|BytedanceWebview|musical_ly/i, name: "TikTok" },
    { pattern: /Snapchat/i, name: "Snapchat" },
    { pattern: /Twitter/i, name: "X" },
    { pattern: /LinkedInApp/i, name: "LinkedIn" },
    { pattern: /MicroMessenger/i, name: "WeChat" },
    { pattern: /Line\//i, name: "LINE" },
    { pattern: /; wv\)/i, name: "App Browser" },
  ];

  for (const rule of rules) {
    if (rule.pattern.test(ua)) {
      return { isInApp: true, appName: rule.name, isAndroid, isIOS };
    }
  }

  // Detect generic iOS embedded WebView (no Safari token)
  if (isIOS && !/Safari/i.test(ua) && /AppleWebKit/i.test(ua)) {
    return { isInApp: true, appName: "App Browser", isAndroid, isIOS };
  }

  return { isInApp: false, appName: null, isAndroid, isIOS };
}

export function getInstallUrl(): string {
  if (typeof window === "undefined") return "/";
  const url = new URL(window.location.href);
  url.searchParams.set("install", "1");
  return url.toString();
}

export function getAndroidBrowserIntentUrl(targetUrl: string): string {
  const withoutScheme = targetUrl.replace(/^https?:\/\//i, "");
  const scheme = targetUrl.startsWith("http://") ? "http" : "https";
  return `intent://${withoutScheme}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(targetUrl)};end`;
}

export function isRunningStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const mediaStandalone = window.matchMedia?.("(display-mode: standalone)")?.matches;
  const navStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return Boolean(mediaStandalone || navStandalone);
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => isRunningStandalone());
  const [inAppInfo] = useState<InAppBrowserInfo>(() => detectInAppBrowser());
  const [installParamRequested, setInstallParamRequested] = useState<boolean>(false);

  useEffect(() => {
    // Check if user arrived from in-app browser handoff with ?install=1
    const url = new URL(window.location.href);
    if (url.searchParams.get("install") === "1") {
      setInstallParamRequested(true);
      url.searchParams.delete("install");
      const clean = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState({}, "", clean || "/");
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setInstallParamRequested(false);
    };

    const mediaQuery = window.matchMedia?.("(display-mode: standalone)");
    const onDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) setIsInstalled(true);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    mediaQuery?.addEventListener?.("change", onDisplayModeChange);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      mediaQuery?.removeEventListener?.("change", onDisplayModeChange);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    if (!deferredPrompt) return "unavailable";
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
      return outcome;
    } catch {
      return "unavailable";
    }
  }, [deferredPrompt]);

  const clearInstallParamRequest = useCallback(() => {
    setInstallParamRequested(false);
  }, []);

  return {
    isInstalled,
    canPromptNatively: Boolean(deferredPrompt),
    inAppInfo,
    installParamRequested,
    clearInstallParamRequest,
    promptInstall,
  };
}

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  return online;
}
