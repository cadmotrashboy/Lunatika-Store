import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ShieldAlert, RotateCcw, ArrowLeft } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Erro inesperado ao renderizar o painel.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erro capturado pelo ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-black text-[#F5F5DC] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#0A0A0A] border border-[#D30000] p-8 space-y-5 text-center">
            <ShieldAlert className="w-10 h-10 text-[#D30000] mx-auto" />
            <div className="space-y-2">
              <p className="text-xs uppercase tracking-[0.25em] text-[#FFD700]">
                Lunátika Store • Falha de Renderização
              </p>
              <h1 className="text-xl font-bold uppercase tracking-wider text-[#D30000]">
                Erro ao carregar a página
              </h1>
              <p className="text-sm text-[#D30000] bg-black border border-[#D30000]/50 p-3 font-mono break-words">
                {this.state.errorMessage}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-widest px-5 py-3 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Recarregar
              </button>
              <a
                href="/"
                className="inline-flex items-center gap-2 border border-zinc-800 text-[#F5F5DC] text-xs uppercase tracking-widest px-5 py-3 hover:border-[#FFD700]"
              >
                <ArrowLeft className="w-4 h-4" />
                Voltar à Loja
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
