import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ChatErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ChatErrorBoundary]', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed bottom-4 right-4 z-50 rounded-2xl bg-white text-black px-4 py-3 shadow-xl border border-black/20 text-xs font-semibold flex items-center gap-3">
          <span>Chat encountered a display issue. The game continues normally.</span>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="px-2.5 py-1 rounded-lg bg-[#15224F] text-white cursor-pointer"
          >
            Reload Chat
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
