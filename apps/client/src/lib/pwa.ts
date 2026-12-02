export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type Listener = () => void;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
let initialized = false;
const listeners = new Set<Listener>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: standalone)').matches
    ) {
      return true;
    }
    const nav = navigator as Navigator & { standalone?: boolean };
    return nav.standalone === true;
  } catch {
    return false;
  }
}

export function canInstallPwa(): boolean {
  return Boolean(deferredPrompt) && !installed && !isStandaloneMode();
}

export function subscribePwaInstall(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function triggerPwaInstall(): Promise<void> {
  if (!deferredPrompt) return;
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  notify();
  try {
    await promptEvent.prompt();
    const result = await promptEvent.userChoice;
    if (result.outcome === 'accepted') {
      installed = true;
      notify();
    }
  } catch {
    // Ignore install prompt errors
  }
}

export function initPwaAndServiceWorker(): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;

  if (isStandaloneMode()) {
    installed = true;
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installed = true;
    notify();
  });

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener(
      'load',
      () => {
        navigator.serviceWorker
          .register('/sw.js', { updateViaCache: 'none' })
          .then((reg) => {
            reg.update().catch(() => undefined);
          })
          .catch(() => undefined);
      },
      { once: true }
    );
  }
}
