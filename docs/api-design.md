# Design da API da Lunátika Store (proposta REST /v1)

Proposta gerada com o template "Design de API RESTful (boas práticas)" aplicado ao backend atual
(`backend/main.py`). Nada aqui foi implementado: é um plano para migrar sem quebrar o frontend.

**Produto:** loja de camisetas, canecas e esculturas 3D (React na Vercel + FastAPI na VPS)
**Recursos:** produtos, fretes, pedidos, pagamentos, webhooks, administradores, e-mails, webmail
**Auth:** JWT do Supabase (admin); rotas públicas da loja sem login
**Público:** só o nosso frontend e o painel admin (API interna, sem parceiros)
**Stack:** Python/FastAPI + Supabase (PostgreSQL)

---

## 1. Rotas atuais e problemas

| Rota atual | Problema |
|---|---|
| `POST /frete/calcular` (+ alias `/calcular-frete`) | Verbo na URL; alias duplicado |
| `POST /pagamento/processar` | Verbo na URL; cria cobrança mas devolve 200; **sem chave de idempotência**: clique duplo pode gerar duas cobranças |
| `POST /emails/boas-vindas` | **Sem autenticação**: qualquer pessoa pode disparar e-mail para qualquer endereço (abuso/spam com o domínio da loja) |
| `POST /webhook/asaas` | OK (token no header, idempotente por `transaction_id`) |
| `GET /admin/pedidos`, `PATCH /admin/pedidos/{id}` | Sem paginação; filtros fora do padrão |
| `GET/POST/DELETE /admin/admins` | `DELETE` devolve 200 com corpo; `{email}` no caminho exige encode |
| `/mail/*` | Fora do prefixo `/admin`; `DELETE /mail/message/{uid}` **não recebe a pasta**, então só age na INBOX |
| Produtos | Não existe endpoint; o catálogo (`catalogo.json`) só é lido pelo servidor e duplicado em `src/data/products.ts` |
| Erros | `{"detail": "texto"}` nos nossos, mas lista de objetos nos 422 do FastAPI: o frontend precisa tratar dois formatos |
| CORS | `allow_origins=["*"]` junto com `allow_credentials=True`; deveria listar só `lunatika.com.br` e `www` |
| Versão / limites | Sem `/v1` e sem rate limiting |

## 2. Convenções

- **Base URL:** `https://api.lunatika.com.br/v1` (pela Vercel: `/api/v1`, o prefixo `/api` já é removido pelo middleware).
- **Versão no caminho.** As rotas atuais continuam funcionando como alias até o frontend migrar.
- **Recursos** em plural, minúsculas, kebab-case; ação só quando não for CRUD (`/pedidos/{id}/etiqueta`).
- JSON em `snake_case`, datas ISO 8601 UTC, dinheiro como número com 2 casas (BRL).

| Ruim (hoje) | Bom |
|---|---|
| `POST /pagamento/processar` | `POST /v1/pagamentos` |
| `POST /frete/calcular` | `POST /v1/cotacoes-frete` |
| `GET /mail/inbox?folder=` | `GET /v1/admin/mail/pastas/{pasta}/mensagens` |
| `POST /admin/emails/disparar` | `POST /v1/admin/campanhas` |

## 3. Endpoints

### Públicos (loja)
| Método | URL | Status | Observação |
|---|---|---|---|
| GET | `/v1/produtos` | 200 | Lê `catalogo.json`; filtros `categoria`, `q`; cache 5 min |
| GET | `/v1/produtos/{id}` | 200 / 404 | `PRODUTO_NAO_ENCONTRADO` |
| POST | `/v1/cotacoes-frete` | 200 | Body: `cep_destino`, `itens[{produto_id, quantity}]` |
| POST | `/v1/pagamentos` | **201** / 400 / 409 | Header obrigatório `Idempotency-Key`; PIX devolve `qr_code`, `payload`, `invoice_url` |
| GET | `/v1/pagamentos/{id}` | 200 | Permite o front consultar o status do PIX sem recarregar |

### Webhook (token no header)
| POST | `/v1/webhooks/asaas` | 200 / 401 | Mantém a regra atual de idempotência |

### Administração (JWT + admin; `/v1/admin/...`)
| Método | URL | Status |
|---|---|---|
| GET | `/pedidos` | 200, paginado |
| GET | `/pedidos/{id}` | 200 / 404 |
| PATCH | `/pedidos/{id}` | 200 / 404 / 422 (rastreio, status, NF-e) |
| POST | `/pedidos/{id}/etiqueta` | 202 (emite/reemite etiqueta SuperFrete) |
| GET / POST | `/admins` | 200 / **201** |
| DELETE | `/admins/{email}` | **204** |
| GET | `/campanhas` (histórico) / POST `/campanhas` (disparo) | 200 / 202 |
| GET | `/mail/pastas` | 200 |
| GET | `/mail/pastas/{pasta}/mensagens` | 200, paginado |
| GET | `/mail/pastas/{pasta}/mensagens/{uid}` | 200 / 404 |
| DELETE | `/mail/pastas/{pasta}/mensagens/{uid}` | 204 (a pasta passa a fazer parte da URL) |
| POST | `/mail/mensagens` | 202 (envio) |

