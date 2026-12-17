import React from 'react';
import { CrestSeal } from './CrestOrnaments';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Error inesperado al mostrar la tienda.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary caught UI error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5EFE7] text-[#111111] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#FAF7F2] border border-[#C8A96B]/50 p-8 text-center space-y-4 shadow-sm">
            <CrestSeal size="md" className="mx-auto" />
            <h1 className="font-display text-2xl font-semibold text-[#111111]">
              Recargando Diseños Guillermo
            </h1>
            <p className="text-sm text-[#111111]/70 leading-relaxed">
              Ocurrió un inconveniente momentáneo al cargar la vista. Pulsa el botón para
              restablecer la boutique al instante.
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.reload();
              }}
              className="px-6 py-3 rounded-lg bg-[#111111] hover:bg-[#2a241f] text-[#FAF7F2] text-sm font-semibold transition-colors"
            >
              Recargar tienda
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
