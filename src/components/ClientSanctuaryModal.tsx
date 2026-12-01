import { AnimatePresence, motion } from 'framer-motion';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  X,
  User,
  Package,
  LogOut,
  Truck,
  CheckCircle2,
  Save,
  Sparkles,
  MapPin,
  Loader2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { formatBRL } from '../data/products';
import { useAuthStore } from '../store/useAuthStore';
import {
  maskCEP,
  maskPhone,
  onlyDigits,
  parseStructuredAddress,
  profileAddressSchema,
  type ProfileAddressFormData,
} from '../utils/brValidation';

interface ClientSanctuaryModalProps {
  open: boolean;
  onClose: () => void;
}

interface ViaCepResponse {
  erro?: boolean;
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
}

export function ClientSanctuaryModal({
  open,
  onClose,
}: ClientSanctuaryModalProps) {
  const { user, profile, orders, loading, updateProfile, signOut } =
    useAuthStore();

  const [tab, setTab] = useState<'pedidos' | 'perfil'>('pedidos');
  const [savedNotice, setSavedNotice] = useState(false);
  const [cepLoading, setCepLoading] = useState(false);
  const [cepError, setCepError] = useState<string | null>(null);
  const lastFetchedCep = useRef<string>('');

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setFocus,
    reset,
    formState: { errors },
  } = useForm<ProfileAddressFormData>({
    resolver: zodResolver(profileAddressSchema),
    mode: 'onBlur',
    defaultValues: {
      nome_completo: '',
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

  // Popula formulário com os dados do perfil ao carregar
  useEffect(() => {
    if (profile) {
      const addr = parseStructuredAddress(profile.endereco_padrao);
      lastFetchedCep.current = onlyDigits(addr.cep);
      reset({
        nome_completo: profile.nome_completo || '',
        telefone: maskPhone(profile.telefone || ''),
        cep: addr.cep,
        rua: addr.rua,
        numero: addr.numero,
        complemento: addr.complemento,
        bairro: addr.bairro,
        cidade: addr.cidade,
        estado: addr.estado,
      });
    }
  }, [profile, reset]);

  const cepValue = watch('cep');

  // Autopreenchimento inteligente via ViaCEP ao atingir 8 dígitos
  useEffect(() => {
    if (tab !== 'perfil') return;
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
          setCepError('CEP não encontrado. Verifique os dígitos.');
          return;
        }

        lastFetchedCep.current = digits;
        setValue('rua', data.logradouro || '', { shouldValidate: true });
        setValue('bairro', data.bairro || '', { shouldValidate: true });
        setValue('cidade', data.localidade || '', { shouldValidate: true });
        setValue('estado', (data.uf || '').toUpperCase(), { shouldValidate: true });

        window.setTimeout(() => {
          setFocus('numero');
        }, 60);
      } catch {
        if (!cancelled) {
          setCepError('Erro ao consultar o CEP. Preencha manualmente.');
        }
      } finally {
        if (!cancelled) setCepLoading(false);
      }
    };

    void fetchAddress();
    return () => {
      cancelled = true;
    };
  }, [cepValue, tab, setValue, setFocus]);

  const onSaveProfile = async (data: ProfileAddressFormData) => {
    const structuredAddress = JSON.stringify({
      cep: onlyDigits(data.cep),
      rua: data.rua,
      numero: data.numero,
      complemento: data.complemento || '',
      bairro: data.bairro,
      cidade: data.cidade,
      estado: data.estado.toUpperCase(),
    });

    const ok = await updateProfile({
      nome_completo: data.nome_completo,
      telefone: onlyDigits(data.telefone),
      endereco_padrao: structuredAddress,
    });

    if (ok) {
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
    }
  };

  const handleLogout = async () => {
    await signOut();
    onClose();
  };

  const baseInput =
    'w-full rounded-xs border bg-black/80 px-3.5 py-2.5 text-sm text-[#F5F5DC] placeholder:text-[#F5F5DC]/35 transition-all focus:outline-none focus:shadow-[0_0_16px_rgba(224,230,237,0.18)]';

  const fieldBorder = (hasError?: boolean) =>
    hasError
      ? 'border-[#8A0303] focus:border-[#8A0303]'
      : 'border-[#E0E6ED]/15 focus:border-[#E0E6ED]';

  const errorText = 'mt-1 text-[11px] font-medium text-[#C81E1E]';

  return (
    <AnimatePresence>
      {open && user && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 px-4 py-8 backdrop-blur-md overflow-y-auto"
        >
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-3xl overflow-hidden rounded-sm border border-[#E0E6ED]/20 bg-[#121212] shadow-[0_25px_90px_rgba(0,0,0,0.95)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#E0E6ED]/12 bg-black/70 px-6 py-5">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[10px] tracking-[0.32em] uppercase text-[#E0E6ED]/60">
                  <Sparkles className="h-3 w-3" />
                  <span>Área do Cliente</span>
                </span>
                <h2 className="mt-1 font-display text-xl sm:text-2xl tracking-[0.1em] text-[#F5F5DC]">
                  O SANTUÁRIO
                </h2>
                <p className="text-xs text-[#E0E6ED]/55">{user.email}</p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-xs border border-[#E0E6ED]/20 px-3 py-2 text-[10px] tracking-[0.2em] uppercase text-[#F5F5DC]/75 hover:border-[#8A0303] hover:text-white cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sair</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fechar Santuário"
                  className="p-1.5 text-[#E0E6ED]/65 hover:text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-[#E0E6ED]/12 bg-black/40 px-6">
              <button
                type="button"
                onClick={() => setTab('pedidos')}
                className={`flex items-center gap-2 border-b-2 px-4 py-3.5 text-xs font-medium tracking-[0.2em] uppercase transition-colors cursor-pointer ${
                  tab === 'pedidos'
                    ? 'border-[#6A0DAD] text-white'
                    : 'border-transparent text-[#F5F5DC]/55 hover:text-[#E0E6ED]'
                }`}
              >
                <Package className="h-4 w-4" />
                <span>Grimório de Pedidos ({orders.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setTab('perfil')}
                className={`flex items-center gap-2 border-b-2 px-4 py-3.5 text-xs font-medium tracking-[0.2em] uppercase transition-colors cursor-pointer ${
                  tab === 'perfil'
                    ? 'border-[#6A0DAD] text-white'
                    : 'border-transparent text-[#F5F5DC]/55 hover:text-[#E0E6ED]'
                }`}
              >
                <User className="h-4 w-4" />
                <span>Dados Cadastrais</span>
              </button>
            </div>

            {/* Content */}
            <div className="max-h-[68vh] overflow-y-auto p-6">
              {tab === 'pedidos' ? (
                orders.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-14 text-center">
                    <Package className="h-10 w-10 text-[#E0E6ED]/25" />
                    <p className="mt-4 font-display text-lg text-[#F5F5DC]/85">
                      Seu Grimório de Pedidos está vazio
                    </p>
                    <p className="mt-1 text-xs text-[#F5F5DC]/50">
                      Assim que você invocar uma relíquia, o histórico e o rastreio
                      aparecerão aqui.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {orders.map((order) => (
                      <div
                        key={order.id}
                        className="rounded-xs border border-[#E0E6ED]/15 bg-black/60 p-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <span className="text-[10px] tracking-[0.24em] uppercase text-[#E0E6ED]/55">
                              Pedido #{order.transaction_id}
                            </span>
                            <p className="mt-0.5 text-xs text-[#F5F5DC]/60">
                              {new Date(order.created_at).toLocaleDateString('pt-BR', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </p>
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="rounded-full border border-[#6A0DAD]/60 bg-[#6A0DAD]/20 px-3 py-1 text-[10px] font-semibold tracking-[0.2em] uppercase text-[#E0E6ED]">
                              {order.status}
                            </span>
                            <span className="font-display text-lg text-[#E0E6ED]">
                              {formatBRL(Number(order.value))}
                            </span>
                          </div>
                        </div>

                        <div className="mt-4 flex items-center gap-2 border-t border-[#E0E6ED]/10 pt-3 text-xs text-[#F5F5DC]/75">
                          <Truck className="h-4 w-4 text-[#E0E6ED]/70" />
                          <span>Rastreio SuperFrete:</span>
                          {order.rastreio ? (
                            <span className="font-mono font-semibold text-[#E0E6ED]">
                              {order.rastreio}
                            </span>
                          ) : (
                            <span className="italic text-[#F5F5DC]/45">
                              Aguardando emissão da etiqueta
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : (
                <form
                  onSubmit={handleSubmit(onSaveProfile)}
                  noValidate
                  className="space-y-5"
                >
                  {/* Identidade */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-[10px] tracking-[0.24em] uppercase text-[#E0E6ED]/65 mb-1.5">
                        Nome Completo *
                      </label>
                      <input
                        type="text"
                        placeholder="Seu nome completo"
                        {...register('nome_completo')}
                        className={`${baseInput} ${fieldBorder(Boolean(errors.nome_completo))}`}
                      />
                      {errors.nome_completo && (
                        <p className={errorText}>{errors.nome_completo.message}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-[10px] tracking-[0.24em] uppercase text-[#E0E6ED]/65 mb-1.5">
                        Telefone / WhatsApp *
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        placeholder="(00) 00000-0000"
                        {...register('telefone', {
                          onChange: (e) => {
                            e.target.value = maskPhone(e.target.value);
                          },
                        })}
                        className={`${baseInput} ${fieldBorder(Boolean(errors.telefone))}`}
                      />
                      {errors.telefone && (
                        <p className={errorText}>{errors.telefone.message}</p>
                      )}
                    </div>
                  </div>

                  {/* Endereço Estruturado com ViaCEP */}
                  <div className="border-t border-[#E0E6ED]/10 pt-4">
                    <p className="text-[10px] font-semibold tracking-[0.26em] uppercase text-[#E0E6ED]/60 mb-3">
                      Endereço de Entrega (Autopreenchimento via CEP)
                    </p>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
                      {/* 1. CEP */}
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] tracking-[0.22em] uppercase text-[#E0E6ED]/65 mb-1.5">
                          CEP *
                        </label>
                        <div className="relative">
                          <MapPin className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#E0E6ED]/45" />
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="00000-000"
                            {...register('cep', {
                              onChange: (e) => {
                                e.target.value = maskCEP(e.target.value);
                              },
                            })}
                            className={`${baseInput} ${fieldBorder(Boolean(errors.cep || cepError))} pl-9 pr-9`}
                          />
                          {cepLoading && (
                            <Loader2
                              aria-label="Consultando CEP"
                              className="absolute top-3 right-3 h-4 w-4 animate-spin text-[#E0E6ED] drop-shadow-[0_0_8px_rgba(224,230,237,0.85)]"
                            />
                          )}
                        </div>
                        {(errors.cep || cepError) && (
                          <p className={errorText}>
                            {errors.cep?.message || cepError}
                          </p>
                        )}
                      </div>

                      {/* 2. Rua (Logradouro) */}
                      <div className="sm:col-span-4">
                        <label className="block text-[10px] tracking-[0.22em] uppercase text-[#E0E6ED]/65 mb-1.5">
                          Rua (Logradouro) *
                        </label>
                        <input
                          type="text"
                          placeholder="Nome da rua, avenida..."
                          {...register('rua')}
                          className={`${baseInput} ${fieldBorder(Boolean(errors.rua))}`}
                        />
                        {errors.rua && (
                          <p className={errorText}>{errors.rua.message}</p>
                        )}
                      </div>

                      {/* 3. Número e Complemento */}
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] tracking-[0.22em] uppercase text-[#E0E6ED]/65 mb-1.5">
                          Número *
                        </label>
                        <input
                          type="text"
                          placeholder="Ex: 100"
                          {...register('numero')}
                          className={`${baseInput} ${fieldBorder(Boolean(errors.numero))}`}
                        />
                        {errors.numero && (
                          <p className={errorText}>{errors.numero.message}</p>
                        )}
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-[10px] tracking-[0.22em] uppercase text-[#E0E6ED]/65 mb-1.5">
                          Complemento (opcional)
                        </label>
                        <input
                          type="text"
                          placeholder="Apto, bloco, ponto de referência..."
                          {...register('complemento')}
                          className={`${baseInput} ${fieldBorder(false)}`}
                        />
                      </div>

                      {/* 4. Bairro */}
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] tracking-[0.22em] uppercase text-[#E0E6ED]/65 mb-1.5">
                          Bairro *
                        </label>
                        <input
                          type="text"
                          placeholder="Bairro"
                          {...register('bairro')}
                          className={`${baseInput} ${fieldBorder(Boolean(errors.bairro))}`}
                        />
                        {errors.bairro && (
                          <p className={errorText}>{errors.bairro.message}</p>
                        )}
                      </div>

                      {/* 5. Cidade */}
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] tracking-[0.22em] uppercase text-[#E0E6ED]/65 mb-1.5">
                          Cidade *
                        </label>
                        <input
                          type="text"
                          placeholder="Cidade"
                          {...register('cidade')}
                          className={`${baseInput} ${fieldBorder(Boolean(errors.cidade))}`}
                        />
                        {errors.cidade && (
                          <p className={errorText}>{errors.cidade.message}</p>
                        )}
                      </div>

                      {/* 6. Estado (UF) */}
                      <div className="sm:col-span-1">
                        <label className="block text-[10px] tracking-[0.22em] uppercase text-[#E0E6ED]/65 mb-1.5">
                          UF *
                        </label>
                        <input
                          type="text"
                          maxLength={2}
                          placeholder="SP"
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
                          <p className={errorText}>{errors.estado.message}</p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Ação Salvar Relíquia */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#E0E6ED]/10">
                    {savedNotice ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#E0E6ED]">
                        <CheckCircle2 className="h-4 w-4 text-[#E0E6ED]" />
                        Relíquia salva com sucesso no Santuário.
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#F5F5DC]/45">
                        * Campos obrigatórios para envio via SuperFrete.
                      </span>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="inline-flex items-center justify-center gap-2 rounded-xs border border-[#E0E6ED]/30 bg-[#6A0DAD] px-7 py-3 text-xs font-semibold tracking-[0.24em] uppercase text-white transition-all hover:bg-[#7D14C7] hover:border-[#E0E6ED]/70 cursor-pointer disabled:opacity-50 shadow-[0_0_24px_rgba(106,13,173,0.4)]"
                    >
                      <Save className="h-4 w-4" />
                      <span>{loading ? 'Salvando...' : 'Salvar Relíquia'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
