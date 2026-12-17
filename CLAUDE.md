# CLAUDE.md

Lunátika Store is a Brazilian e-commerce storefront with a punk/occult theme. It sells T-shirts, mugs and 3D-printed resin sculptures. It has two parts:

- **Frontend**: a React 19 + TypeScript + Vite 8 single-page app in `src/`. It uses Tailwind v4, framer-motion, zustand, react-hook-form + zod and Supabase Auth.
- **Backend**: a single-file FastAPI service, `backend/main.py`. It handles payments (Asaas), shipping (SuperFrete), WhatsApp messages (Evolution API v2), email (Resend) and order storage (Supabase).

All UI text, identifiers, DB tables, log messages and error messages are in **Brazilian Portuguese**, written in the brand's voice ("relíquias", "pacto selado", "forças ocultas"…). Keep new copy consistent with that tone.

`README.md` is the unmodified Vite template and says nothing about this project. `src/App.css` is also template leftover and nothing imports it.

## Commands

```bash
npm install
npm run dev        # Vite dev server
npm run build      # tsc -b && vite build  (type-check is part of the build)
npm run lint       # oxlint (config: .oxlintrc.json)
npm run preview

# Backend (local)
cd backend && pip install -r requirements.txt
uvicorn main:app --reload --port 8000     # docs at http://localhost:8000/docs

# Backend (Docker / VPS)
docker build -t lunatika-backend backend/ && docker run --env-file backend/.env -p 8000:8000 lunatika-backend
```

There are no tests and no Python linter config. Use `npm run build` and `npm run lint` to check frontend changes.

## Environment

