# Maju Print — Catálogo

Catálogo web (mobile-first) em que a cliente escolhe um modelo, envia a foto, monta o carrinho e envia o pedido pelo WhatsApp. A equipe gerencia pedidos e catálogo em `/admin`.

Roda 100% no plano gratuito do Cloudflare: **Workers + D1 + R2 + Turnstile**.
Documentação: [`estrutura.md`](estrutura.md) (arquitetura), [`GuiaDesign.md`](GuiaDesign.md) (identidade visual), [`Commit.md`](Commit.md) (commits).

## Stack

React 18 + Vite + React Router + Tailwind · Zustand · Hono (Worker) · D1 + Drizzle · R2 · Zod · fflate · Phosphor Icons · TypeScript estrito.

## Rodar localmente

```bash
npm install
cp .dev.vars.example .dev.vars        # troque SESSAO_SEGREDO por um valor aleatório
npm run db:migrar:local               # cria as tabelas no D1 local
npm run db:seed:local                 # dados de EXEMPLO (opcional)
npm run dev                           # http://localhost:5173
```

- O `.dev.vars.example` usa as chaves **de teste** do Turnstile (sempre aprovam).
- O painel (`/admin`) exige login. Cadastre a conta inicial **uma única vez** por banco com `npm run admin:provisionar -- --local` (usuário e senha são digitados no terminal; só o hash é gravado). No primeiro login o painel obriga a trocar a senha, e a inicial deixa de valer para sempre.

## Testes

```bash
npm run typecheck                     # TypeScript (front, worker e testes)
npm test                              # testes unitários (Vitest)
ADMIN_USUARIO=... ADMIN_SENHA=... node scripts/teste-fluxo.mjs http://localhost:5173   # fluxo completo da API (com npm run dev rodando)
node scripts/teste-login.mjs           # segurança do login, num banco descartável (instruções no topo do arquivo)
```

Limpeza agendada (cron) em desenvolvimento: `curl http://localhost:5173/cdn-cgi/handler/scheduled`.

## Deploy (primeira vez)

```bash
npx wrangler d1 create catalogo-db    # copie o database_id para o wrangler.jsonc
npx wrangler r2 bucket create fotos
npm run db:migrar:remoto
npm run admin:provisionar -- --remoto   # conta inicial do painel (uma única vez)
npx wrangler secret put SESSAO_SEGREDO
npx wrangler secret put TURNSTILE_SECRET
npm run deploy
```

Antes do deploy, preencha em `wrangler.jsonc`: `database_id` e `TURNSTILE_SITE_KEY` (real). Depois do deploy, entre em `/admin/entrar` com a conta provisionada, troque a senha e cadastre categorias, tamanhos, papéis, preços, modelos e o número do WhatsApp em `/admin`.

## Organização

```
migrations/          SQL do D1 (nunca editar uma migração já aplicada)
scripts/             seed de exemplo e teste de fluxo
src/compartilhado/   tipos, esquemas Zod e cálculo de preço (front + worker)
src/worker/          API Hono, middlewares (sessão da loja, login do painel), serviços (pedidos, WhatsApp, limpeza)
src/app/             React: páginas da cliente, painel admin, componentes e stores
testes/              testes unitários
assets/marca/        arquivos originais da logo e da mascote
```