`PUT` não é necessário: nada aqui substitui um recurso inteiro.

## 4. Erros padronizados

Um único formato, inclusive para validação (handler global para `HTTPException` e `RequestValidationError`):

```json
{
  "error": {
    "code": "CEP_INVALIDO",
    "message": "As forças ocultas recusaram esta transação: CEP inválido.",
    "status": 422,
    "details": [{ "field": "cep_destino", "issue": "deve ter 8 dígitos" }],
    "request_id": "req_8f2c1a"
  }
}
```

**Implementado (passo 2):** o corpo também traz `detail` (texto) para os clientes antigos; a validação (422) devolve `detail` como texto e a lista por campo em `error.details`; toda resposta ganha o header `X-Request-ID`.

Códigos úteis: `PRODUTO_NAO_ENCONTRADO`, `PAGAMENTO_RECUSADO`, `FRETE_INDISPONIVEL`, `NAO_AUTORIZADO`, `LIMITE_EXCEDIDO`.
A mensagem mantém a voz da marca; o `code` é o que o frontend usa na lógica.

## 5. Paginação, filtros e ordenação

- Pedidos e mensagens: **cursor** (`?limit=30&cursor=...`). Resposta: `{ "data": [...], "meta": { "next_cursor": "...", "total": 142 } }`.
  Para e-mails o cursor é o UID, pois o IMAP já ordena assim.
- Filtros por nome: `?status_pedido=pago&nfe_status=pendente&q=maria`. Ordenação: `?sort=-criado_em`.
- Limite máximo de 100 por página.

## 6. Autenticação, autorização e limites

- **Admin:** Bearer JWT do Supabase (já existe). Trocar a busca `ilike` por igualdade exata do e-mail normalizado, porque `%` e `_` funcionam como curinga nesse operador.
- **Rotas públicas:** sem login, mas com rate limiting por IP (ex.: `slowapi` ou regra no Caddy): 30/min para cotação, 10/min para pagamentos.
- **Boas-vindas:** deixar de ser rota pública. Disparar do próprio backend a partir do evento de cadastro, ou exigir o JWT do usuário recém-criado e enviar só para o e-mail dele.
- **Webhook:** manter o token e comparar com `hmac.compare_digest`.

## 7. Boas práticas adicionais

- **Idempotência:** `Idempotency-Key` em `POST /v1/pagamentos`; guardar a chave e a resposta por 24 h (tabela no Supabase) e devolver a mesma resposta na repetição.
- **CORS:** `allow_origins=["https://lunatika.com.br","https://www.lunatika.com.br"]` (+ `http://localhost:5173` só em dev); sem `*`.
- **Cache:** `Cache-Control: public, max-age=300` em `/produtos`; `no-store` em tudo que tem token.
- **Compressão:** `GZipMiddleware` (os JSONs de webmail e pedidos são grandes).
- **Observabilidade:** gerar `request_id` por requisição e devolvê-lo no header e no erro.
- **Fechar a 8001:** já feito; o acesso é só por HTTPS no Caddy.

## 8. OpenAPI

O FastAPI já gera `/openapi.json` e `/docs`. Para a v1:
1. Dar `operation_id` e `response_model` a cada rota (hoje a maioria devolve `dict[str, Any]`).
2. Declarar o esquema de erro uma vez (`responses={4xx: {"model": ErroResposta}}`) em um `APIRouter(prefix="/v1")`.
3. Expor `/docs` só em desenvolvimento, ou atrás de autenticação.

Trecho de exemplo:

```yaml
paths:
  /v1/pagamentos:
    post:
      operationId: criarPagamento
      parameters:
        - { name: Idempotency-Key, in: header, required: true, schema: { type: string } }
      responses:
        "201": { description: Cobrança criada }
        "409": { description: Chave de idempotência em uso com outro corpo }
        "422": { $ref: "#/components/responses/Erro" }
```

## Ordem sugerida de migração (sem quebrar nada)

1. **Segurança primeiro:** CORS restrito, boas-vindas protegida, `ilike` → igualdade, rate limiting, `Idempotency-Key` no pagamento.
2. Handler global de erros no formato novo e ajuste do `apiRequest` no frontend para lê-lo (aceitando também `detail`).
3. Criar o `APIRouter(prefix="/v1")` com as rotas novas; manter as antigas como alias.
4. Paginação em `/admin/pedidos` e nas mensagens; pasta na URL do `DELETE` de e-mail.
5. `GET /v1/produtos` e remoção da duplicação do catálogo no frontend.
6. Migrar o frontend para `/v1`, observar os logs por uma semana e só então remover os aliases.

## Estado da migração

- **Passo 1 e 2:** feitos (segurança, idempotência, erros padronizados).
- **Passo 3:** feito. `/v1` com paginação `{data, meta}` em pedidos, histórico de e-mails e envios do webmail; cursor `before_uid` no IMAP; filtros e `q` no banco; aliases para as demais rotas; `/docs` e `/openapi.json` só com `DOCS_TOKEN`. O frontend usa `/v1` e cai nas rotas antigas se o backend ainda não as tiver.
- **Pendente:** catálogo em `/v1/produtos`, `DELETE` de e-mail com pasta, migrar o checkout para `/v1` e remover os aliases.
