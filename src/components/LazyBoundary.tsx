import React, { Component, Suspense, type ReactNode } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';

interface Props { children: ReactNode; }

/**
 * Wraps components loaded with React.lazy. Shows a spinner while the code
 * loads, and a reload button if loading fails (server unreachable, or the app
 * was updated while this tab was open) instead of a blank screen.
 */
export default class LazyBoundary extends Component<Props, { failed: boolean }> {
  declare props: Readonly<Props>;
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error: unknown) { console.error('Page failed to load:', error); }

  render() {
    if (this.state.failed) {
      return (
        <div className="flex-1 h-full flex flex-col items-center justify-center gap-3 p-6 bg-zinc-50">
          <p className="text-sm text-zinc-600">This page could not be loaded. Check the connection to the server.</p>
          <button onClick={() => window.location.reload()}
            className="bg-emerald-500 hover:bg-emerald-600 text-white px-3 py-2 rounded-xl flex items-center gap-1.5 text-sm font-medium">
            <RefreshCw className="w-4 h-4" /> Reload
          </button>
        </div>
      );
    }
    return (
      <Suspense fallback={
        <div className="flex-1 h-full flex items-center justify-center p-6">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
        </div>
      }>
        {this.props.children}
      </Suspense>
    );
  }
}
