import { useEffect, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import {
  enterLandscapeFullscreenSync,
  isFullscreenActive,
  supportsAutoLandscapeDevice,
} from '../lib/landscape';
import { useGameStore } from '../store/useGameStore';

export function FullscreenRestoreButton() {
  const roomState = useGameStore((s) => s.roomState);
  const autoLandscapeEnabled = useGameStore((s) => s.autoLandscapeEnabled);
  const [isFullscreen, setIsFullscreen] = useState(isFullscreenActive);
  const [supported, setSupported] = useState(supportsAutoLandscapeDevice);

  useEffect(() => {
    const sync = () => {
      setIsFullscreen(isFullscreenActive());
      setSupported(supportsAutoLandscapeDevice());
    };
    sync();
    document.addEventListener('fullscreenchange', sync);
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
    };
  }, []);

  if (!roomState || !autoLandscapeEnabled || !supported || isFullscreen) {
    return null;
  }

  return (
    <button
      type="button"
      data-testid="fullscreen-restore-btn"
      onClick={(e) => {
        e.stopPropagation();
        void enterLandscapeFullscreenSync(true);
      }}
      title="Enter fullscreen landscape"
      aria-label="Enter fullscreen landscape"
      style={{
        top: 'calc(8px + env(safe-area-inset-top, 0px))',
        left: 'calc(60px + env(safe-area-inset-left, 0px))',
      }}
      className="fixed z-40 w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-[#0B164D]/85 border border-white/25 backdrop-blur-sm text-white shadow-lg active:scale-95 transition cursor-pointer"
    >
      <Maximize2 className="w-5 h-5" />
    </button>
  );
}
