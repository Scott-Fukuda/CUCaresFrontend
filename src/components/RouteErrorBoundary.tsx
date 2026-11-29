import React from 'react';

interface Props {
  children: React.ReactNode;
  /** Changing this resets the boundary — pass the current path. */
  resetKey?: string;
}

interface State {
  error: Error | null;
}

/**
 * Keeps a crash inside one route from taking down the whole app.
 *
 * React unmounts the entire tree when a render throws and nothing catches it,
 * so until this existed a single bad field on a single record — an opportunity
 * with no description, say — left the user on a blank white page with no way
 * back. The header and nav live outside this boundary, so they stay usable.
 */
class RouteErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Route failed to render:', error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    // Navigating away should clear the error, otherwise the boundary would
    // keep showing it over whatever the user went to next.
    if (prev.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="max-w-xl mx-auto text-center py-16 px-6">
        <h2 className="text-xl font-semibold text-gray-800">This page didn't load</h2>
        <p className="text-gray-500 mt-2">
          Something went wrong displaying this page. The rest of the app still works.
        </p>
        <div className="flex gap-3 justify-center mt-6">
          <button
            onClick={() => this.setState({ error: null })}
            className="px-4 py-2 rounded-lg bg-cornell-red text-white font-medium hover:bg-red-800 transition-colors"
          >
            Try again
          </button>
          <a
            href="/opportunities"
            className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 font-medium hover:bg-gray-50 transition-colors"
          >
            Back to opportunities
          </a>
        </div>
      </div>
    );
  }
}

export default RouteErrorBoundary;
