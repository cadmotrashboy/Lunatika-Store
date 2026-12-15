import { useMemo, useState } from 'react';
import { PenSquare, RefreshCw, Reply, Search, Send, Trash2, X } from 'lucide-react';
import {
  deleteMessage,
  fetchMessage,
  sendWebmail,
  type FullMessage,
  type InboxItem,
} from '../../services/mailApi';

interface AdminMailProps {
  token: string;
  inbox: InboxItem[];
  loadingInbox: boolean;
  onSyncInbox: () => Promise<void>;
  onMarkAsRead: (uid: string) => void;
  onRemoveFromInbox: (uid: string) => void;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

function sanitizeEmailHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  return rawHtml
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '')
    .replace(/javascript:/gi, '');
}

function extractEmailAddress(raw: string): string {
  const match = raw.match(/<([^>]+)>/);
  return (match ? match[1] : raw).trim();
}

export function AdminMail({
  token,
  inbox,
  loadingInbox,
  onSyncInbox,
  onMarkAsRead,
  onRemoveFromInbox,
  onNotify,
}: AdminMailProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const [search, setSearch] = useState('');

  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<FullMessage | null>(null);
  const [loadingMessage, setLoadingMessage] = useState(false);

  const [composeOpen, setComposeOpen] = useState(false);
  const [toEmail, setToEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [useTemplate, setUseTemplate] = useState(true);
  const [inReplyTo, setInReplyTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const filteredInbox = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inbox.filter((m) => {
      if (filterMode === 'unread' && m.lido) return false;
      if (!q) return true;
      return (
        m.assunto.toLowerCase().includes(q) ||
        m.remetente.toLowerCase().includes(q) ||
        m.resumo.toLowerCase().includes(q)
      );
    });
  }, [inbox, filterMode, search]);

  const handleOpenMessage = async (item: InboxItem) => {
    setSelectedUid(item.uid);
    setLoadingMessage(true);
    try {
      const full = await fetchMessage(token, item.uid);
      setSelectedMessage(full);
      onMarkAsRead(item.uid);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Erro ao abrir mensagem.');
    } finally {
      setLoadingMessage(false);
    }
  };

  const handleDelete = async (uid: string) => {
    try {
      await deleteMessage(token, uid);
      onRemoveFromInbox(uid);
      if (selectedUid === uid) {
        setSelectedUid(null);
        setSelectedMessage(null);
      }
      onNotify('ok', 'E-mail movido para a lixeira.');
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Erro ao excluir e-mail.');
    }
  };

  const handleOpenCompose = () => {
    setToEmail('');
    setSubject('');
    setBody('');
    setInReplyTo(null);
    setUseTemplate(true);
    setComposeOpen(true);
  };

  const handleReply = () => {
    if (!selectedMessage) return;
    setToEmail(extractEmailAddress(selectedMessage.remetente));
    setSubject(
      selectedMessage.assunto.toLowerCase().startsWith('re:')
        ? selectedMessage.assunto
        : `Re: ${selectedMessage.assunto}`
    );
    setInReplyTo(selectedMessage.message_id || null);
    setBody('');
    setComposeOpen(true);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await sendWebmail(token, {
        destinatario: toEmail.trim(),
        assunto: subject.trim(),
        corpo: body,
        usar_template_lunatika: useTemplate,
        in_reply_to: inReplyTo,
      });
      onNotify('ok', `E-mail enviado para ${toEmail.trim()}.`);
      setComposeOpen(false);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Falha ao enviar e-mail.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="h-[calc(100vh-3.5rem)] md:h-screen flex flex-col bg-black">
      {/* Barra de Controles */}
      <div className="p-4 border-b border-zinc-800 bg-[#0A0A0A] flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleOpenCompose}
          className="inline-flex items-center gap-2 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-widest px-4 py-2.5 cursor-pointer hover:opacity-90"
        >
          <PenSquare className="w-4 h-4" />
          Escrever
        </button>

        <div className="inline-flex border border-zinc-800 bg-black">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-3 py-2 text-xs uppercase tracking-wider cursor-pointer ${
              filterMode === 'all' ? 'bg-[#FFD700] text-black font-bold' : 'text-[#F5F5DC]/70'
            }`}
          >
            Todos
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('unread')}
            className={`px-3 py-2 text-xs uppercase tracking-wider cursor-pointer ${
              filterMode === 'unread' ? 'bg-[#D30000] text-white font-bold' : 'text-[#F5F5DC]/70'
            }`}
          >
            Não lidos
          </button>
        </div>

        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#F5F5DC]/50 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por assunto ou remetente..."
            className="w-full bg-black border border-zinc-800 pl-9 pr-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
          />
        </div>

        <button
          type="button"
          onClick={() => void onSyncInbox()}
          disabled={loadingInbox}
          className="inline-flex items-center gap-2 border border-zinc-800 bg-black px-3.5 py-2 text-xs uppercase tracking-widest hover:border-[#FFD700] cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingInbox ? 'animate-spin' : ''}`} />
          Sync
        </button>
      </div>

      {/* Lista + Leitor */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Lista de Mensagens */}
        <section className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-zinc-800 overflow-y-auto divide-y divide-zinc-800">
          {filteredInbox.length === 0 ? (
            <p className="p-8 text-xs text-center text-[#F5F5DC]/50">
              {loadingInbox ? 'Sincronizando caixa de entrada...' : 'Nenhuma mensagem encontrada.'}
            </p>
          ) : (
            filteredInbox.map((item) => (
              <button
                key={item.uid}
                type="button"
                onClick={() => void handleOpenMessage(item)}
                className={`w-full text-left p-4 hover:bg-[#0A0A0A] transition-colors cursor-pointer ${
                  selectedUid === item.uid ? 'bg-[#0A0A0A] border-l-2 border-l-[#FFD700]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold truncate flex items-center gap-2">
                    {!item.lido && <span className="w-2 h-2 bg-[#D30000] inline-block shrink-0" />}
                    {item.remetente}
                  </span>
                </div>
                <p
                  className={`text-sm truncate ${
                    !item.lido ? 'font-bold text-[#FFD700]' : 'text-[#F5F5DC]'
                  }`}
                >
                  {item.assunto}
                </p>
                <p className="text-xs text-[#F5F5DC]/55 truncate mt-1">{item.resumo}</p>
                <p className="text-[10px] text-[#F5F5DC]/40 mt-1">{item.data}</p>
              </button>
            ))
          )}
        </section>

        {/* Leitor de E-mail */}
        <section className="lg:col-span-7 bg-[#0A0A0A] flex flex-col min-h-0">
          {loadingMessage ? (
            <div className="flex-1 flex items-center justify-center text-xs uppercase tracking-widest text-[#F5F5DC]/60">
              Carregando mensagem...
            </div>
          ) : selectedMessage ? (
            <>
              <div className="p-5 border-b border-zinc-800 flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <h2 className="text-lg font-bold text-[#FFD700] break-words">
                    {selectedMessage.assunto}
                  </h2>
                  <p className="text-xs text-[#F5F5DC]/80">De: {selectedMessage.remetente}</p>
                  <p className="text-[11px] text-[#F5F5DC]/50">{selectedMessage.data}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleReply}
                    className="inline-flex items-center gap-1.5 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-wider px-3 py-2 cursor-pointer"
                  >
                    <Reply className="w-3.5 h-3.5" />
                    Responder
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(selectedMessage.uid)}
                    className="inline-flex items-center gap-1.5 border border-[#D30000] text-[#D30000] text-xs uppercase tracking-wider px-3 py-2 hover:bg-[#D30000] hover:text-white cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-5 bg-black">
                {selectedMessage.html ? (
                  <div
                    className="prose prose-invert max-w-none text-sm text-[#F5F5DC]"
                    dangerouslySetInnerHTML={{ __html: sanitizeEmailHtml(selectedMessage.html) }}
                  />
                ) : (
                  <pre className="whitespace-pre-wrap font-sans text-sm text-[#F5F5DC]">
                    {selectedMessage.texto || '(Mensagem sem conteúdo)'}
                  </pre>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs uppercase tracking-widest text-[#F5F5DC]/40 p-8">
              Selecione um e-mail para leitura
            </div>
          )}
        </section>
      </div>

      {/* Modal Compositor */}
      {composeOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#0A0A0A] border border-zinc-800 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-bold uppercase tracking-widest text-[#FFD700]">
                {inReplyTo ? 'Responder E-mail' : 'Escrever E-mail'}
              </h3>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                className="text-[#F5F5DC]/60 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSend} className="space-y-4">
              <div>
                <label className="block text-[11px] uppercase tracking-widest mb-1">Para</label>
                <input
                  type="email"
                  required
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  placeholder="cliente@exemplo.com"
                  className="w-full bg-black border border-zinc-800 px-3 py-2 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                />
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-widest mb-1">Assunto</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Assunto do e-mail"
                  className="w-full bg-black border border-zinc-800 px-3 py-2 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                />
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-widest mb-1">Mensagem</label>
                <textarea
                  required
                  rows={7}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Digite sua mensagem (aceita HTML)..."
                  className="w-full bg-black border border-zinc-800 px-3 py-2 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                />
              </div>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={useTemplate}
                  onChange={(e) => setUseTemplate(e.target.checked)}
                  className="accent-[#FFD700]"
                />
                Usar template dark da Lunátika
              </label>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="px-4 py-2 text-xs uppercase tracking-widest border border-zinc-800 hover:border-zinc-600 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex items-center gap-2 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-widest px-5 py-2 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sending ? 'Enviando...' : 'Enviar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
