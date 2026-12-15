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
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
      <div className="border-b border-zinc-800 pb-5">
        <p className="text-[11px] uppercase tracking-[0.25em] text-[#FFD700]">Marketing</p>
        <h1 className="text-2xl font-bold tracking-wide mt-1">Disparador de Campanhas</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Esquerda: Formulário */}
        <section className="bg-[#0A0A0A] border border-zinc-800 p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs uppercase tracking-widest mb-1.5">Assunto</label>
              <input
                type="text"
                required
                value={assunto}
                onChange={(e) => setAssunto(e.target.value)}
                placeholder="Ex: Nova Coleção Nocturne disponível"
                className="w-full bg-black border border-zinc-800 px-3 py-2.5 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
              />
            </div>

            <div>
              <label className="block text-xs uppercase tracking-widest mb-1.5">Público-alvo</label>
              <select
                value={modo}
                onChange={(e) => setModo(e.target.value as 'teste' | 'todos')}
                className="w-full bg-black border border-zinc-800 px-3 py-2.5 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
              >
                <option value="teste">Envio de Teste (E-mail único)</option>
                <option value="todos">Todos os Clientes (perfis_lunatika)</option>
              </select>
            </div>

            {modo === 'teste' && (
              <div>
                <label className="block text-xs uppercase tracking-widest mb-1.5">
                  E-mail de Teste
                </label>
                <input
                  type="email"
                  required
                  value={emailTeste}
                  onChange={(e) => setEmailTeste(e.target.value)}
                  placeholder="teste@lunatika.com.br"
                  className="w-full bg-black border border-zinc-800 px-3 py-2.5 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs uppercase tracking-widest mb-1.5">
                Conteúdo (Texto ou HTML)
              </label>
              <textarea
                required
                rows={10}
                value={conteudo}
                onChange={(e) => setConteudo(e.target.value)}
                placeholder="<p>Olá! Novas relíquias acabam de chegar na Lunátika Store...</p>"
                className="w-full bg-black border border-zinc-800 px-3 py-2.5 text-sm font-mono text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
              />
            </div>

            <button
              type="submit"
              disabled={sending}
              className="w-full inline-flex items-center justify-center gap-2 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-widest px-6 py-3 cursor-pointer hover:opacity-90 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {sending
                ? 'Disparando...'
                : modo === 'todos'
                  ? 'Disparar para Todos os Clientes'
                  : 'Enviar E-mail de Teste'}
            </button>
          </form>
        </section>

        {/* Direita: Preview em Tempo Real */}
        <section className="bg-[#0A0A0A] border border-zinc-800 p-6 flex flex-col">
          <div className="flex items-center gap-2 mb-4 text-xs uppercase tracking-widest text-[#FFD700]">
            <Eye className="w-4 h-4" />
            Preview em Tempo Real (Template Lunátika)
          </div>

          <div className="flex-1 bg-black p-5 border border-zinc-800 overflow-y-auto">
            <div className="max-w-lg mx-auto bg-[#0A0A0A] border border-[#D30000]">
              <div className="p-6 text-center border-b-2 border-[#D30000] bg-black">
                <p className="text-[10px] tracking-[0.35em] uppercase text-[#FFD700]">
                  LUNÁTIKA STORE
                </p>
                <h2 className="mt-2 text-lg font-bold tracking-wider text-[#F5F5DC]">
                  {assunto.trim() || 'Título da sua campanha'}
                </h2>
              </div>

              <div className="p-6 text-sm leading-relaxed text-[#F5F5DC] space-y-5">
                {conteudo.trim() ? (
                  <div
                    className="prose prose-invert max-w-none text-sm text-[#F5F5DC]"
                    dangerouslySetInnerHTML={{
                      __html: conteudo
                        .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
                        .replace(/\son\w+="[^"]*"/gi, ''),
                    }}
                  />
                ) : (
                  <p className="text-[#F5F5DC]/40 italic">
                    O conteúdo digitado à esquerda aparecerá aqui em tempo real...
                  </p>
                )}

                <div className="text-center pt-2">
                  <span className="inline-block bg-[#FFD700] text-black text-xs font-bold uppercase tracking-widest px-6 py-3 border border-[#D30000]">
                    VISITAR A LOJA
                  </span>
                </div>
              </div>

              <div className="p-4 text-center border-t border-[#D30000] bg-black text-[10px] text-[#F5F5DC]/60">
                © Lunátika Store — Artefatos forjados sob a luz da lua.
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Modal de Confirmação para Toda a Base */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#0A0A0A] border border-[#D30000] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#D30000]">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="text-sm font-bold uppercase tracking-wider">Confirmar Disparo em Massa</h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="text-[#F5F5DC]/60 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#F5F5DC]/80">
              Você está prestes a enviar a campanha{' '}
              <strong className="text-[#FFD700]">"{assunto}"</strong> para{' '}
              <strong>todos os clientes</strong> cadastrados em{' '}
              <code className="text-[#FFD700]">perfis_lunatika</code>. Deseja continuar?
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="px-4 py-2 text-xs uppercase tracking-widest border border-zinc-800 hover:border-zinc-600 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void executeDispatch()}
                className="px-4 py-2 text-xs uppercase tracking-widest bg-[#D30000] text-white font-bold cursor-pointer"
              >
                Confirmar Envio
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