- Root `.env` (frontend, see `.env.example`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_BACKEND_URL` (defaults to `http://localhost:8000`).
  - If the Supabase vars are missing, `supabase` in `src/lib/supabase.ts` is `null`. The app still renders, and the auth actions set an error message.
- `backend/.env` (see `backend/.env.example`): Supabase (service key), Evolution API, SuperFrete (`SUPERFRETE_ENV=sandbox|production`), store sender address, Resend, Asaas (`ASAAS_ENV`, `ASAAS_WEBHOOK_TOKEN`).
  - `ASAAS_ENV` **defaults to `production`**.
  - `SUPERFRETE_ENV` defaults to `sandbox`.

## Deployment: two ways to run the same backend

1. **Vercel**: `vercel.json` rewrites `/api/(.*)` to `api/index.py`.
   - `api/index.py` imports `backend.main.app` and wraps it in `StripApiPrefixMiddleware`, which removes `/api`. Routes are therefore identical in both modes (`/api/frete/calcular` reaches `/frete/calcular`).
   - Vercel installs the **root** `requirements.txt`, which has no uvicorn.
2. **Docker/VPS**: `backend/Dockerfile` uses `backend/requirements.txt` and copies only `main.py`.

If you change Python dependencies, update **both** requirements files.

## Frontend architecture

- `src/App.tsx` is the only page; there is no router. It owns the state for:
  - the cart (`useState<CartItem[]>`; not persisted)
  - which modal or drawer is open
  - the active category filter

  Sections render top to bottom: Header → Hero → RelicsCategories → LaunchShelf → Print3DShowcase → Footer. The drawer and modals sit on top of them: CartDrawer, SearchModal, AuthModal, ClientSanctuaryModal.
- `src/data/products.ts` holds the static catalog: `CATEGORY_RELICS`, `LAUNCH_PRODUCTS` and `PRINT_3D_ANGLES`, plus `formatBRL`. No API serves products. Product images live in `public/images/` and brand assets in `public/brand/`.
- `src/store/useAuthStore.ts` is a zustand store. It handles:
  - the Supabase session
  - the profile, read from `perfis_lunatika`
  - the user's orders, read from `vendas_lunatika` and filtered by `user_id`
  - signIn, signUp, updateProfile and signOut

  On signUp it also sends a best-effort `POST ${BACKEND_URL}/emails/boas-vindas`.
- `src/utils/brValidation.ts` holds the Brazilian helpers:
  - CPF, CEP and phone masks
  - CPF check-digit validation
  - zod schemas `pactSignupSchema` and `profileAddressSchema`
  - `parseStructuredAddress`, which turns the single `endereco_padrao` string back into fields

  AuthModal and ClientSanctuaryModal use these schemas, and both auto-fill the address from ViaCEP (`viacep.com.br`).
- Addresses are stored as **one formatted string**: `"{rua}, {numero}[, {comp}] - {bairro}, {cidade}/{UF} - CEP {cep}"`. If you change the format in `signUp`, also change `parseStructuredAddress`.
- Styling comes from Tailwind v4 via `@tailwindcss/vite`. There is no tailwind.config; the theme tokens are in `@theme` in `src/index.css`:
  - colors `obsidian`, `charcoal`, `graphite`, `acid #FFD700`, `blood #D30000`, `bone #F5F5DC`
  - fonts Cinzel (serif, for headings) and Inter

  `src/index.css` also defines custom classes: `.grunge-noise-overlay`, `.punk-card`, `.btn-acid`, `.bg-grimoire-sky`… Components often use hex literals such as `text-[#F5F5DC]` instead of the tokens.
- TypeScript settings: `verbatimModuleSyntax` (use `import type`), `erasableSyntaxOnly` (no enums or parameter properties), and `noUnusedLocals`/`noUnusedParameters`.

## Backend (`backend/main.py`)

Endpoints:

| Route | Purpose |
|---|---|
| `GET /health` | Healthcheck |
| `POST /frete/calcular` | Gets shipping quotes from SuperFrete (`/api/v0/calculator`). Default services are `1,2,17,31` (PAC, SEDEX, Mini Envios, Loggi). |
| `POST /pagamento/processar` | Creates a charge through Asaas v3. `billingType` is `PIX` or `CREDIT_CARD`. It finds or creates the customer by CPF and puts the customer's phone in `externalReference`. For PIX it returns the QR code, `payload` and `invoiceUrl`. |
| `POST /emails/boas-vindas` | Sends the welcome email through Resend |
| `POST /webhook/asaas` | Post-sale pipeline (described below) |

The webhook pipeline runs on `PAYMENT_RECEIVED` and `PAYMENT_CONFIRMED`. If `ASAAS_WEBHOOK_TOKEN` is set, it checks the `asaas-access-token` header. Then it runs these steps in order:

1. **SuperFrete label.** Runs only if `shipping_address` is present. Failures are logged with `[INTERVENÇÃO MANUAL …]` and do not stop the remaining steps.
2. **Order row.** Inserts the order into `vendas_lunatika`. A failure here returns 500.
3. **WhatsApp message.** Sent through Evolution API. Missing config or a send error returns 500.
4. **Confirmation email.** Sent through Resend. Failures are swallowed.

User-facing errors start with `"As forças ocultas recusaram esta transação: …"`. CORS is `allow_origins=["*"]`.

## Database (Supabase)

`backend/supabase_auth_setup.sql` is meant to be pasted into the Supabase SQL editor. It:

- creates the `perfis_lunatika` table
- adds a trigger that creates a profile row from `raw_user_meta_data` when a user signs up
- adds `user_id` to `vendas_lunatika`
- adds RLS policies so users can only SELECT and UPDATE their own profile, and only SELECT their own orders

The script **assumes `vendas_lunatika` already exists**. Its CREATE statement is not in the repo; the columns used are `transaction_id, customer_name, phone, value, status, rastreio, created_at, user_id`.

## Known gotchas / inconsistencies

- **Checkout URL mismatch.** `CartDrawer` posts to the relative `/api/pagamento/processar`, which only works behind Vercel. `useAuthStore` uses `BACKEND_URL` instead. `vite.config.ts` has no dev proxy, so checkout fails under `npm run dev` unless you add a proxy or switch it to `BACKEND_URL`.
- **Checkout is PIX only.** The UI just opens `invoiceUrl` in a new tab. It sends no shipping quote, address or card data, and if the phone is missing it falls back to the hardcoded `11999999999`.
- **Webhook fields Asaas never sends.** The webhook reads `user_id`, `shipping_address`, `package` and `items` from the payment object. These are not real Asaas fields, and `processar_pagamento` does not forward `user_id` to Asaas. So in practice orders are stored without `user_id`, which means they don't appear in the customer's area, and no label is created automatically.
- **Duplicate orders are possible.** The webhook does a plain insert with no idempotency check on `transaction_id`. Asaas can send both `PAYMENT_CONFIRMED` and `PAYMENT_RECEIVED` for the same card payment, which would create two rows.
- **Missing CPF in the profile.** `fetchProfileAndOrders` doesn't select `cpf`, so the checkout reads the CPF from `user.user_metadata`.
- **Profile upsert may be ignored.** `perfis_lunatika` has no INSERT RLS policy, so the client-side upsert in `signUp` may be rejected. Its error is ignored, and the DB trigger is what actually creates the profile.
