const AUTO_LANDSCAPE_STORAGE_KEY = 'kachuful_auto_landscape_v1';

export function isIPhone(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPhone/.test(navigator.userAgent);
}

export function loadAutoLandscapeSetting(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_LANDSCAPE_STORAGE_KEY);
    if (raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveAutoLandscapeSetting(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_LANDSCAPE_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage failures (e.g. private mode)
  }
}

export function supportsAutoLandscapeDevice(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (isIPhone()) return false;

  const root = document.documentElement;
  if (typeof root?.requestFullscreen !== 'function') return false;

  const orientation = (typeof screen !== 'undefined'
    ? (screen.orientation as (ScreenOrientation & { lock?: (o: string) => Promise<void> }) | undefined)
    : undefined);
  if (typeof orientation?.lock !== 'function') return false;

  try {
    if (typeof window.matchMedia !== 'function') return false;
    if (!window.matchMedia('(pointer: coarse)').matches) return false;
  } catch {
    return false;
  }

  const shortSide = Math.min(window.screen?.width || 0, window.screen?.height || 0);
  return shortSide > 0 && shortSide < 600;
}

export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.fullscreenElement);
}

/**
 * Initiates fullscreen synchronously from a user tap before any await/network call,
 * then locks orientation to landscape. Never runs on iPhone or desktop.
 */
export function enterLandscapeFullscreenSync(enabled = loadAutoLandscapeSetting()): Promise<boolean> {
  if (!enabled || !supportsAutoLandscapeDevice()) {
    return Promise.resolve(false);
  }

  let fsPromise: Promise<void>;
  try {
    fsPromise = document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch (err) {
    console.warn('[landscape] requestFullscreen failed synchronously:', err);
    return Promise.resolve(false);
  }

  return (async () => {
    try {
      await fsPromise;
    } catch (err) {
      console.warn('[landscape] requestFullscreen failed:', err);
      return false;
    }

    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
      };
      if (typeof orientation?.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch (err) {
      console.warn('[landscape] screen.orientation.lock failed:', err);
    }

    return true;
  })();
}

export async function exitLandscapeFullscreen(): Promise<void> {
  if (typeof document === 'undefined' || isIPhone()) return;

  try {
    const orientation =
      typeof screen !== 'undefined'
        ? (screen.orientation as ScreenOrientation & { unlock?: () => void })
        : undefined;
    if (typeof orientation?.unlock === 'function') {
      orientation.unlock();
    }
  } catch (err) {
    console.warn('[landscape] screen.orientation.unlock failed:', err);
  }

  try {
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      await document.exitFullscreen();
    }
  } catch (err) {
    console.warn('[landscape] exitFullscreen failed:', err);
  }
}
