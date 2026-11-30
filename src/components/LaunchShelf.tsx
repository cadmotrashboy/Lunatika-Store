import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, ShoppingBag, Check } from 'lucide-react';
import { useRef, useState } from 'react';
import { LAUNCH_PRODUCTS, formatBRL, type Product } from '../data/products';

interface LaunchShelfProps {
  activeCategory: string | null;
  onClearCategory: () => void;
  onAddToCart: (product: Product) => void;
}

export function LaunchShelf({
  activeCategory,
  onClearCategory,
  onAddToCart,
}: LaunchShelfProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [flashingId, setFlashingId] = useState<string | null>(null);

  const filteredProducts = activeCategory
    ? LAUNCH_PRODUCTS.filter((p) => p.category === activeCategory)
    : LAUNCH_PRODUCTS;

  const scroll = (direction: 'left' | 'right') => {
    if (!scrollRef.current) return;
    const offset = direction === 'left' ? -360 : 360;
    scrollRef.current.scrollBy({ left: offset, behavior: 'smooth' });
  };

  const handleAdd = (product: Product) => {
    setFlashingId(product.id);
    onAddToCart(product);
    window.setTimeout(() => {
      setFlashingId((curr) => (curr === product.id ? null : curr));
    }, 900);
  };

  return (
    <section
      id="lancamentos"
      className="bg-parchment-cosmic relative z-20 border-y border-[#E0E6ED]/10 py-24 sm:py-32"
    >
      <div className="mx-auto max-w-7xl px-6 lg:px-10">
        {/* Header + Carousel Controls */}
        <div className="mb-12 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="text-[11px] font-medium tracking-[0.36em] uppercase text-[#E0E6ED]/60">
              Recém-Invocados
            </span>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-semibold tracking-[0.08em] text-[#F5F5DC]">
              PRATELEIRA DE LANÇAMENTOS
            </h2>
            {activeCategory && (
              <div className="mt-3 flex items-center gap-3">
                <span className="text-xs text-[#E0E6ED]/70">
                  Filtrando por categoria selecionada
                </span>
                <button
                  type="button"
                  onClick={onClearCategory}
                  className="text-xs tracking-[0.18em] uppercase text-[#E0E6ED] underline underline-offset-4 hover:text-white cursor-pointer"
                >
                  Ver todas
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => scroll('left')}
              aria-label="Produtos anteriores"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-[#E0E6ED]/20 bg-black/60 text-[#E0E6ED] transition-all hover:border-[#E0E6ED]/60 hover:bg-[#1A1A1A] cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => scroll('right')}
              aria-label="Próximos produtos"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-[#E0E6ED]/20 bg-black/60 text-[#E0E6ED] transition-all hover:border-[#E0E6ED]/60 hover:bg-[#1A1A1A] cursor-pointer"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Horizontal Levitating Product Shelf */}
        <div
          ref={scrollRef}
          className="flex gap-7 overflow-x-auto pb-6 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {filteredProducts.map((product, idx) => {
            const isFlashing = flashingId === product.id;

            return (
              <motion.article
                key={product.id}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.6, delay: idx * 0.08 }}
                className="group relative flex w-[290px] sm:w-[320px] shrink-0 snap-start flex-col justify-between rounded-sm border border-[#E0E6ED]/10 bg-black/55 p-5 backdrop-blur-sm transition-all duration-500 hover:border-[#E0E6ED]/35 hover:bg-black/80"
              >
                {/* Badge */}
                {product.badge && (
                  <span className="absolute top-4 left-4 z-20 rounded-xs bg-[#8A0303] px-2.5 py-1 text-[9px] font-semibold tracking-[0.22em] uppercase text-[#F5F5DC] shadow-[0_0_14px_rgba(138,3,3,0.65)]">
                    {product.badge}
                  </span>
                )}

                {/* Levitating Cutout Stage with Hover Reveal */}
                <div className="relative mb-5 aspect-[3/4] w-full overflow-hidden rounded-xs bg-black">
                  {/* Subtle Moonlight Pedestal Glow */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-3 left-1/2 h-10 w-3/4 -translate-x-1/2 rounded-full bg-[#E0E6ED]/15 blur-xl transition-all duration-500 group-hover:bg-[#6A0DAD]/25 group-hover:w-4/5"
                  />

                  {/* Default Image (Levitating) */}
                  <img
                    src={product.image}
                    alt={product.name}
                    className="absolute inset-0 h-full w-full object-cover object-center mix-blend-lighten transition-all duration-700 group-hover:scale-105 group-hover:opacity-0"
                  />

                  {/* Hover Reveal Image (Model wearing tee / Mystical steam on mug / Macro 3D) */}
                  <img
                    src={product.hoverImage}
                    alt={`${product.name} — ${product.hoverHint}`}
                    className="absolute inset-0 h-full w-full object-cover object-center opacity-0 scale-105 transition-all duration-700 group-hover:scale-100 group-hover:opacity-100"
                  />

                  {/* Subtle Hover Hint Pill */}
                  <span className="pointer-events-none absolute bottom-3 right-3 rounded-full border border-[#E0E6ED]/25 bg-black/75 px-2.5 py-1 text-[9px] tracking-[0.2em] uppercase text-[#E0E6ED]/80 opacity-0 backdrop-blur-md transition-opacity duration-500 group-hover:opacity-100">
                    {product.hoverHint}
                  </span>
                </div>

                {/* Minimal Product Info */}
                <div className="flex flex-col flex-1 justify-between">
                  <div>
                    <p className="text-[10px] tracking-[0.24em] uppercase text-[#E0E6ED]/50">
                      {product.categoryLabel}
                    </p>
                    <h3 className="mt-1 font-display text-lg font-medium tracking-[0.04em] text-[#F5F5DC] group-hover:text-white transition-colors">
                      {product.name}
                    </h3>
                  </div>

                  <div className="mt-4 flex items-baseline gap-2.5">
                    <span className="text-base font-semibold tracking-wide text-[#E0E6ED]">
                      {formatBRL(product.price)}
                    </span>
                    {product.originalPrice && (
                      <span className="text-xs text-[#F5F5DC]/40 line-through">
                        {formatBRL(product.originalPrice)}
                      </span>
                    )}
                  </div>

                  {/* Buy Button with Silver-Glow Micro-Interaction */}
                  <button
                    type="button"
                    onClick={() => handleAdd(product)}
                    className={`relative mt-5 flex w-full items-center justify-center gap-2 overflow-hidden rounded-xs border py-3 text-[11px] font-semibold tracking-[0.24em] uppercase transition-all duration-300 cursor-pointer ${
                      isFlashing
                        ? 'border-[#E0E6ED] bg-[#E0E6ED]/20 text-white shadow-[0_0_25px_rgba(224,230,237,0.55)]'
                        : 'border-[#E0E6ED]/25 bg-[#1A1A1A] text-[#F5F5DC] hover:border-[#E0E6ED]/70 hover:bg-[#6A0DAD] hover:text-white'
                    }`}
                  >
                    {isFlashing && (
                      <span
                        aria-hidden="true"
                        className="animate-silver-flash pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/80 to-transparent"
                      />
                    )}
                    {isFlashing ? (
                      <>
                        <Check className="h-4 w-4 text-[#E0E6ED]" />
                        <span>Invocado ao Carrinho</span>
                      </>
                    ) : (
                      <>
                        <ShoppingBag className="h-3.5 w-3.5" />
                        <span>Adicionar ao Carrinho</span>
                      </>
                    )}
                  </button>
                </div>
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
