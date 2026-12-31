# Estrutura do Projeto — Catálogo Web de Fotos

> Documento de referência para a equipe e para o agente de IA que vai desenvolver o projeto.
> **Agente: leia este arquivo inteiro antes de escrever qualquer código e siga as regras da seção 12.**

---

## 1. Visão geral

Catálogo web, usado principalmente no **celular**, acessado pelo link do **Instagram**.

Fluxo da cliente:

1. Abre o link no Instagram → o site a leva para o **navegador externo** (Chrome/Safari).
2. Navega pelo catálogo de modelos.
3. Escolhe um modelo, **envia a foto dela**, escolhe **tamanho**, **papel** e **quantidade**.
4. Ou usa a aba **Personalizado**: envia a foto dela e escolhe entre **enviar um modelo de referência** (foto de um modelo que não está no site) ou **usar apenas a própria foto**; o tamanho pode ser um dos predefinidos ou **medidas livres em cm** (até 21 × 29,7 cm, folha A4).
5. Os itens vão para o **carrinho**, que mostra valores e **subtotal**.
6. Em **Finalizar**, preenche nome, WhatsApp (celular no formato `(DD) 9XXXX-XXXX`), endereço e **forma de pagamento** (Pix/dinheiro ou Cartão).
7. Toca em **Salvar e enviar** → o pedido é salvo e o **WhatsApp abre com a mensagem pronta**, contendo o **link do pedido no painel**.

Fluxo da equipe:

1. Recebe a mensagem no WhatsApp e toca no link do pedido.
2. Faz login no painel (usuário e senha) e vê o pedido com as fotos **em qualidade original** para baixar.
3. Combina entrega e **gera o link de pagamento manualmente** (fora do site).
4. Atualiza o status do pedido. Ao marcar **Entregue**, fotos e dados da cliente são **apagados 1 dia depois**.

**Fora do escopo (não implementar):**
- Pagamento no site (sem checkout, sem Pix gerado, sem integração com gateway). O site só **registra a forma de pagamento escolhida**.
- Pré-visualização da foto aplicada no modelo.
- Cadastro/login de clientes.

---

## 2. Requisito principal: caber no plano GRATUITO do Cloudflare

Todo o projeto deve rodar **sem custo** (apenas o domínio, se usado, é pago à parte).

| Recurso | Limite gratuito relevante | Como respeitar |
|---|---|---|
| Workers (API) | 100.000 requisições/dia · **10 ms de CPU** por requisição · 128 MB de memória · 50 subrequisições | Nada de processamento pesado no servidor (sem redimensionar imagem, sem gerar zip). Isso é feito no navegador. |
| Arquivos estáticos | Grátis e ilimitados · até 20.000 arquivos · 25 MiB por arquivo | O site (React) é servido como arquivo estático. |
| D1 (banco) | 5 milhões de linhas lidas/dia · 100.000 gravadas/dia · 500 MB por banco · 50 consultas por requisição | Usar índices, `batch()` e consultas enxutas. |
| R2 (fotos) | 10 GB armazenados · 1 milhão de escritas e 10 milhões de leituras/mês · download grátis | Limpeza automática (seção 8). Limite de 25 MB por foto. |
| Corpo da requisição | 100 MB | Upload de uma foto por requisição. |
| Cron Triggers | Disponível no plano gratuito | Uma tarefa de hora em hora para limpeza. |
| Turnstile | Grátis | Anti-robô no início do envio de fotos e pedidos. |

**Nunca** ativar recursos pagos (Workers Paid, Cloudflare Images, Queues pagas, etc.).

---

## 3. Tecnologias (stack)

| Camada | Tecnologia | Observação |
|---|---|---|
| Linguagem | **TypeScript** (estrito) | Em todo o projeto. |
| Front-end | **React 18 + Vite** | SPA, servida como arquivos estáticos do Worker. |
| Rotas do front | **React Router** | |
| Estilo | **Tailwind CSS** | Mobile-first. Cores tiradas da logo. |
| Estado do carrinho | **Zustand** com persistência em `localStorage` | O carrinho não se perde ao recarregar. |
| Back-end | **Hono** em Cloudflare Workers | Mesmo Worker serve a API e os arquivos estáticos. |
| Banco | **Cloudflare D1** (SQLite) + **Drizzle ORM** | Migrações em SQL na pasta `migrations/`. |
| Validação | **Zod** | Validar toda entrada da API. |
| Armazenamento de fotos | **Cloudflare R2** | Fotos originais, sem compressão. |
| Autenticação admin | **Login próprio** (usuário + senha) | Hash PBKDF2-SHA256 com salt; sessões no D1 com cookie HttpOnly. |
| Anti-robô | **Cloudflare Turnstile** | |
| Zip no navegador | **fflate** (ou JSZip) | Para "Baixar todas" no painel. |
| Deploy | **Wrangler** + Workers Builds (Git) | `git push` → deploy automático. |

---

## 4. Estrutura de pastas

