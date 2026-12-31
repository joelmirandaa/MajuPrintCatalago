// Tabelas Drizzle — espelham as migrações em migrations/.
import { sqliteTable, integer, text, real, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

const bool = (nome: string) => integer(nome, { mode: 'boolean' });

export const categorias = sqliteTable('categorias', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  nome: text('nome').notNull(),
  ordem: integer('ordem').notNull().default(0),
  ativo: bool('ativo').notNull().default(true),
});

export const modelos = sqliteTable('modelos', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  categoriaId: integer('categoria_id').references(() => categorias.id),
  nome: text('nome').notNull(),
  descricao: text('descricao'),
  imagemKey: text('imagem_key'),
  /** Fotos além da capa, em ordem (migração 0004). */
  imagensExtras: text('imagens_extras', { mode: 'json' }).$type<string[]>(),
  disponivel: bool('disponivel').notNull().default(true),
  ativo: bool('ativo').notNull().default(true),
  ordem: integer('ordem').notNull().default(0),
  criadoEm: integer('criado_em').notNull(),
});

export const tamanhos = sqliteTable('tamanhos', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  nome: text('nome').notNull(),
  larguraCm: real('largura_cm'),
  alturaCm: real('altura_cm'),
  ordem: integer('ordem').notNull().default(0),
  ativo: bool('ativo').notNull().default(true),
});

export const papeis = sqliteTable('papeis', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  nome: text('nome').notNull(),
  ordem: integer('ordem').notNull().default(0),
  ativo: bool('ativo').notNull().default(true),
});

export const precos = sqliteTable(
  'precos',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    modeloId: integer('modelo_id').references(() => modelos.id),
    tamanhoId: integer('tamanho_id').notNull().references(() => tamanhos.id),
    papelId: integer('papel_id').notNull().references(() => papeis.id),
    valorCentavos: integer('valor_centavos').notNull(),
  },
  (t) => [uniqueIndex('precos_unico').on(t.modeloId, t.tamanhoId, t.papelId)],
);

export const pedidos = sqliteTable(
  'pedidos',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    codigo: text('codigo').notNull().unique(),
    nome: text('nome').notNull(),
    telefone: text('telefone').notNull(),
    endereco: text('endereco').notNull(),
    pagamento: text('pagamento', { enum: ['pix', 'cartao'] }).notNull(),
    observacao: text('observacao'),
    subtotalCentavos: integer('subtotal_centavos').notNull(),
    temPersonalizado: bool('tem_personalizado').notNull().default(false),
    status: text('status', { enum: ['novo', 'confirmado', 'producao', 'entregue', 'cancelado'] })
      .notNull()
      .default('novo'),
    criadoEm: integer('criado_em').notNull(),
    atualizadoEm: integer('atualizado_em').notNull(),
    entregueEm: integer('entregue_em'),
    apagarEm: integer('apagar_em'),
  },
  (t) => [index('idx_pedidos_status').on(t.status, t.criadoEm), index('idx_pedidos_apagar').on(t.apagarEm)],
);

export const itens = sqliteTable(
  'itens',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    pedidoId: integer('pedido_id')
      .notNull()
      .references(() => pedidos.id, { onDelete: 'cascade' }),
    tipo: text('tipo', { enum: ['catalogo', 'personalizado'] }).notNull(),
    modeloId: integer('modelo_id'),
    modeloNome: text('modelo_nome').notNull(),
    tamanhoNome: text('tamanho_nome').notNull(),
    papelNome: text('papel_nome').notNull(),
    quantidade: integer('quantidade').notNull(),
    precoUnitCentavos: integer('preco_unit_centavos'),
    subtotalCentavos: integer('subtotal_centavos'),
    descricao: text('descricao'),
  },
  (t) => [index('idx_itens_pedido').on(t.pedidoId)],
);

export const fotos = sqliteTable(
  'fotos',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    itemId: integer('item_id')
      .notNull()
      .references(() => itens.id, { onDelete: 'cascade' }),
    r2Key: text('r2_key').notNull().unique(),
    funcao: text('funcao', { enum: ['cliente', 'referencia'] }).notNull(),
    nomeOriginal: text('nome_original'),
    tipoMime: text('tipo_mime'),
    bytes: integer('bytes'),
    largura: integer('largura'),
    altura: integer('altura'),
  },
  (t) => [index('idx_fotos_item').on(t.itemId)],
);

export const uploads = sqliteTable(
  'uploads',
  {
    id: text('id').primaryKey(),
    r2Key: text('r2_key').notNull().unique(),
    sessao: text('sessao').notNull(),
    nomeOriginal: text('nome_original'),
    tipoMime: text('tipo_mime'),
    bytes: integer('bytes'),
    largura: integer('largura'),
    altura: integer('altura'),
    criadoEm: integer('criado_em').notNull(),
  },
  (t) => [index('idx_uploads_criado').on(t.criadoEm)],
);

export const config = sqliteTable('config', {
  chave: text('chave').primaryKey(),
  valor: text('valor').notNull(),
});

// ---------- Financeiro (migrations/0006_financeiro.sql) ----------

// O banco ainda aceita 'pagamentos' (conta de reserva da primeira versão), mas ela não é mais usada.
const CONTAS_DB = ['dinheiro', 'banco', 'caixinha'] as const;

export const lancamentos = sqliteTable(
  'lancamentos',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    tipo: text('tipo', { enum: ['entrada', 'despesa', 'pagamento', 'transferencia'] }).notNull(),
    valorCentavos: integer('valor_centavos').notNull(),
    origem: text('origem', { enum: CONTAS_DB }),
    destino: text('destino', { enum: CONTAS_DB }),
    descricao: text('descricao').notNull(),
    /** Cópia do código do pedido (o pedido some depois de entregue; o lançamento fica). */
    pedidoCodigo: text('pedido_codigo'),
    /** 'AAAA-MM-DD'. */
    data: text('data').notNull(),
    criadoEm: integer('criado_em').notNull(),
  },
  (t) => [index('idx_lancamentos_data').on(t.data)],
);

// ---------- Login do painel (migrations/0003_login_admin.sql) ----------

export const adminUsuarios = sqliteTable('admin_usuarios', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  usuario: text('usuario').notNull().unique(),
  senhaHash: text('senha_hash').notNull(),
  senhaInicialHash: text('senha_inicial_hash').notNull(),
  precisaTrocarSenha: bool('precisa_trocar_senha').notNull().default(true),
  criadoEm: integer('criado_em').notNull(),
  senhaAlteradaEm: integer('senha_alterada_em'),
});

export const adminSessoes = sqliteTable(
  'admin_sessoes',
  {
    tokenHash: text('token_hash').primaryKey(),
    usuarioId: integer('usuario_id')
      .notNull()
      .references(() => adminUsuarios.id, { onDelete: 'cascade' }),
    criadoEm: integer('criado_em').notNull(),
    expiraEm: integer('expira_em').notNull(),
  },
  (t) => [index('admin_sessoes_usuario').on(t.usuarioId), index('admin_sessoes_expira').on(t.expiraEm)],
);

export const adminTentativas = sqliteTable('admin_tentativas', {
  chave: text('chave').primaryKey(),
  falhas: integer('falhas').notNull(),
  janelaInicio: integer('janela_inicio').notNull(),
  bloqueadoAte: integer('bloqueado_ate'),
});
