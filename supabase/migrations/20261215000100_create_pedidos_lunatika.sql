-- Migration: Criação da tabela de pedidos (Entrega + NF-e + Asaas) da Lunátika Store
CREATE SEQUENCE IF NOT EXISTS public.pedidos_lunatika_seq START 1;

CREATE TABLE IF NOT EXISTS public.pedidos_lunatika (
  -- Identificação
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_pedido text NOT NULL UNIQUE DEFAULT (
    'LUN-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.pedidos_lunatika_seq')::text, 4, '0')
  ),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),

  -- Dados do Comprador / Fiscais (NF-e)
  tipo_pessoa text NOT NULL DEFAULT 'PF' CHECK (tipo_pessoa IN ('PF', 'PJ')),
  nome_completo text NOT NULL,
  cpf_cnpj text NOT NULL,
  inscricao_estadual text,
  email text NOT NULL,
  telefone text NOT NULL,

  -- Endereço de Entrega e Faturamento
  cep text NOT NULL,
  logradouro text NOT NULL,
  numero text NOT NULL,
  complemento text,
  bairro text NOT NULL,
  cidade text NOT NULL,
  uf text NOT NULL CHECK (char_length(uf) = 2),
  codigo_ibge text,

  -- Valores e Pagamento (Asaas)
  status_pedido text NOT NULL DEFAULT 'aguardando_pagamento' CHECK (
    status_pedido IN (
      'aguardando_pagamento',
      'pago',
      'em_producao',
      'enviado',
      'entregue',
      'cancelado'
    )
  ),
  metodo_pagamento text NOT NULL CHECK (metodo_pagamento IN ('PIX', 'CREDIT_CARD')),
  asaas_payment_id text,
  subtotal numeric(10, 2) NOT NULL DEFAULT 0,
  valor_frete numeric(10, 2) NOT NULL DEFAULT 0,
  desconto numeric(10, 2) NOT NULL DEFAULT 0,
  valor_total numeric(10, 2) NOT NULL DEFAULT 0,

  -- Entrega / Logística
  transportadora text,
  prazo_entrega_dias integer,
  codigo_rastreio text,
  link_rastreio text,

  -- Nota Fiscal (NF-e)
  nfe_status text NOT NULL DEFAULT 'pendente' CHECK (nfe_status IN ('pendente', 'emitida', 'cancelada')),
  nfe_numero text,
  nfe_chave_acesso text,
  nfe_pdf_url text,
  nfe_xml_url text,

  -- Itens do Pedido (JSONB: [{ produto_id, nome, variacao, quantidade, preco_unitario, ncm, cfop, peso_kg }])
  itens jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_pedidos_lunatika_user_id ON public.pedidos_lunatika (user_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_lunatika_status ON public.pedidos_lunatika (status_pedido);
CREATE INDEX IF NOT EXISTS idx_pedidos_lunatika_nfe_status ON public.pedidos_lunatika (nfe_status);
CREATE INDEX IF NOT EXISTS idx_pedidos_lunatika_asaas_id ON public.pedidos_lunatika (asaas_payment_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_lunatika_criado_em ON public.pedidos_lunatika (criado_em DESC);

-- Trigger para atualizar atualizado_em automaticamente
CREATE OR REPLACE FUNCTION public.set_pedidos_lunatika_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.atualizado_em = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_pedidos_lunatika_updated_at ON public.pedidos_lunatika;
CREATE TRIGGER trg_pedidos_lunatika_updated_at
  BEFORE UPDATE ON public.pedidos_lunatika
  FOR EACH ROW
  EXECUTE FUNCTION public.set_pedidos_lunatika_updated_at();

-- Row Level Security (RLS)
ALTER TABLE public.pedidos_lunatika ENABLE ROW LEVEL SECURITY;

-- Cliente autenticado vê apenas os próprios pedidos
DROP POLICY IF EXISTS "Cliente visualiza proprios pedidos" ON public.pedidos_lunatika;
CREATE POLICY "Cliente visualiza proprios pedidos"
  ON public.pedidos_lunatika
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Administradores autenticados (admins_lunatika) têm acesso total
DROP POLICY IF EXISTS "Admins tem acesso total aos pedidos" ON public.pedidos_lunatika;
CREATE POLICY "Admins tem acesso total aos pedidos"
  ON public.pedidos_lunatika
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.admins_lunatika a
      WHERE lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.admins_lunatika a
      WHERE lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

-- Backend (service_role) tem acesso total
DROP POLICY IF EXISTS "Service role tem acesso total aos pedidos" ON public.pedidos_lunatika;
CREATE POLICY "Service role tem acesso total aos pedidos"
  ON public.pedidos_lunatika
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
