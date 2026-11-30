import { AnimatePresence, motion } from 'framer-motion';
import { X, Sparkles, Lock, Mail, User, Phone, MapPin } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuthStore } from '../store/useAuthStore';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthSuccess: () => void;
}

export function AuthModal({ open, onClose, onAuthSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nomeCompleto, setNomeCompleto] = useState('');
  const [telefone, setTelefone] = useState('');
  const [enderecoPadrao, setEnderecoPadrao] = useState('');

  const { signIn, signUp, loading, error, clearError } = useAuthStore();

  const switchMode = (nextMode: 'login' | 'signup') => {
    clearError();
    setMode(nextMode);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const ok =
      mode === 'login'
        ? await signIn(email, password)
        : await signUp({
            email,
            password,
            nome_completo: nomeCompleto,
            telefone,
            endereco_padrao: enderecoPadrao,
          });

    if (ok) {
      onAuthSuccess();
    }
  };

  const inputClass =
    'w-full rounded-xs border border-[#E0E6ED]/15 bg-black/80 pl-10 pr-4 py-3 text-sm text-[#F5F5DC] placeholder:text-[#F5F5DC]/35 transition-colors focus:border-[#E0E6ED] focus:outline-none focus:shadow-[0_0_16px_rgba(224,230,237,0.18)]';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 px-4 py-8 backdrop-blur-md overflow-y-auto"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md rounded-sm border border-[#E0E6ED]/20 bg-[#121212] p-7 sm:p-8 shadow-[0_25px_80px_rgba(0,0,0,0.95)]"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="absolute top-5 right-5 text-[#E0E6ED]/60 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="mb-6 text-center">
              <span className="inline-flex items-center gap-1.5 text-[10px] tracking-[0.34em] uppercase text-[#E0E6ED]/65">
                <Sparkles className="h-3 w-3" />
                <span>Portal do Santuário</span>
              </span>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-[0.08em] text-[#F5F5DC]">
                {mode === 'login' ? 'ENTRAR NA NOITE' : 'ASSINAR O PACTO'}
              </h2>
            </div>

            {/* Mode Tabs */}
            <div className="mb-6 grid grid-cols-2 rounded-xs border border-[#E0E6ED]/15 bg-black/60 p-1">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2 text-[11px] font-semibold tracking-[0.22em] uppercase transition-all cursor-pointer rounded-xs ${
                  mode === 'login'
                    ? 'bg-[#6A0DAD] text-white shadow-[0_0_16px_rgba(106,13,173,0.45)]'
                    : 'text-[#F5F5DC]/60 hover:text-[#E0E6ED]'
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`py-2 text-[11px] font-semibold tracking-[0.22em] uppercase transition-all cursor-pointer rounded-xs ${
                  mode === 'signup'
                    ? 'bg-[#6A0DAD] text-white shadow-[0_0_16px_rgba(106,13,173,0.45)]'
                    : 'text-[#F5F5DC]/60 hover:text-[#E0E6ED]'
                }`}
              >
                Assinar o Pacto
              </button>
            </div>

            {error && (
              <div className="mb-5 rounded-xs border border-[#8A0303]/70 bg-[#8A0303]/20 px-4 py-3 text-xs text-[#F5F5DC]">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[#E0E6ED]/45" />
                    <input
                      type="text"
                      required
                      value={nomeCompleto}
                      onChange={(e) => setNomeCompleto(e.target.value)}
                      placeholder="Nome completo"
                      className={inputClass}
                    />
                  </div>

                  <div className="relative">
                    <Phone className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[#E0E6ED]/45" />
                    <input
                      type="tel"
                      required
                      value={telefone}
                      onChange={(e) => setTelefone(e.target.value)}
                      placeholder="WhatsApp (ex: 5511999999999)"
                      className={inputClass}
                    />
                  </div>

                  <div className="relative">
                    <MapPin className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[#E0E6ED]/45" />
                    <input
                      type="text"
                      value={enderecoPadrao}
                      onChange={(e) => setEnderecoPadrao(e.target.value)}
                      placeholder="Endereço padrão de entrega"
                      className={inputClass}
                    />
                  </div>
                </>
              )}

              <div className="relative">
                <Mail className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[#E0E6ED]/45" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Seu e-mail"
                  className={inputClass}
                />
              </div>

              <div className="relative">
                <Lock className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[#E0E6ED]/45" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Sua senha secreta"
                  className={inputClass}
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-2 w-full rounded-xs border border-[#E0E6ED]/30 bg-[#6A0DAD] py-3.5 text-xs font-semibold tracking-[0.26em] uppercase text-white transition-all hover:bg-[#7D14C7] hover:border-[#E0E6ED]/70 disabled:opacity-50 cursor-pointer shadow-[0_0_24px_rgba(106,13,173,0.4)]"
              >
                {loading
                  ? 'Invocando...'
                  : mode === 'login'
                  ? 'Entrar no Santuário'
                  : 'Selar Pacto & Cadastrar'}
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
