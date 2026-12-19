import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { BrandMark, BrandWordmark } from './BrandMark.tsx';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected rendering error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen bg-[#060D20] text-slate-100 flex items-center justify-center p-6">
        <div className="surface-card-glow rounded-3xl p-8 max-w-md w-full text-center">
          <div className="flex items-center justify-center gap-2.5 mb-5">
            <BrandMark className="w-8 h-8" />
            <BrandWordmark size="md" />
          </div>
          <div className="mx-auto w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center text-rose-400 mb-4">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="font-display text-xl font-bold text-white">Something went wrong</h1>
          <p className="mt-2 text-sm text-slate-400 leading-relaxed">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.assign('/')}
            className="btn-brand mt-6 rounded-full px-6 py-2.5 text-sm font-bold cursor-pointer"
          >
            Return home
          </button>
        </div>
      </div>
    );
  }
}
