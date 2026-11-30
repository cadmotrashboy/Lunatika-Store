import { AnimatePresence, motion } from 'framer-motion';
import { X, Plus, Minus, Trash2, ShoppingBag } from 'lucide-react';
import { formatBRL, type Product } from '../data/products';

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
}

export function CartDrawer({
  open,
  items,
  onClose,
  onUpdateQty,
  onRemove,
}: CartDrawerProps) {
  const subtotal = items.reduce(
    (acc, item) => acc + item.product.price * item.quantity,
    0
  );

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
                <button
                  type="button"
                  onClick={() => {
                    window.alert(
                      'Ritual de checkout iniciado! Em breve sua relíquia partirá do santuário.'
                    );
                  }}
                  className="mt-4 w-full rounded-xs border border-[#E0E6ED]/30 bg-[#8A0303] py-3.5 text-xs font-semibold tracking-[0.26em] uppercase text-[#F5F5DC] transition-all hover:bg-[#A30505] hover:border-[#E0E6ED]/70 cursor-pointer"
                >
                  Finalizar Invocação
                </button>
              </div>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
