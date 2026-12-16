-- Migration: campos para emissão automática de etiqueta SuperFrete em pedidos_lunatika
ALTER TABLE public.pedidos_lunatika
  ADD COLUMN IF NOT EXISTS servico_id integer,
  ADD COLUMN IF NOT EXISTS pacote_ideal jsonb,
  ADD COLUMN IF NOT EXISTS superfrete_order_id text;

COMMENT ON COLUMN public.pedidos_lunatika.servico_id IS 'Código do serviço SuperFrete (1=PAC, 2=SEDEX, 17=Mini Envios, 3=Jadlog, 31=Loggi)';
COMMENT ON COLUMN public.pedidos_lunatika.pacote_ideal IS 'Pacote da cotação SuperFrete: {weight, height, width, length} (kg/cm)';
COMMENT ON COLUMN public.pedidos_lunatika.superfrete_order_id IS 'ID da etiqueta criada em /cart (idempotência)';

CREATE INDEX IF NOT EXISTS idx_pedidos_lunatika_superfrete_order_id
  ON public.pedidos_lunatika (superfrete_order_id);
