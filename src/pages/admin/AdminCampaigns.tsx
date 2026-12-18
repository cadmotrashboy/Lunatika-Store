import { useState } from 'react';
import { AlertTriangle, Eye, Send, X } from 'lucide-react';
import { dispatchCampaign } from '../../services/mailApi';

interface AdminCampaignsProps {
  token: string;
  onCampaignSent: () => Promise<void>;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

export function AdminCampaigns({ token, onCampaignSent, onNotify }: AdminCampaignsProps) {
  const [assunto, setAssunto] = useState('');
  const [conteudo, setConteudo] = useState('');
  const [modo, setModo] = useState<'teste' | 'todos'>('teste');
  const [emailTeste, setEmailTeste] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const executeDispatch = async () => {
    setConfirmOpen(false);
    setSending(true);
    try {
      const res = await dispatchCampaign(token, {
        assunto: assunto.trim(),
        conteudo,
        modo,
        email_teste: modo === 'teste' ? emailTeste.trim() : null,
      });
      onNotify(
        'ok',
        `Campanha finalizada: ${res.enviados} enviado(s), ${res.erros} erro(s) de ${res.total}.`
      );
      await onCampaignSent();
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Erro ao disparar campanha.');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (modo === 'todos') {
      setConfirmOpen(true);
      return;
    }
    void executeDispatch();
  };

  return (
    <div className="p-5 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div className="border-b border-white/10 pb-6">
        <p className="font-sans text-[11px] uppercase tracking-[0.26em] text-[#FFD700]">
          Comunicação & Marketing
        </p>
        <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] text-[#F4F4F6] mt-1">
          Disparador de Campanhas
        </h1>
        <p className="font-sans text-xs text-[#A1A1AA] mt-1">
          Crie avisos de drops, pré-vendas e novidades com pré-visualização fiel ao e-mail da loja.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Esquerda: Formulário */}
        <section className="bg-[#13131A] border border-white/10 p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA] mb-1.5">
                Assunto do e-mail
              </label>
              <input
                type="text"
                required
                value={assunto}
                onChange={(e) => setAssunto(e.target.value)}
                placeholder="Ex.: Nova coleção Nocturne liberada nas sombras"
                className="w-full min-h-[42px] bg-[#0A0A0D] border border-white/10 px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder:text-[#A1A1AA]/60 focus:outline-none focus:border-[#FFD700]"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA] mb-1.5">
                Público-alvo
              </label>
              <select
                value={modo}
                onChange={(e) => setModo(e.target.value as 'teste' | 'todos')}
                className="w-full min-h-[42px] bg-[#0A0A0D] border border-white/10 px-3.5 py-2.5 text-sm text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
              >
                <option value="teste">Envio de teste (e-mail único)</option>
                <option value="todos">Todos os clientes cadastrados (perfis_lunatika)</option>
              </select>
            </div>

            {modo === 'teste' && (
              <div>
                <label className="block text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA] mb-1.5">
                  E-mail de teste
                </label>
                <input
                  type="email"
                  required
                  value={emailTeste}
                  onChange={(e) => setEmailTeste(e.target.value)}
                  placeholder="teste@lunatika.com.br"
                  className="w-full min-h-[42px] bg-[#0A0A0D] border border-white/10 px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder:text-[#A1A1AA]/60 focus:outline-none focus:border-[#FFD700]"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA] mb-1.5">
                Conteúdo (texto ou HTML)
              </label>
              <textarea
                required
                rows={10}
                value={conteudo}
                onChange={(e) => setConteudo(e.target.value)}
                placeholder="<p>Olá! Novas relíquias acabam de sair da forja na Lunátika Store…</p>"
                className="w-full bg-[#0A0A0D] border border-white/10 px-3.5 py-3 text-sm font-mono text-[#F4F4F6] placeholder:text-[#A1A1AA]/60 focus:outline-none focus:border-[#FFD700]"
              />
            </div>

            <button
              type="submit"
              disabled={sending}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 bg-[#FFD700] text-[#0A0A0D] font-bold text-xs uppercase tracking-[0.18em] px-6 py-3 cursor-pointer hover:bg-[#F5F5DC] transition-colors disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {sending
                ? 'Disparando campanha…'
                : modo === 'todos'
                  ? 'Disparar para toda a base'
                  : 'Enviar e-mail de teste'}
            </button>
          </form>
        </section>

        {/* Direita: Preview em Tempo Real */}
        <section className="bg-[#13131A] border border-white/10 p-6 flex flex-col">
          <div className="flex items-center gap-2 mb-4 text-[11px] font-medium uppercase tracking-[0.18em] text-[#A1A1AA]">
            <Eye className="w-4 h-4 text-[#FFD700]" />
            Pré-visualização do e-mail
          </div>

          <div className="flex-1 bg-[#0A0A0D] p-5 border border-white/10 overflow-y-auto">
            <div className="max-w-lg mx-auto bg-[#13131A] border border-white/15">
              <div className="p-6 text-center border-b border-white/10 bg-[#0D0D13]">
                <img
                  src="/brand/lobo_branco.png"
                  alt="Lunátika"
                  className="w-9 h-9 mx-auto mb-2.5 opacity-90"
                />
                <p className="text-[10px] tracking-[0.35em] uppercase text-[#FFD700]">
                  LUNÁTIKA STORE
                </p>
                <h2 className="font-display mt-2 text-lg tracking-[0.06em] text-[#F4F4F6]">
                  {assunto.trim() || 'Título da sua campanha'}
                </h2>
              </div>

              <div className="p-6 text-sm leading-relaxed text-[#F4F4F6]/90 space-y-5">
                {conteudo.trim() ? (
                  <div
                    className="prose prose-invert max-w-none text-sm text-[#F4F4F6]"
                    dangerouslySetInnerHTML={{
                      __html: conteudo
                        .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
                        .replace(/\son\w+="[^"]*"/gi, ''),
                    }}
                  />
                ) : (
                  <p className="text-[#A1A1AA] italic">
                    O conteúdo digitado ao lado será renderizado aqui em tempo real…
                  </p>
                )}

                <div className="text-center pt-2">
                  <span className="inline-block bg-[#FFD700] text-[#0A0A0D] text-xs font-bold uppercase tracking-[0.18em] px-6 py-3">
                    Visitar a loja
                  </span>
                </div>
              </div>

              <div className="p-4 text-center border-t border-white/10 bg-[#0D0D13] text-[10px] text-[#A1A1AA]">
                © Lunátika Store — Artefatos forjados sob a luz da lua.
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Modal de Confirmação para Toda a Base */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#13131A] border border-rose-500/45 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-rose-400">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="font-display text-sm tracking-[0.08em] text-[#F4F4F6]">
                  Confirmar disparo em massa
                </h3>
              </div>
              <button
                type="button"
                aria-label="Fechar confirmação"
                onClick={() => setConfirmOpen(false)}
                className="p-1 text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-[#A1A1AA]">
              Você está prestes a enviar a campanha{' '}
              <strong className="text-[#F4F4F6]">“{assunto}”</strong> para todos os clientes
              cadastrados em <code className="text-[#FFD700]">perfis_lunatika</code>. Deseja
              prosseguir?
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="min-h-[40px] px-4 py-2 text-xs uppercase tracking-[0.14em] border border-white/10 bg-[#0A0A0D] text-[#F4F4F6] hover:border-white/25 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void executeDispatch()}
                className="min-h-[40px] px-4 py-2 text-xs uppercase tracking-[0.14em] bg-rose-700 hover:bg-rose-600 text-white font-bold cursor-pointer transition-colors"
              >
                Confirmar envio
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
