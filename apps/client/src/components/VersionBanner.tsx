import { RefreshCw } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';

export function VersionBanner({ compact = false }: { compact?: boolean }) {
  const versionMismatch = useGameStore((s) => s.versionMismatch);
  if (!versionMismatch) return null;

  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      data-testid="version-mismatch-banner"
      className={`w-full flex items-center justify-center gap-2 rounded-xl bg-amber-300 hover:bg-amber-200 text-black font-bold border border-black/15 shadow-sm transition cursor-pointer ${
        compact ? 'min-h-[40px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-3.5 py-2 text-xs sm:text-sm'
      }`}
    >
      <RefreshCw className="w-3.5 h-3.5 shrink-0" />
      <span>New version available, tap to refresh</span>
    </button>
  );
}
