import { useCallback, useEffect, useRef, useState } from 'react';
import { isIPhone } from '../lib/landscape';

const ROTATE_HINT_STORAGE_KEY = 'kachuful_rotate_hint_seen';
const ROTATE_HINT_TIMEOUT_MS = 10_000;
const ROTATE_HINT_FADE_MS = 350;
const ROTATE_HINT_TITLE = 'Turn your phone sideways for a bigger table.';
const ROTATE_HINT_SUBTITLE =
  "If it doesn't rotate, turn off Portrait Orientation Lock in Control Center.";

let sessionHintSeen = false;

function hasSeenHint(): boolean {
  if (sessionHintSeen) return true;
  try {
    return localStorage.getItem(ROTATE_HINT_STORAGE_KEY) === 'true';
  } catch {
    return sessionHintSeen;
  }
}

function markHintSeen(): void {
  sessionHintSeen = true;
  try {
    localStorage.setItem(ROTATE_HINT_STORAGE_KEY, 'true');
  } catch {
    // Private browsing or blocked storage: fall back to in-memory session flag
  }
}

function isPortraitNow(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia('(orientation: portrait)').matches;
    }
  } catch {
    // Ignore matchMedia error
  }
  return window.innerHeight > window.innerWidth;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function RotateHint() {
  const [visible, setVisible] = useState<boolean>(
    () => isIPhone() && isPortraitNow() && !hasSeenHint()
  );
  const [fading, setFading] = useState(false);
  const fadeTimerRef = useRef<number | null>(null);

  const dismissImmediately = useCallback(() => {
    markHintSeen();
    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    setFading(false);
    setVisible(false);
  }, []);

  useEffect(() => {
    if (!visible) return;
    markHintSeen();

    const autoTimer = window.setTimeout(() => {
      markHintSeen();
      if (prefersReducedMotion()) {
        setVisible(false);
        return;
      }
      setFading(true);
      fadeTimerRef.current = window.setTimeout(() => {
        setVisible(false);
      }, ROTATE_HINT_FADE_MS);
    }, ROTATE_HINT_TIMEOUT_MS);

    const handleOrientationCheck = () => {
      if (!isPortraitNow()) {
        dismissImmediately();
      }
    };

    const mql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(orientation: portrait)')
        : null;

    mql?.addEventListener?.('change', handleOrientationCheck);
    window.addEventListener('orientationchange', handleOrientationCheck);
    window.addEventListener('resize', handleOrientationCheck);

    return () => {
      window.clearTimeout(autoTimer);
      if (fadeTimerRef.current !== null) {
        window.clearTimeout(fadeTimerRef.current);
        fadeTimerRef.current = null;
      }
      mql?.removeEventListener?.('change', handleOrientationCheck);
      window.removeEventListener('orientationchange', handleOrientationCheck);
      window.removeEventListener('resize', handleOrientationCheck);
    };
  }, [visible, dismissImmediately]);

  if (!visible) return null;

  return (
    <div
      data-testid="iphone-rotate-hint"
      role="status"
      aria-live="polite"
      style={{
        bottom: 'calc(78px + env(safe-area-inset-bottom, 0px))',
        paddingLeft: 'calc(12px + env(safe-area-inset-left, 0px))',
        paddingRight: 'calc(12px + env(safe-area-inset-right, 0px))',
      }}
      className={`fixed inset-x-0 z-30 flex justify-center pointer-events-none transition-opacity duration-300 ${
        fading ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="pointer-events-auto w-full max-w-[min(92vw,420px)] rounded-2xl bg-[#0B164D]/95 border border-white/25 text-white px-3.5 py-2.5 shadow-2xl flex items-center gap-3">
        <div className="shrink-0 w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
          <svg
            viewBox="0 0 28 28"
            className="w-6 h-6 text-[#4CBA63] animate-phone-rotate"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="8" y="3" width="12" height="22" rx="2.5" />
            <line x1="12.5" y1="21.5" x2="15.5" y2="21.5" />
          </svg>
        </div>

        <div className="flex-1 min-w-0 space-y-0.5">
          <p className="text-xs font-bold leading-snug text-white">{ROTATE_HINT_TITLE}</p>
          <p className="text-[11px] font-medium leading-snug text-white/75">
            {ROTATE_HINT_SUBTITLE}
          </p>
        </div>

        <button
          type="button"
          data-testid="rotate-hint-dismiss"
          onClick={dismissImmediately}
          className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold shrink-0 cursor-pointer active:scale-95 transition"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
