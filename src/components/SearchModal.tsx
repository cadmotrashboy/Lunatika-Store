import { AnimatePresence, motion } from 'framer-motion';
import { Search, X, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { LAUNCH_PRODUCTS, formatBRL, type Product } from '../data/products';

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  onAddToCart: (product: Product) => void;
}

export function SearchModal({ open, onClose, onAddToCart }: SearchModalProps) {
  const [query, setQuery] = useState('');

  const results = LAUNCH_PRODUCTS.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.categoryLabel.toLowerCase().includes(q) ||
      p.subtitle.toLowerCase().includes(q)
    );
  });

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/85 px-4 pt-24 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl overflow-hidden rounded-sm border border-[#E0E6ED]/20 bg-[#0B0F19] shadow-[0_25px_80px_rgba(0,0,0,0.95)]"
          >
            <div className="flex items-center gap-3 border-b border-[#E0E6ED]/15 px-5 py-4">
              <Search className="h-5 w-5 text-[#E0E6ED]/65" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar camisetas, canecas, esculturas 3D..."
                className="flex-1 bg-transparent text-sm text-[#F5F5DC] placeholder:text-[#F5F5DC]/40 focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar busca"
                className="p-1 text-[#E0E6ED]/65 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-4">
              {results.length === 0 ? (
                <p className="py-10 text-center text-sm text-[#F5F5DC]/50">
                  Nenhuma relíquia encontrada nas sombras para "{query}".
                </p>
              ) : (
                <ul className="divide-y divide-[#E0E6ED]/10">
                  {results.map((product) => (
                    <li
                      key={product.id}
                      className="flex items-center justify-between gap-4 py-3.5 px-2 hover:bg-white/5 rounded-xs transition-colors"
                    >
                      <div className="flex items-center gap-4">
                        <img
                          src={product.image}
                          alt={product.name}
                          className="h-14 w-12 rounded-xs bg-black object-cover border border-[#E0E6ED]/15"
                        />
                        <div>
                          <h3 className="font-display text-sm text-[#F5F5DC]">
                            {product.name}
                          </h3>
                          <p className="text-[11px] text-[#E0E6ED]/55">
                            {product.categoryLabel} • {formatBRL(product.price)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onAddToCart(product);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xs border border-[#E0E6ED]/25 bg-[#1A1A1A] px-3 py-2 text-[10px] font-semibold tracking-[0.2em] uppercase text-[#F5F5DC] hover:bg-[#6A0DAD] hover:border-[#E0E6ED]/60 cursor-pointer"
                      >
                        <ShoppingBag className="h-3 w-3" />
                        <span>Invocar</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
