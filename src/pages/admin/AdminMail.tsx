import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Folder,
  Inbox,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteMessage,
  fetchMessage,
  isTrashFolder,
  sendWebmail,
  type FullMessage,
  type InboxItem,
  type InboxMeta,
} from '../../services/mailApi';

interface AdminMailProps {
  token: string;
  inbox: InboxItem[];
  inboxMeta: InboxMeta | null;
  currentFolder: string;
  onChangeFolder: (folder: string) => void;
  loadingInbox: boolean;
  lastSync: Date | null;
  inboxError: string | null;
  loadingMore: boolean;
  onLoadMore: () => Promise<void>;
  onSyncInbox: () => Promise<void>;
  onEmailSent: () => Promise<void>;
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

const IMAP_FOLDER_LABELS: Record<string, string> = {
  INBOX: 'Caixa de Entrada',
  'INBOX.Sent': 'Enviados',
  Sent: 'Enviados',
  'INBOX.Junk': 'Spam',
  Junk: 'Spam',
  Spam: 'Spam',
  'INBOX.Trash': 'Lixeira',
  Trash: 'Lixeira',
  'INBOX.Drafts': 'Rascunhos',
  Drafts: 'Rascunhos',
};

function formatImapFolderLabel(folderName: string): string {
  if (IMAP_FOLDER_LABELS[folderName]) {
    return IMAP_FOLDER_LABELS[folderName];
  }
  const normalized = folderName.trim();
  const matchedKey = Object.keys(IMAP_FOLDER_LABELS).find(
    (key) => key.toLowerCase() === normalized.toLowerCase()
  );
  if (matchedKey) return IMAP_FOLDER_LABELS[matchedKey];
  return normalized.replace(/^INBOX\./i, '');
}

const EMAIL_BASE_CSS = `html, body { color-scheme: light !important; background-color: #ffffff; color: #111827; margin: 0; padding: 16px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; word-break: break-word; }
img { max-width: 100%; height: auto; }`;

const EMAIL_HEAD = `<meta charset="utf-8" />
<meta name="color-scheme" content="light only" />
<meta name="supported-color-schemes" content="light only" />
<base target="_blank" />
<style>${EMAIL_BASE_CSS}</style>`;

const EMAIL_MIN_HEIGHT = 360;

function buildEmailDocument(rawHtml: string): string {
  const doc = new DOMParser().parseFromString(sanitizeEmailHtml(rawHtml), 'text/html');
  // Remove o que sobrescreveria o tema claro ou redirecionaria o quadro
  doc
    .querySelectorAll(
      'base, meta[http-equiv="refresh" i], meta[name="color-scheme" i], meta[name="supported-color-schemes" i]'
    )
    .forEach((node) => node.remove());
  // Nem todo navegador respeita o color-scheme do iframe: neutraliza o modo escuro do próprio e-mail
  doc.querySelectorAll('style').forEach((style) => {
    style.textContent = (style.textContent ?? '').replace(
      /\(\s*prefers-color-scheme\s*:\s*dark\s*\)/gi,
      '(max-width: 0px)'
    );
  });
  // No início do <head>, para o CSS do e-mail continuar podendo sobrescrever o estilo base
  doc.head.insertAdjacentHTML('afterbegin', EMAIL_HEAD);
  return `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
}

function EmailFrame({ html, title }: { html: string; title: string }) {
  const [height, setHeight] = useState(EMAIL_MIN_HEIGHT);
  const srcDoc = useMemo(() => buildEmailDocument(html), [html]);

  return (
    <iframe
      title={title}
      srcDoc={srcDoc}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      onLoad={(e) => {
        const root = e.currentTarget.contentDocument?.documentElement;
        if (root) setHeight(Math.max(EMAIL_MIN_HEIGHT, root.scrollHeight));
      }}
      className="block w-full border-0 bg-white"
      style={{ colorScheme: 'light', height }}
    />
  );
}

export function AdminMail({
  token,
  inbox,
  inboxMeta,
  currentFolder,
  onChangeFolder,
  loadingInbox,
  lastSync,
  inboxError,
  loadingMore,
  onLoadMore,
  onSyncInbox,
  onEmailSent,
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

  const unreadCount = useMemo(() => inbox.filter((m) => !m.lido).length, [inbox]);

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
      const full = await fetchMessage(token, item.uid, currentFolder);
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
      await deleteMessage(token, uid, currentFolder);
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
      void onEmailSent();
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Falha ao enviar e-mail.');
    } finally {
      setSending(false);
    }
  };

  const showSkeleton = loadingInbox && inbox.length === 0;

  return (
    <div className="h-[calc(100vh-3.5rem)] md:h-screen flex flex-col bg-[#0A0A0D]">
      {/* Cabeçalho + Barra de Controles */}
      <div className="px-4 sm:px-5 py-4 border-b border-white/10 bg-[#13131A] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.24em] text-[#FFD700] truncate">
              {inboxMeta?.account || 'marketing@lunatika.com.br'}
            </p>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-0.5">
              <h1 className="font-display text-xl tracking-[0.06em] text-[#F4F4F6]">Webmail</h1>
              {lastSync && (
                <span className="tabular-nums text-[11px] text-[#A1A1AA]">
                  Sincronizado às {lastSync.toLocaleTimeString('pt-BR')}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onSyncInbox()}
              disabled={loadingInbox}
              className="min-h-[40px] inline-flex items-center justify-center gap-2 border border-white/10 bg-[#0A0A0D] px-3.5 py-2 text-xs font-medium uppercase tracking-[0.14em] text-[#F4F4F6] hover:border-white/25 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FFD700]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#FFD700] shrink-0 ${loadingInbox ? 'animate-spin' : ''}`}
              />
              <span>Sincronizar</span>
            </button>
            <button
              type="button"
              onClick={handleOpenCompose}
              className="min-h-[40px] inline-flex items-center justify-center gap-2 bg-[#FFD700] text-[#0A0A0D] font-bold text-xs uppercase tracking-[0.16em] px-4 py-2 hover:bg-[#F5F5DC] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FFD700]"
            >
              <PenSquare className="w-4 h-4 shrink-0" />
              <span>Escrever</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
            {inboxMeta && inboxMeta.folders.length > 0 && (
              <div className="relative flex items-center">
                <Folder className="w-3.5 h-3.5 text-[#FFD700] absolute left-3 pointer-events-none" />
                <select
                  aria-label="Selecionar pasta de e-mail"
                  value={currentFolder}
                  onChange={(e) => {
                    setSelectedUid(null);
                    setSelectedMessage(null);
                    onChangeFolder(e.target.value);
                  }}
                  className="w-full sm:w-auto min-w-[170px] min-h-[40px] bg-[#0A0A0D] border border-white/10 pl-8 pr-8 py-2 text-xs font-medium text-[#F4F4F6] focus:outline-none focus:border-[#FFD700] cursor-pointer"
                >
                  {inboxMeta.folders.map((folderName) => (
                    <option key={folderName} value={folderName}>
                      {formatImapFolderLabel(folderName)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 sm:inline-flex border border-white/10 bg-[#0A0A0D] shrink-0">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`min-h-[40px] px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
                  filterMode === 'all'
                    ? 'bg-[#1C1C26] text-[#F4F4F6] border-r border-white/10'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F6] border-r border-white/10'
                }`}
              >
                Todos ({inbox.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('unread')}
                className={`min-h-[40px] px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
                  filterMode === 'unread'
                    ? 'bg-rose-950/70 text-rose-200'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                }`}
              >
                Não lidos ({unreadCount})
              </button>
            </div>
          </div>

          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por assunto, remetente ou trecho…"
              className="w-full min-h-[40px] bg-[#0A0A0D] border border-white/10 pl-10 pr-3 py-2 text-xs text-[#F4F4F6] placeholder:text-[#A1A1AA]/70 focus:outline-none focus:border-[#FFD700]"
            />
          </div>
        </div>

        {inboxError && (
          <div className="flex flex-wrap items-center justify-between gap-3 border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200">
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              {inboxError}
            </span>
            <button
              type="button"
              onClick={() => void onSyncInbox()}
              className="underline text-[#FFD700] hover:text-white cursor-pointer"
            >
              Tentar novamente
            </button>
          </div>
        )}
      </div>

      {/* Lista + Leitor */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Lista de Mensagens */}
        <section className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-white/10 overflow-y-auto divide-y divide-white/8 bg-[#0E0E14]">
          {showSkeleton ? (
            <div className="p-4 space-y-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="h-16 bg-[#1C1C26] animate-pulse" />
              ))}
            </div>
          ) : filteredInbox.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Inbox className="w-7 h-7 text-[#A1A1AA]/50 mx-auto" />
              <p className="text-sm text-[#F4F4F6]">Nenhuma mensagem encontrada</p>
              <p className="text-xs text-[#A1A1AA]">
                {filterMode === 'unread'
                  ? 'Todos os e-mails da caixa já foram lidos.'
                  : 'Tente outro termo de busca ou sincronize a caixa IMAP.'}
              </p>
              {inboxMeta && (
                <p className="tabular-nums text-[11px] font-mono text-[#A1A1AA]/75 pt-2">
                  Conta: {inboxMeta.account} · Pasta: {formatImapFolderLabel(inboxMeta.folder)} (
                  {inboxMeta.total_in_folder} no servidor)
                </p>
              )}
            </div>
          ) : (
            filteredInbox.map((item) => {
              const isSelected = selectedUid === item.uid;
              return (
                <button
                  key={item.uid}
                  type="button"
                  onClick={() => void handleOpenMessage(item)}
                  className={`relative w-full text-left px-5 py-4 transition-colors duration-150 cursor-pointer ${
                    isSelected ? 'bg-[#1C1C26]' : 'hover:bg-[#15151E]'
                  }`}
                >
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-0 bottom-0 w-[3px] bg-[#FFD700]"
                    />
                  )}
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-medium text-[#F4F4F6] truncate flex items-center gap-2">
                      {!item.lido && (
                        <span
                          aria-label="Não lido"
                          className="w-2 h-2 rounded-full bg-rose-500 inline-block shrink-0"
                        />
                      )}
                      {item.remetente}
                    </span>
                  </div>
                  <p
                    className={`text-sm truncate ${
                      !item.lido ? 'font-semibold text-[#FFD700]' : 'text-[#F4F4F6]/90'
                    }`}
                  >
                    {item.assunto}
                  </p>
                  <p className="text-xs text-[#A1A1AA] truncate mt-1">{item.resumo}</p>
                  <p className="tabular-nums text-[10px] text-[#A1A1AA]/70 mt-1.5">{item.data}</p>
                </button>
              );
            })
          )}
          {inboxMeta?.next_before_uid ? (
            <div className="p-4 flex flex-col items-center gap-2">
              <p className="tabular-nums text-[11px] text-[#A1A1AA]">
                {inbox.length} de {inboxMeta.total_in_folder} mensagens
              </p>
              <button
                type="button"
                onClick={() => void onLoadMore()}
                disabled={loadingMore}
                className="min-h-[40px] border border-white/10 bg-[#0A0A0D] px-4 py-2 text-xs font-medium uppercase tracking-[0.14em] text-[#F4F4F6] hover:border-[#FFD700]/60 transition-colors cursor-pointer disabled:opacity-50"
              >
                {loadingMore ? 'Carregando…' : 'Carregar mais antigas'}
              </button>
            </div>
          ) : null}
        </section>

        {/* Leitor de E-mail */}
        <section className="lg:col-span-7 bg-[#13131A] flex flex-col min-h-0">
          {loadingMessage ? (
            <div className="p-6 space-y-4">
              <div className="h-6 w-2/3 bg-[#1C1C26] animate-pulse" />
              <div className="h-3 w-1/3 bg-[#1C1C26]/70 animate-pulse" />
              <div className="h-48 w-full bg-[#1C1C26]/60 animate-pulse mt-6" />
            </div>
          ) : selectedMessage ? (
            <>
              <div className="p-5 border-b border-white/10 bg-[#111118] flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <h2 className="font-display text-lg tracking-[0.04em] text-[#F4F4F6] break-words">
                    {selectedMessage.assunto}
                  </h2>
                  <p className="text-xs text-[#A1A1AA]">
                    De: <span className="text-[#F4F4F6]">{selectedMessage.remetente}</span>
                  </p>
                  <p className="tabular-nums text-[11px] text-[#A1A1AA]/75">
                    {selectedMessage.data}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleReply}
                    className="min-h-[38px] inline-flex items-center gap-1.5 bg-[#FFD700] text-[#0A0A0D] font-bold text-xs uppercase tracking-[0.14em] px-3.5 py-2 hover:bg-[#F5F5DC] transition-colors cursor-pointer"
                  >
                    <Reply className="w-3.5 h-3.5" />
                    Responder
                  </button>
                  {/* Move para a lixeira; dentro da própria lixeira não há exclusão definitiva */}
                  {!isTrashFolder(currentFolder) && (
                    <button
                      type="button"
                      title="Mover e-mail para a lixeira"
                      aria-label="Excluir e-mail"
                      onClick={() => void handleDelete(selectedMessage.uid)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 border border-rose-500/40 bg-rose-950/30 text-rose-300 text-xs uppercase tracking-[0.14em] px-3 py-2 hover:bg-rose-900/50 hover:text-white transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Excluir
                    </button>
                  )}
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-6 bg-[#0A0A0D]">
                {selectedMessage.html ? (
                  <EmailFrame
                    key={`${currentFolder}:${selectedMessage.uid}`}
                    html={selectedMessage.html}
                    title={selectedMessage.assunto}
                  />
                ) : (
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[#F4F4F6]">
                    {selectedMessage.texto || '(Mensagem sem conteúdo)'}
                  </pre>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-2">
              <p className="font-display text-base tracking-[0.08em] text-[#F4F4F6]/80">
                Selecione uma correspondência
              </p>
              <p className="text-xs text-[#A1A1AA] max-w-xs">
                Escolha um e-mail na lista ao lado para ler o conteúdo completo ou responder ao cliente.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Modal Compositor */}
      {composeOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#13131A] border border-white/15 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
              <h3 className="font-display text-base tracking-[0.08em] text-[#F4F4F6]">
                {inReplyTo ? 'Responder E-mail' : 'Nova Mensagem'}
              </h3>
              <button
                type="button"
                aria-label="Fechar compositor"
                onClick={() => setComposeOpen(false)}
                className="p-1.5 text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSend} className="space-y-4">
              <div>
                <label className="block text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA] mb-1.5">
                  Destinatário
                </label>
                <input
                  type="email"
                  required
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  placeholder="cliente@exemplo.com"
                  className="w-full min-h-[42px] bg-[#0A0A0D] border border-white/10 px-3 py-2 text-sm text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
                />
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA] mb-1.5">
                  Assunto
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Assunto do e-mail"
                  className="w-full min-h-[42px] bg-[#0A0A0D] border border-white/10 px-3 py-2 text-sm text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
                />
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA] mb-1.5">
                  Mensagem
                </label>
                <textarea
                  required
                  rows={7}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Escreva sua mensagem (aceita HTML)…"
                  className="w-full bg-[#0A0A0D] border border-white/10 px-3 py-2.5 text-sm text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
                />
              </div>
              <label className="flex items-center gap-2.5 text-xs text-[#F4F4F6]/90 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useTemplate}
                  onChange={(e) => setUseTemplate(e.target.checked)}
                  className="accent-[#FFD700] w-4 h-4"
                />
                Envolver no template editorial dark da Lunátika
              </label>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="min-h-[42px] px-4 py-2 text-xs uppercase tracking-[0.16em] border border-white/10 bg-[#0A0A0D] text-[#F4F4F6] hover:border-white/25 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="min-h-[42px] inline-flex items-center gap-2 bg-[#FFD700] text-[#0A0A0D] font-bold text-xs uppercase tracking-[0.16em] px-5 py-2 hover:bg-[#F5F5DC] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sending ? 'Enviando…' : 'Enviar mensagem'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
