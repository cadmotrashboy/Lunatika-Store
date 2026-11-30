import { motion } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import { CATEGORY_RELICS, type CategoryRelic } from '../data/products';

interface RelicsCategoriesProps {
  onSelectCategory: (category: CategoryRelic['id']) => void;
}

export function RelicsCategories({ onSelectCategory }: RelicsCategoriesProps) {
  return (
    <section
      id="reliquias"
      className="relative z-20 bg-gradient-to-b from-black via-[#0B0F19]/40 to-[#08090D] py-24 sm:py-32"
    >
      <div className="mx-auto max-w-7xl px-6 lg:px-10">
        {/* Section Header */}
        <div className="mb-16 flex flex-col items-center text-center">
          <span className="text-[11px] font-medium tracking-[0.38em] uppercase text-[#E0E6ED]/60">
            Grimório de Categorias
          </span>
          <h2 className="mt-3 font-display text-3xl sm:text-5xl font-semibold tracking-[0.1em] text-[#F5F5DC]">
            RELÍQUIAS
          </h2>
          <div className="mt-5 flex items-center gap-3">
            <span className="h-[1px] w-12 bg-gradient-to-r from-transparent to-[#E0E6ED]/40" />
            <span className="h-1.5 w-1.5 rotate-45 bg-[#E0E6ED]/70" />
            <span className="h-[1px] w-12 bg-gradient-to-l from-transparent to-[#E0E6ED]/40" />
          </div>
        </div>

        {/* 3 Vertical Editorial Cards */}
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          {CATEGORY_RELICS.map((relic, idx) => (
            <motion.button
              key={relic.id}
              type="button"
              onClick={() => onSelectCategory(relic.id)}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ duration: 0.75, delay: idx * 0.14 }}
              className="group relative flex aspect-[3/4] w-full flex-col justify-end overflow-hidden rounded-sm border border-[#E0E6ED]/12 bg-[#121212] text-left cursor-pointer transition-all duration-500 hover:border-[#E0E6ED]/45 hover:shadow-[0_0_50px_-12px_rgba(224,230,237,0.28)]"
            >
              {/* Background Image */}
              <img
                src={relic.image}
                alt={relic.title}
                className="absolute inset-0 h-full w-full object-cover object-center transition-all duration-700 group-hover:scale-105 group-hover:brightness-75"
              />

              {/* Base Dark Gradient */}
              <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-black/15 transition-opacity duration-500 group-hover:opacity-95" />

              {/* Animated Nocturnal Mist Revealed on Hover */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-700 group-hover:opacity-100"
              >
                <div className="animate-mist absolute -bottom-12 -left-12 h-64 w-[140%] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(224,230,237,0.22)_0%,rgba(106,13,173,0.16)_45%,transparent_75%)] blur-2xl" />
              </div>

              {/* Top Roman Numeral & Count */}
              <div className="absolute top-5 left-5 right-5 flex items-center justify-between">
                <span className="font-display text-sm tracking-[0.25em] text-[#E0E6ED]/65">
                  {relic.roman}
                </span>
                <span className="rounded-full border border-[#E0E6ED]/20 bg-black/60 px-3 py-1 text-[10px] tracking-[0.2em] uppercase text-[#E0E6ED]/80 backdrop-blur-sm">
                  {relic.count}
                </span>
              </div>

              {/* Bottom Text with Subtle Lunar Glow on Hover */}
              <div className="relative z-10 p-7 transition-transform duration-500 group-hover:-translate-y-1">
                <p className="text-[11px] font-medium tracking-[0.22em] uppercase text-[#E0E6ED]/65">
                  {relic.subtitle}
                </p>
                <h3 className="mt-2 font-display text-2xl sm:text-[1.65rem] font-semibold tracking-[0.06em] text-[#F5F5DC] transition-all duration-500 group-hover:text-white group-hover:drop-shadow-[0_0_16px_rgba(224,230,237,0.65)]">
                  {relic.title}
                </h3>

                <div className="mt-5 inline-flex items-center gap-2 text-xs font-medium tracking-[0.24em] uppercase text-[#E0E6ED]/80 transition-colors group-hover:text-white">
                  <span>Explorar Coleção</span>
                  <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>
              </div>
            </motion.button>
          ))}
        </div>
      </div>
    </section>
  );
}
