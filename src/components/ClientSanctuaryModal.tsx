import { AnimatePresence, motion } from 'framer-motion';
import {
  X,
  User,
  Package,
  LogOut,
  Truck,
  CheckCircle2,
  Save,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { formatBRL } from '../data/products';
import { useAuthStore } from '../store/useAuthStore';

interface ClientSanctuaryModalProps {
  open: boolean;
  onClose: () => void;
}

export function ClientSanctuaryModal({
  open,
  onClose,
}: ClientSanctuaryModalProps) {
  const { user, profile, orders, loading, updateProfile, signOut } =
    useAuthStore();

  const [tab, setTab] = useState<'pedidos' | 'perfil'>('pedidos');
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [endereco, setEndereco] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (profile) {
      setNome(profile.nome_completo || '');
      setTelefone(profile.telefone || '');
      setEndereco(profile.endereco_padrao || '');
    }
  }, [profile]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await updateProfile({
      nome_completo: nome,
      telefone,
      endereco_padrao: endereco,
    });
    if (ok) {
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    }
  };

  const handleLogout = async () => {
    await signOut();
    onClose();
  };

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
            <div className="max-h-[65vh] overflow-y-auto p-6">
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
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div>
                    <label className="block text-[10px] tracking-[0.24em] uppercase text-[#E0E6ED]/65 mb-1.5">
                      Nome Completo
                    </label>
                    <input
                      type="text"
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      className="w-full rounded-xs border border-[#E0E6ED]/15 bg-black/80 px-4 py-3 text-sm text-[#F5F5DC] focus:border-[#E0E6ED] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] tracking-[0.24em] uppercase text-[#E0E6ED]/65 mb-1.5">
                      Telefone / WhatsApp
                    </label>
                    <input
                      type="tel"
                      value={telefone}
                      onChange={(e) => setTelefone(e.target.value)}
                      className="w-full rounded-xs border border-[#E0E6ED]/15 bg-black/80 px-4 py-3 text-sm text-[#F5F5DC] focus:border-[#E0E6ED] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] tracking-[0.24em] uppercase text-[#E0E6ED]/65 mb-1.5">
                      Endereço Padrão
                    </label>
                    <textarea
                      rows={3}
                      value={endereco}
                      onChange={(e) => setEndereco(e.target.value)}
                      className="w-full rounded-xs border border-[#E0E6ED]/15 bg-black/80 px-4 py-3 text-sm text-[#F5F5DC] focus:border-[#E0E6ED] focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    {savedNotice ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#E0E6ED]">
                        <CheckCircle2 className="h-4 w-4" />
                        Dados atualizados no Santuário.
                      </span>
                    ) : (
                      <span />
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="inline-flex items-center gap-2 rounded-xs border border-[#E0E6ED]/30 bg-[#6A0DAD] px-6 py-3 text-xs font-semibold tracking-[0.24em] uppercase text-white hover:bg-[#7D14C7] cursor-pointer disabled:opacity-50"
                    >
                      <Save className="h-4 w-4" />
                      <span>Salvar Alterações</span>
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