```
catalogo/
├─ wrangler.jsonc               # Configuração do Worker: assets, D1, R2, cron, variáveis
├─ package.json
├─ tsconfig.json
├─ vite.config.ts
├─ tailwind.config.ts
├─ drizzle.config.ts
├─ estrutura.md                 # Este documento
├─ migrations/
│  └─ 0001_inicial.sql          # Criação das tabelas
├─ public/
│  ├─ logo.svg                  # Logo da marca
│  └─ favicon.png
└─ src/
   ├─ worker/                   # ===== SERVIDOR (Hono) =====
   │  ├─ index.ts               # App Hono, monta rotas, exporta fetch + scheduled
   │  ├─ env.ts                 # Tipos dos bindings (DB, FOTOS, variáveis)
   │  ├─ db/
   │  │  ├─ schema.ts           # Tabelas Drizzle
   │  │  └─ client.ts
   │  ├─ rotas/
   │  │  ├─ publico.ts          # Catálogo, preços, sessão (Turnstile), upload, criar pedido
   │  │  ├─ admin.ts            # Pedidos, modelos, categorias, preços, config, download
   │  │  └─ imagens.ts          # Serve imagens do catálogo (com cache)
   │  ├─ middlewares/
   │  │  ├─ adminAuth.ts        # Sessão do painel (cookie) e checagem de origem
   │  │  └─ sessao.ts           # Valida token de sessão (pós-Turnstile)
   │  ├─ servicos/
   │  │  ├─ precos.ts           # Cálculo de preço (mesma regra do front)
   │  │  ├─ whatsapp.ts         # Monta a mensagem e o link wa.me
   │  │  └─ limpeza.ts          # Lógica do cron
   │  └─ utils/
   │     ├─ ids.ts              # Geração de IDs e chaves aleatórias
   │     └─ dinheiro.ts         # Centavos ⇄ "R$ 0,00"
   ├─ compartilhado/            # ===== CÓDIGO USADO PELOS DOIS LADOS =====
   │  ├─ tipos.ts               # Tipos de Modelo, Item, Pedido...
   │  ├─ esquemas.ts            # Esquemas Zod
   │  ├─ calculo.ts             # Função pura de cálculo de preço
   │  ├─ financeiro.ts          # Contas, lançamentos e cálculo de saldos/meses do financeiro
   │  ├─ personalizado.ts       # Opção de modelo e tamanho personalizado (limite A4)
   │  └─ telefone.ts            # Máscara, validação e normalização do celular
   └─ app/                      # ===== FRONT-END (React) =====
      ├─ main.tsx
      ├─ App.tsx                # Rotas
      ├─ api.ts                 # Funções fetch para a API
      ├─ loja/
      │  └─ carrinho.ts         # Store Zustand do carrinho
      ├─ paginas/
      │  ├─ Catalogo.tsx        # /
      │  ├─ Modelo.tsx          # /modelo/:id
      │  ├─ Personalizado.tsx   # /personalizado
      │  ├─ Finalizar.tsx       # /finalizar
      │  ├─ Enviado.tsx         # /enviado
      │  └─ SairInstagram.tsx   # Tela de saída do navegador do Instagram
      ├─ admin/
      │  ├─ LayoutAdmin.tsx
      │  ├─ Pedidos.tsx         # /admin
      │  ├─ Pedido.tsx          # /admin/pedidos/:codigo
      │  ├─ Modelos.tsx         # /admin/modelos
      │  ├─ Detalhes.tsx        # /admin/detalhes (tamanhos e tipos de papel)
      │  ├─ Financeiro.tsx      # /admin/financeiro (caixa, caixinha, pagamentos feitos, meses)
      │  ├─ IdentidadeVisual.tsx # /admin/identidade (logo)
      │  ├─ Campanha.tsx        # /admin/campanha (personagem, título e texto do topo)
      │  ├─ EditorImagemMarca.tsx # upload com prévia, publicar, restaurar anterior, usar padrão
      │  └─ Config.tsx          # /admin/config
      └─ componentes/
         ├─ LayoutLoja.tsx      # Topo + conteúdo + rodapé das páginas da cliente
         ├─ Topo.tsx            # Logo + ícone do carrinho
         ├─ Rodape.tsx          # Contatos (telefone, WhatsApp, Instagram) e créditos
         ├─ Campo.tsx           # Campos de formulário, incluindo CampoCelular (com máscara)
         ├─ CardModelo.tsx
         ├─ Carrinho.tsx        # Lateral (desktop) / gaveta (celular)
         ├─ BarraCarrinho.tsx   # Barra fixa inferior no celular
         ├─ UploadFoto.tsx      # Upload com progresso + aviso de qualidade
         ├─ SeletorOpcoes.tsx   # Tamanho / papel / quantidade
         └─ AvisoQualidade.tsx
```

---

## 5. Banco de dados (D1)

Regras gerais:
- Valores em dinheiro sempre em **centavos (INTEGER)**.
- Datas em **INTEGER** (Unix timestamp em milissegundos).
- O item do pedido guarda **cópia** do nome do modelo, tamanho, papel e preço (o pedido não muda se o catálogo for editado).

