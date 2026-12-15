-- Migration: Criação da tabela de logs de e-mails da Lunátika Store
CREATE TABLE IF NOT EXISTS public.logs_emails_lunatika (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  destinatario text NOT NULL,
  assunto text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('transacional', 'marketing')),
  status text NOT NULL CHECK (status IN ('enviado', 'erro')),
  erro_detalhe text,
  enviado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_logs_emails_lunatika_enviado_em
  ON public.logs_emails_lunatika (enviado_em DESC);

-- Habilita Row Level Security (RLS)
ALTER TABLE public.logs_emails_lunatika ENABLE ROW LEVEL SECURITY;

-- Leitura permitida apenas para usuários autenticados (ex.: admin no painel)
DROP POLICY IF EXISTS "Permitir leitura de logs para usuarios autenticados" ON public.logs_emails_lunatika;
CREATE POLICY "Permitir leitura de logs para usuarios autenticados"
  ON public.logs_emails_lunatika
  FOR SELECT
  TO authenticated
  USING (true);

-- Inserção permitida para service_role (backend FastAPI)
DROP POLICY IF EXISTS "Permitir insercao de logs pelo backend service_role" ON public.logs_emails_lunatika;
CREATE POLICY "Permitir insercao de logs pelo backend service_role"
  ON public.logs_emails_lunatika
  FOR INSERT
  TO service_role
  WITH CHECK (true);
