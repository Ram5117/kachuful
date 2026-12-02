import { useEffect } from 'react';
import { Loader2, WifiOff } from 'lucide-react';
import { useGameStore } from './store/useGameStore';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { GameTable } from './components/GameTable';
import { EndScreen } from './components/EndScreen';
import { ScorecardModal } from './components/ScorecardModal';
import { ChatPopup } from './components/ChatPopup';
import { ChatErrorBoundary } from './components/ChatErrorBoundary';
import { FullscreenRestoreButton } from './components/FullscreenRestoreButton';

export function App() {
  const { connectionStatus, roomState, toastMessage, setToast, initSocket } = useGameStore();

  useEffect(() => {
    initSocket();
  }, [initSocket]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toastMessage, setToast]);

  return (
    <>
      <div className="app-bg" aria-hidden="true" />
      <div className="app-content">
        {connectionStatus !== 'connected' && (
          <div className="fixed top-0 inset-x-0 z-50 bg-amber-400 text-black text-xs font-bold py-1.5 px-3 flex items-center justify-center gap-2 shadow-md">
            {connectionStatus === 'disconnected' ? (
              <>
                <WifiOff className="w-3.5 h-3.5" />
                Disconnected from server. Refresh or check your internet connection.
              </>
            ) : (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {connectionStatus === 'reconnecting'
                  ? 'Connection lost — reconnecting to table…'
                  : 'Connecting to server…'}
              </>
            )}
          </div>
        )}

        {toastMessage && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-2xl bg-white text-black border-2 border-[#000A3D] text-xs sm:text-sm font-bold px-4 py-2.5 shadow-2xl">
            {toastMessage}
          </div>
        )}

        {!roomState ? (
          <HomeScreen />
        ) : roomState.status === 'lobby' ? (
          <LobbyScreen />
        ) : roomState.status === 'playing' ? (
          <GameTable />
        ) : (
          <EndScreen />
        )}

        <ScorecardModal />
        <FullscreenRestoreButton />
        <ChatErrorBoundary>
          <ChatPopup />
        </ChatErrorBoundary>
      </div>
    </>
  );
}

export default App;