```sql
-- migrations/0001_inicial.sql

CREATE TABLE categorias (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  nome      TEXT    NOT NULL,
  ordem     INTEGER NOT NULL DEFAULT 0,
  ativo     INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE modelos (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  categoria_id   INTEGER REFERENCES categorias(id),
  nome           TEXT    NOT NULL,
  descricao      TEXT,
  imagem_key     TEXT,                       -- capa: chave no R2 (catalogo/...)
  imagens_extras TEXT,                       -- migração 0004: JSON com até 2 fotos além da capa
  disponivel     INTEGER NOT NULL DEFAULT 1, -- 0 = esgotado (aparece, mas não adiciona)
  ativo          INTEGER NOT NULL DEFAULT 1, -- 0 = oculto do catálogo
  ordem          INTEGER NOT NULL DEFAULT 0,
  criado_em      INTEGER NOT NULL
);

CREATE TABLE tamanhos (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  nome    TEXT    NOT NULL,                  -- gerado pelas medidas: "10 × 15 cm" (o painel só pede largura e altura)
  largura_cm REAL,                           -- usado no aviso de qualidade
  altura_cm  REAL,
  ordem   INTEGER NOT NULL DEFAULT 0,
  ativo   INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE papeis (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  nome    TEXT    NOT NULL,                  -- "Fotográfico", "Adesivo", "Comum"
  ordem   INTEGER NOT NULL DEFAULT 0,
  ativo   INTEGER NOT NULL DEFAULT 1
);

-- Preço de cada modelo por tamanho × papel, salvo no cadastro do modelo.
-- modelo_id continua aceitando NULL no banco, mas o preço base foi removido (migração 0005).
CREATE TABLE precos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  modelo_id       INTEGER REFERENCES modelos(id),
  tamanho_id      INTEGER NOT NULL REFERENCES tamanhos(id),
  papel_id        INTEGER NOT NULL REFERENCES papeis(id),
  valor_centavos  INTEGER NOT NULL,
  UNIQUE (modelo_id, tamanho_id, papel_id)
);

CREATE TABLE pedidos (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo             TEXT    NOT NULL UNIQUE, -- ex.: "A7K2-9QX" (curto, legível)
  nome               TEXT    NOT NULL,
  telefone           TEXT    NOT NULL,
  endereco           TEXT    NOT NULL,
  pagamento          TEXT    NOT NULL CHECK (pagamento IN ('pix','cartao')),
  observacao         TEXT,
  subtotal_centavos  INTEGER NOT NULL,        -- soma dos itens com preço (personalizado = a orçar)
  tem_personalizado  INTEGER NOT NULL DEFAULT 0,
  status             TEXT    NOT NULL DEFAULT 'novo'
                     CHECK (status IN ('novo','confirmado','producao','entregue','cancelado')),
  criado_em          INTEGER NOT NULL,
  atualizado_em      INTEGER NOT NULL,
  entregue_em        INTEGER,
  apagar_em          INTEGER                  -- preenchido ao marcar entregue/cancelado
);
CREATE INDEX idx_pedidos_status ON pedidos(status, criado_em);
CREATE INDEX idx_pedidos_apagar ON pedidos(apagar_em);

CREATE TABLE itens (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id            INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  tipo                 TEXT    NOT NULL CHECK (tipo IN ('catalogo','personalizado')),
  modelo_id            INTEGER,               -- NULL se personalizado
  modelo_nome          TEXT    NOT NULL,      -- cópia ("Personalizado — ..." se for o caso)
  tamanho_nome         TEXT    NOT NULL,
  papel_nome           TEXT    NOT NULL,
  quantidade           INTEGER NOT NULL CHECK (quantidade > 0),
  preco_unit_centavos  INTEGER,               -- NULL = a orçar
  subtotal_centavos    INTEGER,               -- NULL = a orçar
  descricao            TEXT                   -- texto livre do personalizado
);
CREATE INDEX idx_itens_pedido ON itens(pedido_id);

CREATE TABLE fotos (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id        INTEGER NOT NULL REFERENCES itens(id) ON DELETE CASCADE,
  r2_key         TEXT    NOT NULL UNIQUE,
  funcao         TEXT    NOT NULL CHECK (funcao IN ('cliente','referencia')),
  nome_original  TEXT,
  tipo_mime      TEXT,
  bytes          INTEGER,
  largura        INTEGER,
  altura         INTEGER
);
CREATE INDEX idx_fotos_item ON fotos(item_id);

-- Fotos enviadas que ainda não foram vinculadas a um pedido.
CREATE TABLE uploads (
  id          TEXT    PRIMARY KEY,            -- ID aleatório retornado ao front
  r2_key      TEXT    NOT NULL UNIQUE,
  sessao      TEXT    NOT NULL,               -- só a mesma sessão pode usar este upload
  nome_original TEXT,
  tipo_mime   TEXT,
  bytes       INTEGER,
  largura     INTEGER,
  altura      INTEGER,
  criado_em   INTEGER NOT NULL
);
CREATE INDEX idx_uploads_criado ON uploads(criado_em);

CREATE TABLE config (
  chave  TEXT PRIMARY KEY,
  valor  TEXT NOT NULL
);
-- Chaves esperadas: whatsapp_numero, aviso_qualidade, texto_boas_vindas, nome_loja

-- Financeiro (migração 0006): cada movimento de dinheiro é um lançamento.
-- Contas: dinheiro e banco (= caixa) e caixinha (guardado, fora do caixa). Despesa e pagamento só saem de uma conta.
-- O CHECK ainda aceita 'pagamentos' (reserva da primeira versão), mas a API não aceita mais essa conta.
-- entrada → destino; despesa e pagamento → origem; transferencia → origem e destino (não muda o total).
CREATE TABLE lancamentos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo            TEXT    NOT NULL, -- entrada | despesa | pagamento | transferencia
  valor_centavos  INTEGER NOT NULL CHECK (valor_centavos > 0),
  origem          TEXT,             -- dinheiro | banco | caixinha | pagamentos
  destino         TEXT,
  descricao       TEXT    NOT NULL,
  pedido_codigo   TEXT,             -- cópia do código; o pedido é apagado, o lançamento fica
  data            TEXT    NOT NULL, -- 'AAAA-MM-DD' (dia de Brasília)
  criado_em       INTEGER NOT NULL
);
CREATE INDEX idx_lancamentos_data ON lancamentos(data);
CREATE UNIQUE INDEX idx_lancamentos_pedido ON lancamentos(pedido_codigo) WHERE pedido_codigo IS NOT NULL;
```

