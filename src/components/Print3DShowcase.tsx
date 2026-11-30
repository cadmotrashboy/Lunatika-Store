import { motion, AnimatePresence } from 'framer-motion';
import { Rotate3d, Layers, Sparkles, ShoppingBag, Check } from 'lucide-react';
import { useState } from 'react';
import {
  PRINT_3D_ANGLES,
  LAUNCH_PRODUCTS,
  formatBRL,
  type Product,
} from '../data/products';

interface Print3DShowcaseProps {
  onAddToCart: (product: Product) => void;
}

export function Print3DShowcase({ onAddToCart }: Print3DShowcaseProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [addedFlash, setAddedFlash] = useState(false);

  const currentAngle = PRINT_3D_ANGLES[activeIdx];
  const featured3D =
    LAUNCH_PRODUCTS.find((p) => p.id === 'escultura-draco-obelisk') ??
    LAUNCH_PRODUCTS[2];

  const handleCycleAngle = () => {
    setActiveIdx((prev) => (prev + 1) % PRINT_3D_ANGLES.length);
  };

  const handleAddFeatured = () => {
    setAddedFlash(true);
    onAddToCart(featured3D);
    window.setTimeout(() => setAddedFlash(false), 950);
  };

  return (
    <section
      id="impressao-3d"
      className="relative z-20 w-full overflow-hidden bg-black py-24 sm:py-36"
    >
      {/* Subtle Midnight & Amethyst Backlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/4 h-[520px] w-[520px] -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(106,13,173,0.14)_0%,rgba(11,15,25,0.4)_45%,transparent_72%)] blur-3xl"
      />

      <div className="mx-auto max-w-7xl px-6 lg:px-10">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          {/* Left: Interactive Multi-Angle / 360° Resin Stage */}
          <div className="lg:col-span-7">
            <div className="relative overflow-hidden rounded-sm border border-[#E0E6ED]/15 bg-[#06070A] moonlight-glow">
              {/* Top HUD Bar */}
              <div className="flex items-center justify-between border-b border-[#E0E6ED]/10 bg-black/70 px-5 py-3 backdrop-blur-md">
                <div className="flex items-center gap-2 text-[11px] tracking-[0.26em] uppercase text-[#E0E6ED]/80">
                  <Rotate3d className="h-4 w-4 text-[#E0E6ED]" />
                  <span>Inspeção 360° • {currentAngle.label}</span>
                </div>
                <span className="font-mono text-xs text-[#E0E6ED]/60">
                  {currentAngle.angle}
                </span>
              </div>

              {/* Image Viewport */}
              <div
                onClick={handleCycleAngle}
                title="Clique para alternar o ângulo da escultura"
                className="group relative aspect-[4/3] w-full cursor-pointer overflow-hidden bg-black"
              >
                <AnimatePresence mode="wait">
                  <motion.img
                    key={currentAngle.id}
                    src={currentAngle.image}
                    alt={`Draco do Obelisco Lunar — ${currentAngle.label}`}
                    initial={{ opacity: 0, scale: 1.04 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    transition={{ duration: 0.45, ease: 'easeOut' }}
                    className="h-full w-full object-cover object-center"
                  />
                </AnimatePresence>

                {/* Directional Moonlight Rim Overlay */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-black/70 via-transparent to-[#E0E6ED]/5"
                />

                {/* Bottom Caption */}
                <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-4">
                  <p className="max-w-md rounded-xs border border-[#E0E6ED]/15 bg-black/75 px-4 py-2.5 text-xs leading-relaxed text-[#F5F5DC]/85 backdrop-blur-md">
                    {currentAngle.detail}
                  </p>
                  <span className="hidden sm:inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#E0E6ED]/25 bg-black/80 px-3 py-1.5 text-[10px] tracking-[0.2em] uppercase text-[#E0E6ED]/80">
                    Clique para girar
                  </span>
                </div>
              </div>

              {/* Angle Selector Thumbnails */}
              <div className="grid grid-cols-3 border-t border-[#E0E6ED]/10 bg-[#0B0F19]/60">
                {PRINT_3D_ANGLES.map((angle, idx) => {
                  const active = idx === activeIdx;
                  return (
                    <button
                      key={angle.id}
                      type="button"
                      onClick={() => setActiveIdx(idx)}
                      className={`flex items-center justify-center gap-2 py-3.5 text-[11px] font-medium tracking-[0.2em] uppercase transition-all cursor-pointer ${
                        active
                          ? 'bg-[#E0E6ED]/12 text-white border-t-2 border-[#E0E6ED]'
                          : 'text-[#F5F5DC]/55 hover:text-[#E0E6ED] hover:bg-white/5 border-t-2 border-transparent'
                      }`}
                    >
                      <span>{angle.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Editorial Details & Specs */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-[#6A0DAD]/50 bg-[#6A0DAD]/15 px-3.5 py-1 text-[10px] font-semibold tracking-[0.28em] uppercase text-[#E0E6ED]">
              <Sparkles className="h-3 w-3" />
              <span>Forja 3D • Edição de Colecionador</span>
            </div>

            <h2 className="mt-5 font-display text-3xl sm:text-5xl font-semibold leading-tight tracking-[0.06em] text-[#F5F5DC]">
              DRACO DO OBELISCO LUNAR
            </h2>

            <p className="mt-5 text-sm sm:text-base font-light leading-relaxed text-[#F5F5DC]/75">
              Esculpida digitalmente e materializada em resina fotopolímera 8K de ultra-alta
              definição. Cada escama, runa lunar e dobra das asas é revelada sob iluminação
              direcional com acabamento manual em dry-brush prata envelhecida.
            </p>

            {/* Technical Specs Grid */}
            <div className="mt-8 grid grid-cols-2 gap-4 border-y border-[#E0E6ED]/12 py-6">
              <div>
                <span className="flex items-center gap-1.5 text-[10px] tracking-[0.24em] uppercase text-[#E0E6ED]/55">
                  <Layers className="h-3.5 w-3.5" /> Precisão
                </span>
                <p className="mt-1 font-display text-lg text-[#F5F5DC]">22 Mícrons (8K)</p>
              </div>
              <div>
                <span className="text-[10px] tracking-[0.24em] uppercase text-[#E0E6ED]/55">
                  Material
                </span>
                <p className="mt-1 font-display text-lg text-[#F5F5DC]">Resina Ônix UV</p>
              </div>
              <div>
                <span className="text-[10px] tracking-[0.24em] uppercase text-[#E0E6ED]/55">
                  Dimensões
                </span>
                <p className="mt-1 font-display text-lg text-[#F5F5DC]">24cm × 16cm</p>
              </div>
              <div>
                <span className="text-[10px] tracking-[0.24em] uppercase text-[#E0E6ED]/55">
                  Tiragem
                </span>
                <p className="mt-1 font-display text-lg text-[#F5F5DC]">50 Numeradas</p>
              </div>
            </div>

            {/* Price & CTA */}
            <div className="mt-8 flex flex-col sm:flex-row sm:items-center gap-5">
              <div>
                <span className="block text-[10px] tracking-[0.24em] uppercase text-[#E0E6ED]/55">
                  Valor da Relíquia
                </span>
                <div className="flex items-baseline gap-2.5">
                  <span className="font-display text-3xl font-semibold text-[#E0E6ED]">
                    {formatBRL(featured3D.price)}
                  </span>
                  {featured3D.originalPrice && (
                    <span className="text-sm text-[#F5F5DC]/40 line-through">
                      {formatBRL(featured3D.originalPrice)}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleAddFeatured}
                className={`relative flex-1 inline-flex items-center justify-center gap-2.5 overflow-hidden rounded-xs border px-7 py-4 text-xs font-semibold tracking-[0.25em] uppercase transition-all duration-300 cursor-pointer ${
                  addedFlash
                    ? 'border-[#E0E6ED] bg-[#E0E6ED]/20 text-white shadow-[0_0_28px_rgba(224,230,237,0.55)]'
                    : 'border-[#E0E6ED]/30 bg-[#8A0303] text-[#F5F5DC] hover:bg-[#A30505] hover:border-[#E0E6ED]/70'
                }`}
              >
                {addedFlash && (
                  <span
                    aria-hidden="true"
                    className="animate-silver-flash pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/80 to-transparent"
                  />
                )}
                {addedFlash ? (
                  <>
                    <Check className="h-4 w-4 text-[#E0E6ED]" />
                    <span>Escultura Invocada</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="h-4 w-4" />
                    <span>Reservar Escultura</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
