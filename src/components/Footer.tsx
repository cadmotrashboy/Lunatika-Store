import { useState, type FormEvent } from 'react';
import { Mail, Sparkles, CheckCircle2 } from 'lucide-react';

export function Footer() {
  const [email, setEmail] = useState('');
  const [signed, setSigned] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSigned(true);
    setEmail('');
  };

  return (
    <footer
      id="pacto"
      className="bg-grimoire-sky relative z-20 overflow-hidden border-t-2 border-[#FFD700]/40 pt-24 pb-12 text-[#F5F5DC]/80"
    >
      {/* Marca d'água decorativa do Lobo Branco em baixa opacidade */}
      <img
        src="/brand/lobo_branco.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute right-6 bottom-6 h-72 w-auto opacity-[0.06] select-none"
      />

      <div className="relative z-10 mx-auto max-w-7xl px-6 lg:px-10">
        {/* Newsletter — "Assinar o Pacto" */}
        <div className="mb-20 rounded-none border border-[#F5F5DC]/20 bg-[#0A0A0A] p-8 sm:p-12">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 text-[10px] tracking-[0.34em] uppercase text-[#E0E6ED]/65">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Ordem da Lua Nova</span>
              </div>
              <h2 className="mt-2 font-display text-2xl sm:text-4xl font-semibold tracking-[0.08em] text-[#F5F5DC]">
                ASSINE O PACTO
              </h2>
              <p className="mt-3 text-sm font-light leading-relaxed text-[#F5F5DC]/70">
                Receba convites antecipados para lançamentos secretos, tiragens numeradas em
                resina 8K e 10% de desconto na sua primeira invocação.
              </p>
            </div>

            <div className="lg:col-span-6">
              {signed ? (
                <div className="flex items-center gap-3 rounded-xs border border-[#E0E6ED]/30 bg-[#0B0F19]/80 px-5 py-4 text-sm text-[#E0E6ED]">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-[#E0E6ED]" />
                  <span>
                    O pacto foi selado sob a lua. Verifique seu pergaminho digital em breve.
                  </span>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  className="flex flex-col sm:flex-row gap-3"
                >
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Seu e-mail para o grimório..."
                    className="flex-1 rounded-xs border border-[#E0E6ED]/20 bg-black/80 px-4 py-3.5 text-sm text-[#F5F5DC] placeholder:text-[#F5F5DC]/35 focus:border-[#E0E6ED]/70 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="btn-acid px-7 py-3.5 text-xs tracking-[0.24em] uppercase cursor-pointer"
                  >
                    Assinar o Pacto
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>

        {/* Links Grid */}
        <div className="grid grid-cols-1 gap-10 pb-16 sm:grid-cols-2 lg:grid-cols-4 border-b border-[#E0E6ED]/10">
          <div>
            <div className="flex items-center gap-2">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                className="text-[#E0E6ED]"
              >
                <path
                  d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
                  fill="currentColor"
                />
              </svg>
              <span className="font-display text-lg font-semibold tracking-[0.22em] text-[#F5F5DC]">
                LUNÁTIKA
              </span>
            </div>
            <p className="mt-4 text-xs font-light leading-relaxed text-[#F5F5DC]/60">
              Santuário brasileiro de vestuário obscuro, canecas cerimoniais e esculturas em
              impressão 3D colecionável. Feito para mentes noturnas.
            </p>
            <div className="mt-6 flex items-center gap-4">
              <a
                href="#pacto"
                aria-label="Instagram"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E0E6ED]/20 text-[#E0E6ED]/75 transition-all hover:border-[#E0E6ED] hover:text-white"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                </svg>
              </a>
              <a
                href="#pacto"
                aria-label="YouTube"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E0E6ED]/20 text-[#E0E6ED]/75 transition-all hover:border-[#E0E6ED] hover:text-white"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
                  <path d="m10 15 5-3-5-3z" />
                </svg>
              </a>
              <a
                href="#pacto"
                aria-label="E-mail"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E0E6ED]/20 text-[#E0E6ED]/75 transition-all hover:border-[#E0E6ED] hover:text-white"
              >
                <Mail className="h-4 w-4" />
              </a>
            </div>
          </div>

          <div>
            <h3 className="font-display text-xs font-semibold tracking-[0.26em] uppercase text-[#E0E6ED]">
              Relíquias
            </h3>
            <ul className="mt-4 space-y-2.5 text-xs text-[#F5F5DC]/65">
              <li>
                <a href="#reliquias" className="hover:text-[#E0E6ED] transition-colors">
                  Vestuário Obscuro
                </a>
              </li>
              <li>
                <a href="#reliquias" className="hover:text-[#E0E6ED] transition-colors">
                  Artefatos de Bebida
                </a>
              </li>
              <li>
                <a href="#impressao-3d" className="hover:text-[#E0E6ED] transition-colors">
                  Esculturas Profanas 3D
                </a>
              </li>
              <li>
                <a href="#lancamentos" className="hover:text-[#E0E6ED] transition-colors">
                  Edições Numeradas
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-xs font-semibold tracking-[0.26em] uppercase text-[#E0E6ED]">
              O Santuário
            </h3>
            <ul className="mt-4 space-y-2.5 text-xs text-[#F5F5DC]/65">
              <li>
                <a href="#hero" className="hover:text-[#E0E6ED] transition-colors">
                  Nossa Mitologia
                </a>
              </li>
              <li>
                <a href="#impressao-3d" className="hover:text-[#E0E6ED] transition-colors">
                  Processo de Forja 8K
                </a>
              </li>
              <li>
                <a href="#pacto" className="hover:text-[#E0E6ED] transition-colors">
                  Guia de Tamanhos
                </a>
              </li>
              <li>
                <a href="#pacto" className="hover:text-[#E0E6ED] transition-colors">
                  Cuidados com Resina
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-xs font-semibold tracking-[0.26em] uppercase text-[#E0E6ED]">
              Atendimento
            </h3>
            <ul className="mt-4 space-y-2.5 text-xs text-[#F5F5DC]/65">
              <li>
                <a href="#pacto" className="hover:text-[#E0E6ED] transition-colors">
                  Rastrear Invocação
                </a>
              </li>
              <li>
                <a href="#pacto" className="hover:text-[#E0E6ED] transition-colors">
                  Trocas & Devoluções
                </a>
              </li>
              <li>
                <a href="#pacto" className="hover:text-[#E0E6ED] transition-colors">
                  Política de Privacidade
                </a>
              </li>
              <li>
                <a href="#pacto" className="hover:text-[#E0E6ED] transition-colors">
                  Falar com o Oráculo
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Centered White Wolf Emblem */}
        <div className="mt-10 flex flex-col items-center justify-center gap-3 pb-4">
          <img
            src="/brand/lobo_branco.png"
            alt="Mascote Lobo Lunátika"
            className="h-20 w-auto object-contain opacity-90"
          />
          <img
            src="/brand/lettering_preto.png"
            alt="Lunátika Store"
            className="h-5 w-auto object-contain filter invert opacity-75"
          />
        </div>

        {/* Bottom Copyright */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] tracking-[0.18em] text-[#F5F5DC]/45">
          <p>© {new Date().getFullYear()} LUNÁTIKA STORE. TODOS OS DIREITOS RESERVADOS.</p>
          <p className="uppercase">Forjado nas sombras • Envio para todo o Brasil</p>
        </div>
      </div>
    </footer>
  );
}