---

## 6. Armazenamento de fotos (R2)

Um bucket: **`fotos`**. Prefixos:

| Prefixo | Conteúdo | Quem acessa |
|---|---|---|
| `catalogo/<id-aleatorio>.webp` | Imagens dos modelos (já comprimidas no navegador do admin, ~200 KB) | Público, via `/img/:key` com cache |
| `pedidos/<id-aleatorio>/<nome>` | Fotos das clientes, **arquivo original sem alteração** | Somente admin |

Regras:
- Chaves sempre com ID aleatório (ex.: `crypto.randomUUID()`), nunca previsíveis.
- O bucket **não** é público. Fotos de clientes só saem pela rota admin (protegida).
- Tipos aceitos para cliente: `image/jpeg`, `image/png`, `image/heic`, `image/heif`, `image/webp`. Máximo **25 MB** por foto.
- O upload grava o corpo da requisição direto no R2 em streaming (`env.FOTOS.put(key, c.req.raw.body)`), sem carregar o arquivo inteiro na memória e sem processar a imagem.

---

## 7. API (Hono)

Todas as respostas em JSON. Entradas validadas com Zod.

### 7.1 Públicas

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/catalogo` | Categorias ativas + modelos ativos (com `disponivel`) + tamanhos + papéis + tabela de preços + config pública. **Uma chamada só** para montar o site. Pode usar cache de 60 s. |
| POST | `/api/sessao` | Recebe token do Turnstile, valida e devolve um **token de sessão assinado (HMAC)** válido por 2 h. |
| POST | `/api/uploads` | Requer token de sessão. Recebe **uma** foto (corpo binário + cabeçalhos com nome, tipo, largura, altura). Salva no R2 em `pedidos/...`, grava em `uploads` e retorna `{ uploadId }`. |
| DELETE | `/api/uploads/:id` | Requer a mesma sessão. Remove uma foto que a cliente desistiu de usar. |
| POST | `/api/pedidos` | Requer token de sessão. Recebe dados da cliente + itens (com `uploadId`s). **Recalcula os preços no servidor**, cria pedido, itens e fotos, move os registros de `uploads` para `fotos` e retorna `{ codigo, linkWhatsapp }`. |
| GET | `/img/:key` | Serve imagem do catálogo (`catalogo/*` apenas) com `Cache-Control: public, max-age=31536000, immutable`. |

### 7.2 Admin (todas exigem sessão do painel — middleware `adminAuth.ts`)

| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/admin/auth/entrar` | Usuário + senha. Erro sempre genérico; 5 erros em 15 min bloqueiam o IP por 15 min (429). Cria sessão de 12 h. |
| POST | `/api/admin/auth/trocar-senha` | Senha atual + nova (mín. 10 caracteres, diferente da atual e da inicial). Encerra todas as sessões e cria uma nova. |
| POST | `/api/admin/auth/sair` | Encerra a sessão no servidor e apaga o cookie. |

Enquanto a senha inicial não é trocada, toda rota do painel (exceto `/eu` e as de cima) responde **403** `troca_senha_obrigatoria`. Sem sessão: **401** `login_necessario`.


| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/admin/pedidos?status=` | Lista paginada. |
| GET | `/api/admin/pedidos/:codigo` | Pedido completo com itens e fotos. |
| PATCH | `/api/admin/pedidos/:codigo` | Muda status. Ao virar `entregue` ou `cancelado`: `apagar_em = agora + 24 h`. Se voltar para outro status: `apagar_em = NULL`. |
| GET | `/api/admin/fotos/:id` | Baixa a foto **original** (`Content-Disposition: attachment; filename="<codigo>_<item>_<nome>"`). |
| CRUD | `/api/admin/categorias` | |
| CRUD | `/api/admin/modelos` | Fotos: `POST /:id/imagens` acrescenta uma (WebP comprimido no navegador; até 3, a 1ª é a capa) e `PUT /:id/imagens` reordena/remove. No catálogo giram em carrossel. |
| POST | `/api/admin/modelos/:id/duplicar` | Nova versão do produto: copia dados, foto e preços específicos; nasce oculta. |
| CRUD | `/api/admin/tamanhos`, `/api/admin/papeis` | |
| PUT | `/api/admin/modelos/:id/precos` | Salva os preços do modelo: um valor por tamanho × papéis marcados (`batch`). |
| GET/PUT | `/api/admin/config` | |
| GET | `/api/admin/eu` | Usuário da sessão e se ainda precisa trocar a senha inicial. |
| GET | `/api/admin/marca` | Logo e personagem: URL atual e anterior de cada uma. |
| PUT | `/api/admin/marca/:item` | `item` = `logo` ou `mascote`. Corpo PNG/WebP até 2 MB; tipo, tamanho e assinatura do arquivo validados. A atual vira a anterior. |
| POST | `/api/admin/marca/:item/restaurar` | Troca a atual pela anterior. |
| DELETE | `/api/admin/marca/:item` | Volta à imagem padrão do site (a atual vira a anterior). |
| GET | `/api/admin/financeiro?mes=AAAA-MM` | Somas por mês/tipo/conta (um `GROUP BY`) + lançamentos do mês. Saldos e acumulado são calculados no navegador (`compartilhado/financeiro.ts`). |
| POST | `/api/admin/financeiro/lancamentos` | Entrada, despesa, pagamento ou transferência. Entrada com `pedidoCodigo` = recebimento do pedido (um por pedido; 409 se repetir). |
| DELETE | `/api/admin/financeiro/lancamentos/:id` | Apaga o lançamento (no recebimento, o pedido volta a ficar sem recebimento). |

---

## 8. Limpeza automática (Cron)

`wrangler.jsonc` → `"triggers": { "crons": ["0 * * * *"] }` (de hora em hora).

A cada execução (`servicos/limpeza.ts`):

1. **Pedidos vencidos:** `apagar_em <= agora` → apaga as fotos no R2 e depois o pedido no D1 (itens e fotos saem em cascata).
2. **Uploads abandonados:** registros em `uploads` com mais de **24 h** → apaga no R2 e no D1.
3. **Pedidos esquecidos:** status `novo` há mais de **15 dias** → apaga como no item 1.

Processar em lotes (ex.: 20 pedidos por execução) para não estourar o limite de subrequisições/CPU do plano gratuito. Usar `env.FOTOS.delete([...keys])` (aceita várias chaves).

---

## 9. Mensagem do WhatsApp

Montada no servidor (`servicos/whatsapp.ts`) e devolvida ao front, que abre o link com `window.location.href`.

Link: `https://wa.me/<whatsapp_numero>?text=<mensagem codificada com encodeURIComponent>`

Modelo da mensagem:

```
*Novo pedido #A7K2-9QX*

*Cliente:* Maria Silva
*WhatsApp:* (91) 9xxxx-xxxx
*Endereço:* Rua tal, 123 – Bairro – Belém

*Itens:*
1) Polaroid — 10×15 — Fotográfico — 5 un. — R$ 25,00
2) Personalizado — com modelo de referência — Tamanho personalizado: 15 × 20,5 cm — Adesivo — 1 un. — a orçar
   Obs.: quero igual ao modelo enviado, com fundo rosa

*Subtotal:* R$ 25,00 (+ itens a orçar)
*Pagamento:* Pix/dinheiro
```

A mensagem não leva link: pedido e fotos ficam só no painel (`/admin/pedidos/<código>`).

---

## 10. Telas

### 10.1 Cliente (mobile-first)

- **Topo:** logo à esquerda; ícone do carrinho com contador à direita.
- **Catálogo `/`:** abas/chips de categoria no topo (rolagem horizontal) e grade de 2 colunas com `CardModelo` (foto, nome, "a partir de R$ X", selo "Esgotado" quando `disponivel = 0`). Card fixo "Quero um modelo personalizado" levando a `/personalizado`.
- **Modelo `/modelo/:id`:** foto grande, descrição, `SeletorOpcoes` (tamanho, papel, quantidade +/−), `UploadFoto` e preço calculado ao vivo. Botão **Adicionar ao carrinho**, desabilitado até a foto terminar de subir.
- **Personalizado `/personalizado`:** upload da foto da cliente; escolha obrigatória entre **Enviar modelo de referência** (exige upload da foto do modelo) e **Apenas minha foto** (sem foto de referência); tamanho predefinido **ou** tamanho personalizado em cm (largura ≤ 21 cm, altura ≤ 29,7 cm, aceita vírgula e 1 casa decimal, com erro por campo ao passar do limite); papel, quantidade e campo de observação. Preço: **"a orçar"**. A opção escolhida vai no nome do item (`Personalizado — com modelo de referência` / `Personalizado — apenas a foto da cliente`) e as medidas em `tamanho_nome` (`Tamanho personalizado: 15 × 20,5 cm`). Regras em `compartilhado/personalizado.ts`, validadas no front e no Zod da API.
- **Carrinho:**
  - Celular: `BarraCarrinho` fixa embaixo ("3 itens · R$ 45,00 · Ver carrinho") → abre `Carrinho` como gaveta lateral.
  - Desktop (≥ 1024 px): `Carrinho` fixo na coluna lateral direita.
  - Conteúdo: miniatura da foto (URL local do navegador), nome, tamanho/papel, quantidade +/−, valor do item, remover, **Subtotal** e botão **Finalizar**.
- **Finalizar `/finalizar`:** nome, WhatsApp (`CampoCelular`: máscara progressiva `(DD) 9XXXX-XXXX`, valida DDD existente, 11 dígitos e 9 inicial; aceita colar com `+55`; gravado só com os 11 dígitos), endereço, forma de pagamento (Pix/dinheiro / Cartão, botões grandes), observação. Botão **Salvar e enviar pelo WhatsApp**.
- **Enviado `/enviado`:** confirmação + botão "Abrir WhatsApp novamente" (caso não tenha aberto). Limpa o carrinho.
- **Rodapé (`Rodape`, via `LayoutLoja`):** fundo marrom cacau com faixa laranja de 4 px, logo recortada, telefone, Instagram (@majuprint), botão **Chamar no WhatsApp** e crédito do desenvolvedor. No celular reserva espaço para a `BarraCarrinho` não cobrir o conteúdo.

### 10.2 Aviso de qualidade (`AvisoQualidade`)

- Texto fixo (editável no admin): enviar foto em boa qualidade, de preferência HD, como arquivo original.
- No navegador, ler largura/altura da imagem (quando possível). Se a resolução for menor que ~150 DPI para o tamanho escolhido (`largura_cm`/`altura_cm`), mostrar alerta amarelo: *"Essa foto pode ficar sem nitidez no tamanho 20×30."* Não bloquear o envio.

### 10.3 Saída do Instagram (`SairInstagram`)

Ao carregar o app, detectar navegador interno (`navigator.userAgent` contém `Instagram`, `FBAN` ou `FBAV`):

- **Android:** redirecionar automaticamente para
  `intent://<host><caminho>#Intent;scheme=https;package=com.android.chrome;end`
  (com link de reserva caso o Chrome não exista).
- **iPhone:** não há forma garantida de forçar o Safari. Mostrar tela cheia com a logo, uma seta apontando para o menu **⋯** e o texto *"Toque em ⋯ e depois em Abrir no navegador"*. Incluir botão que tenta `x-safari-https://<host><caminho>` (funciona em algumas versões do iOS).
- A cliente **não** acessa o catálogo enquanto estiver no navegador do Instagram.

### 10.4 Admin

- **Pedidos `/admin`:** abas por status (Novos, Confirmados, Em produção, Entregues), cartões com código, nome, data e subtotal.
- **Pedido `/admin/pedidos/:codigo`:** dados da cliente (telefone com botão para abrir o WhatsApp dela), itens, fotos em grade com **Baixar original** em cada uma e **Baixar todas** (.zip gerado no navegador com fflate), seletor de status. Ao marcar Entregue, mostrar: *"As fotos e os dados serão apagados em 24 h."*
- **Modelos `/admin/modelos`:** lista ordenável; formulário com foto (comprimida para WebP ~1600 px no navegador antes de enviar), nome, descrição, categoria, disponível, ativo.
- **Detalhes `/admin/detalhes`:** cadastro de tamanhos (nome + cm) e tipos de papel. O preço fica no próprio modelo (Produtos > Novo/Editar modelo): tamanhos marcados com valor + papéis marcados; o valor do tamanho vale para todos os papéis do modelo (migração 0005).
- **Financeiro `/admin/financeiro`:** **Caixa** em destaque (dinheiro + banco: o que foi recebido menos despesas, pagamentos e o que foi para a caixinha), **Caixinha** (guardado, fora do caixa) e **Pagamentos** (total já pago à equipe e quanto no mês); sem um "total" somando tudo. Resumo do mês (recebido, despesas, pagamentos, resultado, guardado, caixa no fim do mês), gráfico dos últimos 12 meses e lista de lançamentos com opção de apagar. Botões: Entrada, Despesa, Guardar (mover entre contas) e Pagamento (equipe). O recebimento de cada pedido é registrado na tela do pedido (cartão **Recebimento**: valor, conta e data).
- **Identidade visual `/admin/identidade`:** troca da logo com prévia do topo antes de publicar, "Restaurar anterior" e "Usar padrão".
- **Campanha `/admin/campanha`:** personagem, título e texto da faixa do topo do catálogo, com prévia ao vivo antes de publicar (Natal, Carnaval, Dia das Mães...).
- **Config `/admin/config`:** número do WhatsApp (mesmo `CampoCelular` da loja; o `55` é adicionado automaticamente ao gravar), aviso de qualidade, nome da loja.

### 10.5 Identidade visual

- Cores, fonte e estilo extraídos da **logo** (`public/logo.svg`). Definir as cores como tokens no `tailwind.config.ts` (`primaria`, `secundaria`, `fundo`, `texto`).
- Visual limpo, cantos arredondados, botões grandes (mínimo 44 px de altura), poucos campos por tela.
- Fonte legível no celular (16 px mínimo nos campos, para o iPhone não dar zoom).

---

## 11. Segurança

- **Login do painel** validado no Worker (`middlewares/adminAuth.ts`), em toda rota `/api/admin/*`. A tela de login é só conveniência; a proteção é do servidor.
- Senhas com **PBKDF2-SHA256**, salt aleatório de 16 bytes e 100 mil iterações (`compartilhado/senha.ts`). Nunca em texto puro, em log ou em resposta da API.
- **Conta inicial** cadastrada por `scripts/provisionar-admin.mjs` (digitada no terminal; só o hash vai ao D1). Nenhuma credencial em código, migração, documentação ou `.dev.vars`.
- **Uso único da credencial inicial:** ela só permite trocar a senha. Depois da troca, gatilhos do D1 (migração `0003`) impedem recriar a conta, apagar o registro de provisionamento ou voltar a exigir a troca; a senha inicial também é recusada como senha nova.
- **Sessão:** token aleatório de 256 bits no cookie `__Host-maju_admin` (HttpOnly, Secure, SameSite=Strict); no D1 fica só o SHA-256 do token. Expira em 12 h; "Sair" e a troca de senha encerram no servidor.
- **CSRF:** além do SameSite=Strict, todo POST/PUT/PATCH/DELETE do painel exige `Origin` igual ao do site.
- **Força bruta:** 5 erros em 15 min bloqueiam o IP por 15 min; usuário inexistente leva o mesmo tempo e a mesma mensagem de senha errada.
- **Recalcular preços no servidor** ao criar o pedido; ignorar valores enviados pelo front.
- Limitar: 25 MB por foto, 20 fotos por pedido, 30 itens por pedido, textos com tamanho máximo.
- Token de sessão (pós-Turnstile) assinado com segredo `SESSAO_SEGREDO` (`wrangler secret put`).
- Segredos nunca no código nem no Git: `SESSAO_SEGREDO`, `TURNSTILE_SECRET`.

---

## 12. Instruções para o agente de IA

### 12.1 Regras obrigatórias

1. **Respeitar o plano gratuito** (seção 2). Antes de adicionar qualquer recurso do Cloudflare, confirmar que é gratuito.
2. **Nada pesado no Worker:** sem redimensionar imagens, sem gerar zip, sem loops grandes. Isso vai para o navegador.
3. **Não implementar pagamento** de nenhum tipo.
4. **Não implementar pré-visualização** da foto no modelo.
5. **TypeScript estrito**; sem `any` sem justificativa.
6. **Código, nomes de variáveis, comentários e textos da interface em português do Brasil.**
7. Dinheiro sempre em **centavos**; formatar só na exibição com `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`.
8. A função de cálculo de preço fica em `src/compartilhado/calculo.ts` e é **a mesma** no front e no servidor.
9. Toda entrada da API validada com **Zod** (`src/compartilhado/esquemas.ts`).
10. Mudanças no banco **somente** via nova migração em `migrations/` (nunca editar uma migração já aplicada).
11. **Mobile-first:** testar cada tela em 375 px de largura antes de considerar pronta.
12. Não adicionar bibliotecas sem necessidade. Preferir as listadas na seção 3.
13. Não apagar nem reescrever este arquivo; se uma decisão mudar, atualizar a seção correspondente e registrar na seção 15.

### 12.2 Ordem de desenvolvimento (fases)

**Fase 1 — Base e catálogo**
- [x] Criar projeto (Vite + React + TS + Tailwind + Hono + Wrangler) no formato "Worker com assets".
- [x] Configurar `wrangler.jsonc` com D1 (`DB`), R2 (`FOTOS`), assets e cron.
- [x] Migração `0001_inicial.sql` + dados de exemplo (seed) para desenvolvimento.
- [x] `GET /api/catalogo`.
- [x] Telas: Topo, Catálogo, Modelo (sem upload ainda), Carrinho (gaveta + barra + lateral desktop).
- [x] Store do carrinho com persistência.
- [x] Tela de saída do Instagram.
- ✅ *Pronto quando:* dá para navegar, escolher opções, ver preço e montar o carrinho no celular.

**Fase 2 — Fotos e pedido**
- [x] Turnstile + `POST /api/sessao`.
- [x] `UploadFoto` com barra de progresso, `POST/DELETE /api/uploads`.
- [x] Aviso de qualidade.
- [x] Tela Personalizado.
- [x] Tela Finalizar + `POST /api/pedidos` + abertura do WhatsApp + tela Enviado.
- ✅ *Pronto quando:* um pedido completo chega no WhatsApp com o link correto e as fotos estão no R2.

**Fase 3 — Painel admin**
- [x] Login próprio do painel com troca obrigatória da senha inicial (provisionar a conta em produção: `npm run admin:provisionar -- --remoto`).
- [x] Pedidos (lista, detalhe, download original, baixar todas, status).
- [x] Modelos, categorias, tamanhos, papéis, preços, config.
- ✅ *Pronto quando:* a equipe gerencia todo o catálogo e os pedidos sem mexer em código.

**Fase 4 — Limpeza e acabamento**
- [x] Cron de limpeza (seção 8) + teste local (`/cdn-cgi/handler/scheduled` no `npm run dev`).
- [x] Revisão visual com as cores da logo.
- [ ] Teste completo no Android e no iPhone, saindo do Instagram.
- [ ] Deploy de produção.

### 12.3 Comandos úteis

```bash
npm create cloudflare@latest catalogo     # criar projeto (escolher framework React + Workers)
npm i hono drizzle-orm zod zustand react-router-dom fflate
npm i -D drizzle-kit tailwindcss @cloudflare/workers-types

npx wrangler d1 create catalogo-db
npx wrangler r2 bucket create fotos

npx wrangler d1 migrations apply catalogo-db --local    # banco local
npx wrangler d1 migrations apply catalogo-db --remote   # banco de produção

npx wrangler secret put SESSAO_SEGREDO
npx wrangler secret put TURNSTILE_SECRET

npm run dev                       # desenvolvimento local
npx wrangler deploy               # publicar
```

### 12.4 Exemplo de `wrangler.jsonc`

```jsonc
{
  "name": "catalogo",
  "main": "src/worker/index.ts",
  "compatibility_date": "2026-11-01",
  "compatibility_flags": ["nodejs_compat"],
  "assets": {
    "directory": "./dist/client",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api/*", "/img/*"]
  },
  "d1_databases": [
    { "binding": "DB", "database_name": "catalogo-db", "database_id": "PREENCHER" }
  ],
  "r2_buckets": [
    { "binding": "FOTOS", "bucket_name": "fotos" }
  ],
  "triggers": { "crons": ["0 * * * *"] },
  "vars": {
    "TURNSTILE_SITE_KEY": "PREENCHER"
  }
}
```

---

## 13. Configuração no painel do Cloudflare (feita pela equipe)

1. Criar conta gratuita em dash.cloudflare.com.
2. Conectar o repositório do GitHub em **Workers & Pages → Create → Import a repository**.
3. Criar o widget do **Turnstile** e copiar a site key / secret.
4. Aplicar as migrações e cadastrar a conta inicial do painel: `npm run db:migrar:remoto` e `npm run admin:provisionar -- --remoto`. Entrar em `/admin/entrar` e trocar a senha.
5. (Opcional) Adicionar domínio próprio em **Custom domains** do Worker.

---

## 14. Pendências (definir antes da Fase 1)

- [ ] **Logo** em SVG ou PNG de alta resolução → `public/logo.svg`.
- [ ] **Regra de preço:** só tamanho × papel, ou preço diferente por modelo? Há desconto por quantidade? (A tabela `precos` já suporta preço por modelo; desconto por quantidade exigiria nova tabela.)
- [x] **Personalizado:** fica "a orçar" (inclusive com tamanho personalizado em cm).
- [ ] Lista inicial de **categorias, tamanhos e papéis**.
- [ ] **Número do WhatsApp** que recebe os pedidos.
- [ ] Domínio próprio ou endereço `.workers.dev`.

---

## 15. Registro de decisões

| Data | Decisão |
|---|---|
| 23/11/2026 | Hospedagem 100% no plano gratuito do Cloudflare (Workers + D1 + R2; o Access foi substituído em 29/11/2026). |
| 23/11/2026 | Sem pré-visualização da foto no modelo. |
| 23/11/2026 | Pagamento manual pelo WhatsApp; o site só registra Pix ou Cartão. |
| 23/11/2026 | Mensagem do WhatsApp leva o link do pedido no painel; fotos baixadas em qualidade original pelo painel. |
| 23/11/2026 | Fotos e dados apagados 24 h após marcar como Entregue. |
| 23/11/2026 | Abrir sempre no navegador externo, nunca no navegador do Instagram. |
| 23/11/2026 | Projeto criado na raiz do repositório (em vez de uma pasta `catalogo/`). |
| 23/11/2026 | React 18 + Tailwind 3 (para manter `tailwind.config.ts`) + `@cloudflare/vite-plugin` para rodar o Worker no `vite dev`. |
| 23/11/2026 | Item personalizado fica **"a orçar"** (não usa a tabela base como estimativa) até a definição da pendência da seção 14. |
| 23/11/2026 | O token de sessão renovado mantém o mesmo ID por até 24 h, para as fotos do carrinho continuarem válidas após 2 h. |
| 23/11/2026 | `ADMIN_DEV_LIVRE=1` libera o admin só em `localhost` (desenvolvimento); produção exige o JWT do Access. |
| 23/11/2026 | Criação do pedido em duas fases (pedido+itens, depois fotos via `INSERT ... SELECT`) para caber no limite de consultas por requisição do D1 gratuito. |
| 24/11/2026 | Celular padronizado em `(DD) 9XXXX-XXXX` (`compartilhado/telefone.ts`), com a mesma validação na loja, no painel e na API; pedidos gravam só os 11 dígitos e a config do WhatsApp grava `55` + 11 dígitos. Telefones antigos (10 dígitos) continuam exibidos. |
| 24/11/2026 | Personalizado ganha opção obrigatória de modelo (referência ou apenas a foto) e tamanho personalizado em cm, limitado à folha A4 (21 × 29,7 cm). Sem nova migração: medidas vão em `itens.tamanho_nome` e a opção em `itens.modelo_nome`. |
| 24/11/2026 | Rodapé da loja com telefone, Instagram, WhatsApp e créditos, fixos no componente `Rodape.tsx`. |
| 29/11/2026 | Logo, personagem e textos da campanha editáveis pelo painel (migração `0002`). Imagens no R2 com prefixo `marca/` e UUID no nome (cache imutável); a tabela `config` guarda a atual e a anterior. Sem upload = imagens padrão de `public/`. |
| 29/11/2026 | `GET /api/catalogo` passa a usar `Cache-Control: no-cache`, para mudanças do painel aparecerem no próximo acesso. |
| 29/11/2026 | O topo da loja ganha um ícone discreto que leva ao login do painel (`/admin/entrar`). |
| 29/11/2026 | **Login próprio substitui o Cloudflare Access** e o atalho `ADMIN_DEV_LIVRE` (que liberava o painel sem login no localhost). Conta inicial provisionada por script (só hash no D1), troca de senha obrigatória no primeiro acesso e irreversível (gatilhos do D1). Detalhes na seção 11. |
| 29/11/2026 | "Nova versão" de produto = duplicar no painel (cópia oculta com foto e preços), sem mexer em arquivos. |
| 30/12/2026 | **Financeiro no painel** (migração `0006`): um livro de lançamentos com 4 contas fixas (dinheiro, banco, caixinha, pagamentos). O recebimento é registrado à mão no pedido (o valor pode incluir itens a orçar); o lançamento guarda só o código do pedido, sem dados da cliente, e continua depois que o pedido é apagado. Saldo negativo é permitido, com aviso. Cabe no plano gratuito: uma consulta agregada + os lançamentos do mês por acesso. |
| 30/12/2026 | Financeiro ajustado: sai o card **Total**; o **Caixa** é o valor principal. Caixinha fica fora do caixa e pagamento de funcionário sai direto do caixa (ou da caixinha) e só aparece como total pago. A conta de reserva "pagamentos" deixou de existir (não havia lançamentos nela em produção). |
