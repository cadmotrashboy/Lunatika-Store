import { AnimatePresence, motion } from 'framer-motion';
import { X, Plus, Minus, Trash2, ShoppingBag, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { formatBRL, type Product } from '../data/products';
import { useAuthStore } from '../store/useAuthStore';

export interface CartItem {
  product: Product;
  quantity: number;
}

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  onClose: () => void;
  onUpdateQty: (id: string, delta: number) => void;
  onRemove: (id: string) => void;
  onRequireAuth: () => void;
}

export function CartDrawer({
  open,
  items,
  onClose,
  onUpdateQty,
  onRemove,
  onRequireAuth,
}: CartDrawerProps) {
  const { user, profile } = useAuthStore();
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const subtotal = items.reduce(
    (acc, item) => acc + item.product.price * item.quantity,
    0
  );

  const handleCheckout = async () => {
    setCheckoutError(null);
    if (!user) {
      onClose();
      onRequireAuth();
      return;
    }

    const cpf = (profile?.cpf || (user.user_metadata?.cpf as string) || '').replace(/\D/g, '');
    const telefone = (profile?.telefone || (user.user_metadata?.telefone as string) || '').replace(/\D/g, '');
    const nome = profile?.nome_completo || (user.user_metadata?.nome_completo as string) || 'Cliente Lunátika';

    if (cpf.length !== 11 && cpf.length !== 14) {
      setCheckoutError('Complete seu CPF no cadastro para gerar o pagamento PIX/Cartão.');
      return;
    }

    setCheckoutLoading(true);
    try {
      const descricao = items
        .map((i) => `${i.quantity}x ${i.product.name}`)
        .join(', ');

      const res = await fetch('/api/pagamentos/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome_completo: nome,
          cpf,
          email: user.email || '',
          telefone: telefone || '11999999999',
          valor: subtotal,
          descricao,
          billing_type: 'UNDEFINED',
          user_id: user.id,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Não foi possível gerar o link de pagamento.');
      }

      if (data.invoice_url) {
        window.open(data.invoice_url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : 'Erro ao conectar com o Asaas.'
      );
    } finally {
      setCheckoutLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm"
          />

          {/* Drawer */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 260 }}
            className="fixed top-0 right-0 bottom-0 z-50 flex w-full max-w-md flex-col border-l border-[#E0E6ED]/15 bg-[#08090D] shadow-[-20px_0_60px_rgba(0,0,0,0.9)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#E0E6ED]/12 px-6 py-5">
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="h-4 w-4 text-[#E0E6ED]" />
                <h2 className="font-display text-base tracking-[0.22em] uppercase text-[#F5F5DC]">
                  Seu Altar ({items.reduce((a, b) => a + b.quantity, 0)})
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar carrinho"
                className="p-1.5 text-[#E0E6ED]/70 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Items */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {items.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <ShoppingBag className="h-10 w-10 text-[#E0E6ED]/25" />
                  <p className="mt-4 font-display text-lg text-[#F5F5DC]/80">
                    Nenhuma relíquia invocada
                  </p>
                  <p className="mt-1 text-xs text-[#F5F5DC]/50">
                    Explore a noite e adicione peças ao seu altar.
                  </p>
                </div>
              ) : (
                <ul className="space-y-5">
                  {items.map(({ product, quantity }) => (
                    <li
                      key={product.id}
                      className="flex gap-4 border-b border-[#E0E6ED]/10 pb-5"
                    >
                      <img
                        src={product.image}
                        alt={product.name}
                        className="h-24 w-20 rounded-xs border border-[#E0E6ED]/15 bg-black object-cover"
                      />
                      <div className="flex flex-1 flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-display text-sm text-[#F5F5DC]">
                              {product.name}
                            </h3>
                            <button
                              type="button"
                              onClick={() => onRemove(product.id)}
                              aria-label="Remover item"
                              className="text-[#F5F5DC]/40 hover:text-[#8A0303] cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#E0E6ED]/55">
                            {product.categoryLabel}
                          </p>
                        </div>

                        <div className="flex items-center justify-between">
                          <div className="flex items-center border border-[#E0E6ED]/20 rounded-xs">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(product.id, -1)}
                              className="p-1.5 text-[#E0E6ED]/80 hover:text-white cursor-pointer"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="px-2.5 text-xs text-[#F5F5DC]">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(product.id, 1)}
                              className="p-1.5 text-[#E0E6ED]/80 hover:text-white cursor-pointer"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                          <span className="text-sm font-semibold text-[#E0E6ED]">
                            {formatBRL(product.price * quantity)}
                          </span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Footer */}
            {items.length > 0 && (
              <div className="border-t border-[#E0E6ED]/12 bg-black/80 px-6 py-5">
                <div className="flex items-center justify-between text-sm">
                  <span className="tracking-[0.18em] uppercase text-[#F5F5DC]/70">
                    Subtotal
                  </span>
                  <span className="font-display text-xl text-[#E0E6ED]">
                    {formatBRL(subtotal)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#F5F5DC]/45">
                  Frete calculado no ritual de finalização.
                </p>
                {checkoutError && (
                  <p className="mt-2 text-xs font-medium text-[#D30000]">
                    {checkoutError}
                  </p>
                )}
                <button
                  type="button"
                  disabled={checkoutLoading}
                  onClick={handleCheckout}
                  className="btn-acid mt-4 flex w-full items-center justify-center gap-2 py-3.5 text-xs tracking-[0.24em] uppercase cursor-pointer disabled:opacity-50"
                >
                  {checkoutLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Gerando PIX / Cartão...</span>
                    </>
                  ) : (
                    <span>Finalizar Invocação (PIX / Cartão)</span>
                  )}
                </button>
              </div>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
