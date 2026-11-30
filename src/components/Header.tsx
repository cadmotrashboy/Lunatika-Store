import { motion, useScroll, useMotionValueEvent } from 'framer-motion';
import { Search, User, ShoppingBag, Menu, X } from 'lucide-react';
import { useState } from 'react';

interface HeaderProps {
  cartCount: number;
  isAuthenticated: boolean;
  onOpenCart: () => void;
  onOpenSearch: () => void;
  onOpenAccount: () => void;
}

export function Header({
  cartCount,
  isAuthenticated,
  onOpenCart,
  onOpenSearch,
  onOpenAccount,
}: HeaderProps) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { scrollY } = useScroll();

  useMotionValueEvent(scrollY, 'change', (latest) => {
    setScrolled(latest > 40);
  });

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-500 ${
        scrolled
          ? 'bg-black/75 backdrop-blur-xl border-b border-[#E0E6ED]/15 py-3 shadow-[0_10px_40px_rgba(0,0,0,0.85)]'
          : 'bg-gradient-to-b from-black/80 via-black/40 to-transparent backdrop-blur-sm py-5 border-b border-transparent'
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 lg:px-10">
        {/* Left Navigation */}
        <nav className="hidden md:flex items-center gap-8 text-xs tracking-[0.22em] uppercase text-[#F5F5DC]/80">
          <a
            href="#reliquias"
            className="relative py-1 transition-colors hover:text-[#E0E6ED] after:absolute after:bottom-0 after:left-0 after:h-[1px] after:w-0 after:bg-[#E0E6ED] after:transition-all hover:after:w-full"
          >
            Mundo
          </a>
          <a
            href="#lancamentos"
            className="relative py-1 transition-colors hover:text-[#E0E6ED] after:absolute after:bottom-0 after:left-0 after:h-[1px] after:w-0 after:bg-[#E0E6ED] after:transition-all hover:after:w-full"
          >
            Lançamentos
          </a>
          <a
            href="#impressao-3d"
            className="relative py-1 transition-colors hover:text-[#E0E6ED] after:absolute after:bottom-0 after:left-0 after:h-[1px] after:w-0 after:bg-[#E0E6ED] after:transition-all hover:after:w-full"
          >
            Forja 3D
          </a>
        </nav>

        {/* Mobile Menu Trigger */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-label="Abrir menu"
          className="md:hidden text-[#E0E6ED] p-1.5 hover:text-white transition-colors"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>

        {/* Centered Stylized Lunar Logo */}
        <a
          href="#hero"
          className="group flex flex-col items-center justify-center text-center"
        >
          <div className="flex items-center gap-2.5">
            {/* Subtle Crescent Moon Emblem */}
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              className="text-[#E0E6ED] transition-transform duration-500 group-hover:rotate-[-12deg] drop-shadow-[0_0_8px_rgba(224,230,237,0.6)]"
            >
              <path
                d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
                fill="currentColor"
                fillOpacity="0.9"
              />
            </svg>
            <span className="font-display text-xl sm:text-2xl font-semibold tracking-[0.26em] text-[#F5F5DC] group-hover:text-white transition-colors">
              LUNÁTIKA
            </span>
          </div>
          <span className="mt-0.5 text-[9px] tracking-[0.45em] uppercase text-[#E0E6ED]/60">
            STORE • NOCTURNE
          </span>
        </a>

        {/* Right Action Icons */}
        <div className="flex items-center gap-4 sm:gap-6">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Buscar relíquias"
            className="text-[#F5F5DC]/80 hover:text-[#E0E6ED] transition-colors p-1.5 cursor-pointer"
          >
            <Search className="h-[18px] w-[18px]" strokeWidth={1.6} />
          </button>

          <button
            type="button"
            onClick={onOpenAccount}
            aria-label={isAuthenticated ? 'Abrir O Santuário' : 'Entrar ou Cadastrar'}
            className="relative inline-flex text-[#F5F5DC]/80 hover:text-[#E0E6ED] transition-colors p-1.5 cursor-pointer"
          >
            <User className="h-[18px] w-[18px]" strokeWidth={1.6} />
            {isAuthenticated && (
              <span
                aria-hidden="true"
                className="absolute top-1 right-1 h-2 w-2 rounded-full bg-[#6A0DAD] shadow-[0_0_8px_#6A0DAD]"
              />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            aria-label="Abrir carrinho"
            className="relative flex items-center gap-2 text-[#F5F5DC]/90 hover:text-[#E0E6ED] transition-colors p-1.5 cursor-pointer"
          >
            <ShoppingBag className="h-[18px] w-[18px]" strokeWidth={1.6} />
            {cartCount > 0 && (
              <motion.span
                key={cartCount}
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#8A0303] px-1 text-[10px] font-semibold text-[#F5F5DC] shadow-[0_0_10px_rgba(138,3,3,0.8)]"
              >
                {cartCount}
              </motion.span>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Nav Dropdown */}
      {mobileMenuOpen && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="md:hidden border-t border-[#E0E6ED]/10 bg-black/95 backdrop-blur-xl px-6 py-5"
        >
          <div className="flex flex-col gap-4 text-xs tracking-[0.25em] uppercase text-[#F5F5DC]/85">
            <a
              href="#reliquias"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-[#E0E6ED]"
            >
              Mundo
            </a>
            <a
              href="#lancamentos"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-[#E0E6ED]"
            >
              Lançamentos
            </a>
            <a
              href="#impressao-3d"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-[#E0E6ED]"
            >
              Forja 3D
            </a>
            <a
              href="#pacto"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-[#E0E6ED]"
            >
              Assinar o Pacto
            </a>
          </div>
        </motion.div>
      )}
    </header>
  );
}
