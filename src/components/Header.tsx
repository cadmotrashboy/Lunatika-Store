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
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-200 ${
        scrolled
          ? 'bg-black/95 backdrop-blur-md border-b-2 border-[#FFD700]/80 py-3'
          : 'bg-black/80 backdrop-blur-sm py-4 border-b border-white/10'
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 lg:px-10">
        {/* Left Navigation */}
        <nav className="hidden md:flex items-center gap-8 text-xs font-bold tracking-[0.2em] uppercase text-[#F5F5DC]/85">
          <a
            href="#reliquias"
            className="relative py-1 transition-colors hover:text-[#FFD700] after:absolute after:bottom-0 after:left-0 after:h-[2px] after:w-0 after:bg-[#FFD700] after:transition-all hover:after:w-full"
          >
            Mundo
          </a>
          <a
            href="#lancamentos"
            className="relative py-1 transition-colors hover:text-[#FFD700] after:absolute after:bottom-0 after:left-0 after:h-[2px] after:w-0 after:bg-[#FFD700] after:transition-all hover:after:w-full"
          >
            Lançamentos
          </a>
          <a
            href="#impressao-3d"
            className="relative py-1 transition-colors hover:text-[#FFD700] after:absolute after:bottom-0 after:left-0 after:h-[2px] after:w-0 after:bg-[#FFD700] after:transition-all hover:after:w-full"
          >
            Forja 3D
          </a>
        </nav>

        {/* Mobile Menu Trigger */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-label="Abrir menu"
          className="md:hidden text-[#F5F5DC] p-1.5 hover:text-[#FFD700] transition-colors cursor-pointer"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>

        {/* Centered Official Lettering Logo (inverted to pure white on black) */}
        <a
          href="#hero"
          aria-label="Lunátika Store — Início"
          className="group flex items-center justify-center"
        >
          <img
            src="/brand/lettering_preto.png"
            alt="Lunátika Store"
            className="h-7 sm:h-9 w-auto object-contain filter invert transition-transform duration-150 group-hover:scale-105"
          />
        </a>

        {/* Right Action Icons */}
        <div className="flex items-center gap-4 sm:gap-5">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Buscar relíquias"
            className="text-[#F5F5DC]/85 hover:text-[#FFD700] transition-colors p-1.5 cursor-pointer"
          >
            <Search className="h-[18px] w-[18px]" strokeWidth={2} />
          </button>

          <button
            type="button"
            onClick={onOpenAccount}
            aria-label={isAuthenticated ? 'Abrir O Santuário' : 'Entrar ou Cadastrar'}
            className="relative inline-flex text-[#F5F5DC]/85 hover:text-[#FFD700] transition-colors p-1.5 cursor-pointer"
          >
            <User className="h-[18px] w-[18px]" strokeWidth={2} />
            {isAuthenticated && (
              <span
                aria-hidden="true"
                className="absolute top-1 right-1 h-2 w-2 bg-[#FFD700]"
              />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            aria-label="Abrir carrinho"
            className="relative flex items-center gap-2 text-[#F5F5DC]/90 hover:text-[#FFD700] transition-colors p-1.5 cursor-pointer"
          >
            <ShoppingBag className="h-[18px] w-[18px]" strokeWidth={2} />
            {cartCount > 0 && (
              <motion.span
                key={cartCount}
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="flex h-4 min-w-4 items-center justify-center bg-[#D30000] px-1 text-[10px] font-extrabold text-white"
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
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="md:hidden border-t border-white/15 bg-black px-6 py-5"
        >
          <div className="flex flex-col gap-4 text-xs font-bold tracking-[0.22em] uppercase text-[#F5F5DC]">
            <a
              href="#reliquias"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-[#FFD700]"
            >
              Mundo
            </a>
            <a
              href="#lancamentos"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-[#FFD700]"
            >
              Lançamentos
            </a>
            <a
              href="#impressao-3d"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-[#FFD700]"
            >
              Forja 3D
            </a>
            <a
              href="#pacto"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 text-[#FFD700] hover:text-[#D30000]"
            >
              Assinar o Pacto
            </a>
          </div>
        </motion.div>
      )}
    </header>
  );
}
