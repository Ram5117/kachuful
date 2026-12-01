import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';

interface FloatingBackButtonProps {
  onConfirmLeave: () => void;
  label?: string;
}

export function FloatingBackButton({
  onConfirmLeave,
  label = 'Leave game?',
}: FloatingBackButtonProps) {
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <button
        type="button"
        data-testid="floating-back-btn"
        onClick={(e) => {
          e.stopPropagation();
          setConfirming(true);
        }}
        title="Leave"
        aria-label="Leave game"
        style={{
          top: 'calc(8px + env(safe-area-inset-top, 0px))',
          left: 'calc(8px + env(safe-area-inset-left, 0px))',
          color: 'var(--green)',
        }}
        className="fixed z-40 w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-[#0B164D]/85 border border-white/25 backdrop-blur-sm shadow-lg active:scale-95 transition cursor-pointer"
      >
        <ArrowLeft className="w-5 h-5 stroke-[2.5]" />
      </button>

      {confirming && (
        <div
          data-testid="leave-confirm-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4"
          onClick={() => setConfirming(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl bg-white text-black p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1 text-center">
              <h2 className="text-base font-bold text-black">{label}</h2>
              <p className="text-xs font-medium text-slate-600">
                You will exit this table and return to the home screen.
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="flex-1 min-h-[44px] rounded-xl bg-slate-100 border border-slate-300 font-bold text-sm text-black cursor-pointer"
              >
                Stay
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirming(false);
                  onConfirmLeave();
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-[#E4002B] font-bold text-sm text-white cursor-pointer"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
