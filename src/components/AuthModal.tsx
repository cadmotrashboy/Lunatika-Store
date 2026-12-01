import { AnimatePresence, motion } from 'framer-motion';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  X,
  Sparkles,
  Lock,
  Mail,
  User,
  Phone,
  MapPin,
  CreditCard,
  Loader2,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { useAuthStore } from '../store/useAuthStore';
import {
  maskCEP,
  maskCPF,
  maskPhone,
  onlyDigits,
  pactSignupSchema,
  type PactSignupFormData,
} from '../utils/brValidation';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthSuccess: () => void;
}

interface ViaCepResponse {
  erro?: boolean;
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
}

export function AuthModal({ open, onClose, onAuthSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');

  // Estado simples para Login
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Estado de carregamento ViaCEP
  const [cepLoading, setCepLoading] = useState(false);
  const [cepError, setCepError] = useState<string | null>(null);
  const lastFetchedCep = useRef<string>('');

  const { signIn, signUp, loading, error, clearError } = useAuthStore();

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setFocus,
    reset,
    formState: { errors },
  } = useForm<PactSignupFormData>({
    resolver: zodResolver(pactSignupSchema),
    mode: 'onBlur',
    defaultValues: {
      nome_completo: '',
      email: '',
      password: '',
      cpf: '',
      telefone: '',
      cep: '',
      rua: '',
      numero: '',
      complemento: '',
      bairro: '',
      cidade: '',
      estado: '',
    },
  });

  const cepValue = watch('cep');

  // Observador de CEP -> ViaCEP automático ao atingir 8 dígitos
  useEffect(() => {
    if (mode !== 'signup') return;
    const digits = onlyDigits(cepValue || '');
    if (digits.length !== 8 || digits === lastFetchedCep.current) {
      if (digits.length < 8) setCepError(null);
      return;
    }

    let cancelled = false;
    const fetchAddress = async () => {
      setCepLoading(true);
      setCepError(null);
      try {
        const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
        if (!res.ok) throw new Error('Falha ao consultar ViaCEP');
        const data: ViaCepResponse = await res.json();

        if (cancelled) return;
        if (data.erro) {
          setCepError('CEP não encontrado no grimório dos Correios.');
          return;
        }

        lastFetchedCep.current = digits;
        setValue('rua', data.logradouro || '', { shouldValidate: true });
        setValue('bairro', data.bairro || '', { shouldValidate: true });
        setValue('cidade', data.localidade || '', { shouldValidate: true });
        setValue('estado', (data.uf || '').toUpperCase(), { shouldValidate: true });

        // Move o foco automaticamente para o campo "Número"
        window.setTimeout(() => {
          setFocus('numero');
        }, 60);
      } catch {
        if (!cancelled) {
          setCepError('Não foi possível consultar o CEP agora. Preencha manualmente.');
        }
      } finally {
        if (!cancelled) setCepLoading(false);
      }
    };

    void fetchAddress();
    return () => {
      cancelled = true;
    };
  }, [cepValue, mode, setValue, setFocus]);

  const switchMode = (nextMode: 'login' | 'signup') => {
    clearError();
    setCepError(null);
    setMode(nextMode);
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await signIn(loginEmail, loginPassword);
    if (ok) {
      onAuthSuccess();
    }
  };

  const handleSignupSubmit = async (data: PactSignupFormData) => {
    const ok = await signUp({
      email: data.email,
      password: data.password,
      nome_completo: data.nome_completo,
      cpf: onlyDigits(data.cpf),
      telefone: onlyDigits(data.telefone),
      cep: onlyDigits(data.cep),
      rua: data.rua,
      numero: data.numero,
      complemento: data.complemento || '',
      bairro: data.bairro,
      cidade: data.cidade,
      estado: data.estado.toUpperCase(),
    });

    if (ok) {
      reset();
      lastFetchedCep.current = '';
      onAuthSuccess();
    }
  };

  const baseInput =
    'w-full rounded-xs border bg-black/80 px-3.5 py-2.5 text-sm text-[#F5F5DC] placeholder:text-[#F5F5DC]/35 transition-all focus:outline-none focus:shadow-[0_0_16px_rgba(224,230,237,0.18)]';

  const fieldBorder = (hasError?: boolean) =>
    hasError
      ? 'border-[#8A0303] focus:border-[#8A0303]'
      : 'border-[#E0E6ED]/15 focus:border-[#E0E6ED]';

  const errorTextClass = 'mt-1 text-[11px] font-medium text-[#C81E1E]';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 px-4 py-6 backdrop-blur-md overflow-y-auto"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            onClick={(e) => e.stopPropagation()}
            className={`relative my-auto w-full rounded-sm border border-[#E0E6ED]/20 bg-[#121212] p-6 sm:p-8 shadow-[0_25px_80px_rgba(0,0,0,0.95)] ${
              mode === 'signup' ? 'max-w-2xl' : 'max-w-md'
            }`}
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
              <div className="mb-5 rounded-xs border border-[#8A0303] bg-[#8A0303]/20 px-4 py-3 text-xs text-[#F5F5DC]">
                {error}
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-[#E0E6ED]/45" />
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="Seu e-mail"
                    className={`${baseInput} ${fieldBorder(false)} pl-10`}
                  />
                </div>

                <div className="relative">
                  <Lock className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-[#E0E6ED]/45" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Sua senha secreta"
                    className={`${baseInput} ${fieldBorder(false)} pl-10`}
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 w-full rounded-xs border border-[#E0E6ED]/30 bg-[#6A0DAD] py-3.5 text-xs font-semibold tracking-[0.26em] uppercase text-white transition-all hover:bg-[#7D14C7] hover:border-[#E0E6ED]/70 disabled:opacity-50 cursor-pointer shadow-[0_0_24px_rgba(106,13,173,0.4)]"
                >
                  {loading ? 'Invocando...' : 'Entrar no Santuário'}
                </button>
              </form>
            ) : (
              <form
                onSubmit={handleSubmit(handleSignupSubmit)}
                noValidate
                className="space-y-4 max-h-[72vh] overflow-y-auto pr-1"
              >
                {/* Dados Pessoais & Acesso */}
                <p className="text-[10px] font-semibold tracking-[0.26em] uppercase text-[#E0E6ED]/55">
                  Identidade & Acesso
                </p>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <div className="relative">
                      <User className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-[#E0E6ED]/45" />
                      <input
                        type="text"
                        placeholder="Nome completo *"
                        {...register('nome_completo')}
                        className={`${baseInput} ${fieldBorder(Boolean(errors.nome_completo))} pl-10`}
                      />
                    </div>
                    {errors.nome_completo && (
                      <p className={errorTextClass}>{errors.nome_completo.message}</p>
                    )}
                  </div>

                  <div>
                    <div className="relative">
                      <CreditCard className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-[#E0E6ED]/45" />
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="CPF (000.000.000-00) *"
                        {...register('cpf', {
                          onChange: (e) => {
                            e.target.value = maskCPF(e.target.value);
                          },
                        })}
                        className={`${baseInput} ${fieldBorder(Boolean(errors.cpf))} pl-10`}
                      />
                    </div>
                    {errors.cpf && (
                      <p className={errorTextClass}>{errors.cpf.message}</p>
                    )}
                  </div>

                  <div>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-[#E0E6ED]/45" />
                      <input
                        type="tel"
                        inputMode="numeric"
                        placeholder="WhatsApp (00) 00000-0000 *"
                        {...register('telefone', {
                          onChange: (e) => {
                            e.target.value = maskPhone(e.target.value);
                          },
                        })}
                        className={`${baseInput} ${fieldBorder(Boolean(errors.telefone))} pl-10`}
                      />
                    </div>
                    {errors.telefone && (
                      <p className={errorTextClass}>{errors.telefone.message}</p>
                    )}
                  </div>

                  <div>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-[#E0E6ED]/45" />
                      <input
                        type="email"
                        placeholder="Seu e-mail *"
                        {...register('email')}
                        className={`${baseInput} ${fieldBorder(Boolean(errors.email))} pl-10`}
                      />
                    </div>
                    {errors.email && (
                      <p className={errorTextClass}>{errors.email.message}</p>
                    )}
                  </div>

                  <div>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-[#E0E6ED]/45" />
                      <input
                        type="password"
                        placeholder="Senha secreta (mín. 6) *"
                        {...register('password')}
                        className={`${baseInput} ${fieldBorder(Boolean(errors.password))} pl-10`}
                      />
                    </div>
                    {errors.password && (
                      <p className={errorTextClass}>{errors.password.message}</p>
                    )}
                  </div>
                </div>

                {/* Endereço de Entrega (ViaCEP) */}
                <div className="pt-2 border-t border-[#E0E6ED]/10">
                  <p className="text-[10px] font-semibold tracking-[0.26em] uppercase text-[#E0E6ED]/55 mb-3">
                    Endereço de Entrega (Preenchimento Automático via CEP)
                  </p>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-6">
                    {/* CEP com indicador místico de carregamento */}
                    <div className="sm:col-span-2">
                      <div className="relative">
                        <MapPin className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-[#E0E6ED]/45" />
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="CEP (00000-000) *"
                          {...register('cep', {
                            onChange: (e) => {
                              e.target.value = maskCEP(e.target.value);
                            },
                          })}
                          className={`${baseInput} ${fieldBorder(Boolean(errors.cep || cepError))} pl-10 pr-9`}
                        />
                        {cepLoading && (
                          <Loader2
                            aria-label="Consultando CEP"
                            className="absolute top-3 right-3 h-4 w-4 animate-spin text-[#E0E6ED] drop-shadow-[0_0_8px_rgba(224,230,237,0.85)]"
                          />
                        )}
                      </div>
                      {(errors.cep || cepError) && (
                        <p className={errorTextClass}>
                          {errors.cep?.message || cepError}
                        </p>
                      )}
                    </div>

                    {/* Rua */}
                    <div className="sm:col-span-4">
                      <input
                        type="text"
                        placeholder="Rua / Logradouro *"
                        {...register('rua')}
                        className={`${baseInput} ${fieldBorder(Boolean(errors.rua))}`}
                      />
                      {errors.rua && (
                        <p className={errorTextClass}>{errors.rua.message}</p>
                      )}
                    </div>

                    {/* Número (recebe foco automático após ViaCEP) */}
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        placeholder="Número *"
                        {...register('numero')}
                        className={`${baseInput} ${fieldBorder(Boolean(errors.numero))}`}
                      />
                      {errors.numero && (
                        <p className={errorTextClass}>{errors.numero.message}</p>
                      )}
                    </div>

                    {/* Complemento */}
                    <div className="sm:col-span-4">
                      <input
                        type="text"
                        placeholder="Complemento (apto, bloco, referência)"
                        {...register('complemento')}
                        className={`${baseInput} ${fieldBorder(false)}`}
                      />
                    </div>

                    {/* Bairro */}
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        placeholder="Bairro *"
                        {...register('bairro')}
                        className={`${baseInput} ${fieldBorder(Boolean(errors.bairro))}`}
                      />
                      {errors.bairro && (
                        <p className={errorTextClass}>{errors.bairro.message}</p>
                      )}
                    </div>

                    {/* Cidade */}
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        placeholder="Cidade *"
                        {...register('cidade')}
                        className={`${baseInput} ${fieldBorder(Boolean(errors.cidade))}`}
                      />
                      {errors.cidade && (
                        <p className={errorTextClass}>{errors.cidade.message}</p>
                      )}
                    </div>

                    {/* Estado (UF) */}
                    <div className="sm:col-span-1">
                      <input
                        type="text"
                        maxLength={2}
                        placeholder="UF *"
                        {...register('estado', {
                          onChange: (e) => {
                            e.target.value = e.target.value
                              .replace(/[^a-zA-Z]/g, '')
                              .toUpperCase()
                              .slice(0, 2);
                          },
                        })}
                        className={`${baseInput} ${fieldBorder(Boolean(errors.estado))} uppercase text-center`}
                      />
                      {errors.estado && (
                        <p className={errorTextClass}>{errors.estado.message}</p>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-3 w-full rounded-xs border border-[#E0E6ED]/30 bg-[#6A0DAD] py-3.5 text-xs font-semibold tracking-[0.26em] uppercase text-white transition-all hover:bg-[#7D14C7] hover:border-[#E0E6ED]/70 disabled:opacity-50 cursor-pointer shadow-[0_0_24px_rgba(106,13,173,0.4)]"
                >
                  {loading ? 'Selando Pacto...' : 'Selar Pacto & Cadastrar'}
                </button>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
