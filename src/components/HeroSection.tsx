import { motion, useScroll, useTransform } from 'framer-motion';
import { ArrowDown, Sparkles } from 'lucide-react';
import { useRef } from 'react';

export function HeroSection() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start start', 'end start'],
  });

  const artworkY = useTransform(scrollYProgress, [0, 1], [0, 110]);
  const artworkScale = useTransform(scrollYProgress, [0, 1], [1, 1.08]);
  const contentOpacity = useTransform(scrollYProgress, [0, 0.7], [1, 0]);
  const contentY = useTransform(scrollYProgress, [0, 0.7], [0, -50]);

  return (
    <section
      id="hero"
      ref={ref}
      className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-black pt-24 pb-16"
    >
      {/* Deep Midnight Radial Aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(11,15,25,0.95)_0%,rgba(0,0,0,0.98)_65%,#000000_100%)]"
      />

      {/* Directional Silver Moonlight Beam */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-[680px] w-[680px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(224,230,237,0.12)_0%,rgba(106,13,173,0.06)_38%,transparent_72%)] blur-3xl"
      />

      {/* Floating 3D Relic Artwork (Parallax + Levitation) */}
      <motion.div
        style={{ y: artworkY, scale: artworkScale }}
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <motion.div
          animate={{ y: [-10, 10, -10] }}
          transition={{ duration: 7.5, repeat: Infinity, ease: 'easeInOut' }}
          className="relative h-full w-full max-w-5xl flex items-center justify-center"
        >
          <img
            src="/images/hero-relic.jpg"
            alt="Relíquia 3D Lunátika — Corvo gótico em obsidiana e lua crescente"
            className="h-[78vh] w-auto max-w-full object-contain opacity-75 mix-blend-lighten select-none [mask-image:radial-gradient(ellipse_70%_70%_at_50%_50%,black_45%,transparent_100%)]"
          />
        </motion.div>
      </motion.div>

      {/* Dark Vignette for Editorial Readability */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/35 to-black/70"
      />

      {/* Foreground Content */}
      <motion.div
        style={{ opacity: contentOpacity, y: contentY }}
        className="relative z-20 mx-auto flex max-w-4xl flex-col items-center px-6 text-center"
      >
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
          className="mb-6 inline-flex items-center gap-2.5 rounded-full border border-[#E0E6ED]/20 bg-[#0B0F19]/70 px-4 py-1.5 backdrop-blur-md"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#E0E6ED]" />
          <span className="text-[11px] font-medium tracking-[0.3em] uppercase text-[#E0E6ED]/90">
            Coleção Eclipse • Edição Limitada
          </span>
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.05, delay: 0.15, ease: 'easeOut' }}
          className="font-display text-4xl sm:text-6xl md:text-7xl lg:text-[5.25rem] font-semibold leading-[1.06] tracking-[0.06em] text-[#F5F5DC] drop-shadow-[0_6px_32px_rgba(0,0,0,0.95)]"
        >
          ARTEFATOS FORJADOS
          <span className="mt-2 block bg-gradient-to-b from-[#FFFFFF] via-[#E0E6ED] to-[#8C96A6] bg-clip-text text-transparent">
            SOB A LUZ DA LUA
          </span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.3, ease: 'easeOut' }}
          className="mt-6 max-w-xl text-sm sm:text-base font-light leading-relaxed tracking-wide text-[#F5F5DC]/75"
        >
          Um santuário noturno de vestuário obscuro, canecas cerimoniais e esculturas em
          impressão 3D de alta precisão para quem habita o terror, a fantasia e o extraordinário.
        </motion.p>

        {/* Pulsing CTA + Secondary Link */}
        <motion.div
          initial={{ opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.45, ease: 'easeOut' }}
          className="mt-10 flex flex-col sm:flex-row items-center gap-4 sm:gap-6"
        >
          <a
            href="#lancamentos"
            className="animate-lunar-pulse group relative inline-flex items-center justify-center overflow-hidden rounded-sm border border-[#E0E6ED]/30 bg-[#8A0303] px-9 py-4 text-xs font-semibold tracking-[0.28em] uppercase text-[#F5F5DC] transition-all duration-300 hover:bg-[#A30505] hover:border-[#E0E6ED]/70"
          >
            <span className="relative z-10">Invoque o Seu</span>
            <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-[#E0E6ED]/25 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
          </a>

          <a
            href="#reliquias"
            className="inline-flex items-center gap-2 rounded-sm border border-[#E0E6ED]/25 bg-black/50 px-8 py-4 text-xs font-medium tracking-[0.26em] uppercase text-[#E0E6ED] backdrop-blur-md transition-all duration-300 hover:border-[#E0E6ED]/70 hover:bg-[#121212]"
          >
            Explore a Noite
          </a>
        </motion.div>
      </motion.div>

      {/* Scroll Indicator */}
      <motion.a
        href="#reliquias"
        aria-label="Rolar para Relíquias"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.1, duration: 1 }}
        className="absolute bottom-8 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2 text-[#E0E6ED]/50 hover:text-[#E0E6ED] transition-colors"
      >
        <span className="text-[10px] tracking-[0.35em] uppercase">Descer ao Grimório</span>
        <motion.div
          animate={{ y: [0, 6, 0] }}
          transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
        >
          <ArrowDown className="h-4 w-4" />
        </motion.div>
      </motion.a>
    </section>
  );
}
