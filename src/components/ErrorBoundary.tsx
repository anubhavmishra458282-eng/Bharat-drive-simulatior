import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('[BharatDrive] Caught runtime error:', error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 flex items-center justify-center bg-[#0c0f14] text-slate-100 p-6 cursor-auto">
          <div className="max-w-md w-full rounded-xl bg-[#111620] border border-amber-400/35 p-6 text-center space-y-4 shadow-2xl">
            <h1 className="font-display text-3xl font-bold text-white">Bharat Drive Simulator</h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Something interrupted the simulator view. Reload to recover cleanly without losing your saved progress or rupees.
            </p>
            {this.state.message && (
              <p className="text-[11px] font-mono text-amber-300/90 break-words bg-black/30 rounded p-2">
                {this.state.message}
              </p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm"
            >
              Reload Simulator
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
