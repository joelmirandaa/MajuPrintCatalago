// Rotas do painel: todas exigem sessão de admin válida (middlewares/adminAuth.ts), conferida no D1.
import { Hono, type Context } from 'hono';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  esquemaCategoria,
  esquemaConfig,
  esquemaImagensModelo,
  esquemaModelo,
  esquemaOrdemModelos,
  esquemaPapel,
  esquemaPrecosModelo,
  esquemaStatus,
  esquemaTamanho,
} from '../../compartilhado/esquemas';
import { formatarMedidas } from '../../compartilhado/personalizado';
import { MAX_IMAGENS_MODELO } from '../../compartilhado/tipos';
import type {
  FotoPedido,
  ItemPedido,
  ListaPedidosResposta,
  PedidoCompleto,
  StatusPedido,
} from '../../compartilhado/tipos';
import type { AppEnv } from '../env';
import { criarDb, schema } from '../db/client';
import { exigirAdmin, exigirMesmaOrigem } from '../middlewares/adminAuth';
import { catalogoAdmin, colunasImagens, imagensDoModelo, paraModelo } from '../servicos/catalogo';
import { lerConfig } from '../servicos/config';
import {
  BYTES_MAXIMO_MARCA,
  lerItemMarca,
  lerMarcaAdmin,
  publicarImagemMarca,
  restaurarAnterior,
  usarPadrao,
} from '../servicos/marca';
import { lerImagemPainel } from '../utils/imagens';
import { sanitizarNomeArquivo } from '../utils/ids';
import { ErroHttp } from '../utils/respostas';
import { lerIdParam, lerJson } from '../utils/validacao';
import { rotasFinanceiro } from './financeiro';

const POR_PAGINA = 20;
const PRAZO_APAGAR_MS = 24 * 60 * 60 * 1000;
const STATUS: StatusPedido[] = ['novo', 'confirmado', 'producao', 'entregue', 'cancelado'];

export const rotasAdmin = new Hono<AppEnv>();
rotasAdmin.use('*', exigirMesmaOrigem);
rotasAdmin.use('*', exigirAdmin);

// Financeiro: as rotas herdam a exigência de login e de mesma origem acima.
rotasAdmin.route('/financeiro', rotasFinanceiro);

rotasAdmin.get('/eu', (c) => {
  const { usuario, precisaTrocarSenha } = c.get('admin');
  return c.json({ usuario, precisaTrocarSenha });
});

// ---------- Pedidos ----------

rotasAdmin.get('/pedidos', async (c) => {
  const db = criarDb(c.env.DB);
  const statusParam = c.req.query('status') as StatusPedido | undefined;
  const pagina = Math.max(1, Number(c.req.query('pagina')) || 1);
  if (statusParam && !STATUS.includes(statusParam)) throw new ErroHttp(400, 'Status inválido');
  const linhas = await db
    .select({
      codigo: schema.pedidos.codigo,
      nome: schema.pedidos.nome,
      status: schema.pedidos.status,
      subtotalCentavos: schema.pedidos.subtotalCentavos,
      temPersonalizado: schema.pedidos.temPersonalizado,
      criadoEm: schema.pedidos.criadoEm,
    })
    .from(schema.pedidos)
    .where(statusParam ? eq(schema.pedidos.status, statusParam) : undefined)
    .orderBy(desc(schema.pedidos.criadoEm))
    .limit(POR_PAGINA + 1)
    .offset((pagina - 1) * POR_PAGINA);
  const resposta: ListaPedidosResposta = {
    pedidos: linhas.slice(0, POR_PAGINA),
    pagina,
    temMais: linhas.length > POR_PAGINA,
  };
  return c.json(resposta);
});

rotasAdmin.get('/pedidos/contagem', async (c) => {
  const db = criarDb(c.env.DB);
  const linhas = await db
    .select({ status: schema.pedidos.status, n: count() })
    .from(schema.pedidos)
    .groupBy(schema.pedidos.status);
  return c.json(Object.fromEntries(linhas.map((l) => [l.status, l.n])));
});

async function carregarPedido(db: ReturnType<typeof criarDb>, codigo: string): Promise<PedidoCompleto> {
  const [pedido] = await db.select().from(schema.pedidos).where(eq(schema.pedidos.codigo, codigo));
  if (!pedido) throw new ErroHttp(404, 'Pedido não encontrado. Ele pode ter sido apagado.');
  const [itens, fotos, [recebimento]] = await db.batch([
    db.select().from(schema.itens).where(eq(schema.itens.pedidoId, pedido.id)).orderBy(asc(schema.itens.id)),
    db
      .select({
        id: schema.fotos.id,
        itemId: schema.fotos.itemId,
        funcao: schema.fotos.funcao,
        nomeOriginal: schema.fotos.nomeOriginal,
        tipoMime: schema.fotos.tipoMime,
        bytes: schema.fotos.bytes,
        largura: schema.fotos.largura,
        altura: schema.fotos.altura,
      })
      .from(schema.fotos)
      .innerJoin(schema.itens, eq(schema.fotos.itemId, schema.itens.id))
      .where(eq(schema.itens.pedidoId, pedido.id))
      .orderBy(asc(schema.fotos.id)),
    db.select().from(schema.lancamentos).where(eq(schema.lancamentos.pedidoCodigo, codigo)),
  ]);
  const fotosPorItem = new Map<number, FotoPedido[]>();
  for (const f of fotos) fotosPorItem.set(f.itemId, [...(fotosPorItem.get(f.itemId) ?? []), f]);
  const itensCompletos: ItemPedido[] = itens.map(({ pedidoId: _p, ...i }) => ({
    ...i,
    fotos: fotosPorItem.get(i.id) ?? [],
  }));
  const { id: _id, ...dados } = pedido;
  return { ...dados, itens: itensCompletos, recebimento: recebimento ?? null };
}

rotasAdmin.get('/pedidos/:codigo', async (c) => {
  return c.json(await carregarPedido(criarDb(c.env.DB), c.req.param('codigo')));
});

rotasAdmin.patch('/pedidos/:codigo', async (c) => {
  const db = criarDb(c.env.DB);
  const { status } = await lerJson(c, esquemaStatus);
  const agora = Date.now();
  const finaliza = status === 'entregue' || status === 'cancelado';
  const atualizados = await db
    .update(schema.pedidos)
    .set({
      status,
      atualizadoEm: agora,
      apagarEm: finaliza ? agora + PRAZO_APAGAR_MS : null,
      entregueEm: status === 'entregue' ? agora : null,
    })
    .where(eq(schema.pedidos.codigo, c.req.param('codigo')))
    .returning({ id: schema.pedidos.id });
  if (atualizados.length === 0) throw new ErroHttp(404, 'Pedido não encontrado');
  return c.json(await carregarPedido(db, c.req.param('codigo')));
});

rotasAdmin.get('/fotos/:id', async (c) => {
  const db = criarDb(c.env.DB);
  const [foto] = await db
    .select({
      chave: schema.fotos.r2Key,
      nome: schema.fotos.nomeOriginal,
      itemId: schema.fotos.itemId,
      codigo: schema.pedidos.codigo,
    })
    .from(schema.fotos)
    .innerJoin(schema.itens, eq(schema.fotos.itemId, schema.itens.id))
    .innerJoin(schema.pedidos, eq(schema.itens.pedidoId, schema.pedidos.id))
    .where(eq(schema.fotos.id, lerIdParam(c)));
  if (!foto) throw new ErroHttp(404, 'Foto não encontrada');
  const objeto = await c.env.FOTOS.get(foto.chave);
  if (!objeto) throw new ErroHttp(404, 'Arquivo não encontrado no armazenamento');
  const cabecalhos = new Headers();
  objeto.writeHttpMetadata(cabecalhos);
  cabecalhos.set('Content-Length', String(objeto.size));
  cabecalhos.set('Cache-Control', 'private, no-store');
  if (c.req.query('inline') !== '1') {
    const nome = sanitizarNomeArquivo(`${foto.codigo}_${foto.itemId}_${foto.nome ?? 'foto'}`);
    cabecalhos.set('Content-Disposition', `attachment; filename="${nome}"`);
  }
  return new Response(objeto.body, { headers: cabecalhos });
});

// ---------- Catálogo ----------

rotasAdmin.get('/catalogo', async (c) => c.json(await catalogoAdmin(criarDb(c.env.DB))));

rotasAdmin.post('/categorias', async (c) => {
  const dados = await lerJson(c, esquemaCategoria);
  const [nova] = await criarDb(c.env.DB).insert(schema.categorias).values(dados).returning();
  return c.json(nova, 201);
});

rotasAdmin.put('/categorias/:id', async (c) => {
  const dados = await lerJson(c, esquemaCategoria);
  const [atual] = await criarDb(c.env.DB)
    .update(schema.categorias)
    .set(dados)
    .where(eq(schema.categorias.id, lerIdParam(c)))
    .returning();
  if (!atual) throw new ErroHttp(404, 'Categoria não encontrada');
  return c.json(atual);
});

rotasAdmin.delete('/categorias/:id', async (c) => {
  const db = criarDb(c.env.DB);
  const id = lerIdParam(c);
  const [uso] = await db.select({ n: count() }).from(schema.modelos).where(eq(schema.modelos.categoriaId, id));
  if ((uso?.n ?? 0) > 0) {
    throw new ErroHttp(409, 'Existem modelos nesta categoria. Mova os modelos ou desative a categoria.');
  }
  await db.delete(schema.categorias).where(eq(schema.categorias.id, id));
  return c.json({ ok: true });
});

rotasAdmin.post('/modelos', async (c) => {
  const dados = await lerJson(c, esquemaModelo);
  const [novo] = await criarDb(c.env.DB)
    .insert(schema.modelos)
    .values({ ...dados, descricao: dados.descricao ?? null, criadoEm: Date.now() })
    .returning();
  if (!novo) throw new ErroHttp(500, 'Não foi possível criar o modelo');
  return c.json(paraModelo(novo), 201);
});

rotasAdmin.put('/modelos/ordem', async (c) => {
  const { ids } = await lerJson(c, esquemaOrdemModelos);
  if (ids.length === 0) return c.json({ ok: true });
  // UPDATE com CASE em blocos de 45 IDs (limite de 100 parâmetros por consulta no D1).
  const db = criarDb(c.env.DB);
  for (let i = 0; i < ids.length; i += 45) {
    const parte = ids.slice(i, i + 45);
    const casosParte = sql.join(
      parte.map((id, j) => sql`WHEN ${id} THEN ${i + j}`),
      sql` `,
    );
    await db
      .update(schema.modelos)
      .set({ ordem: sql`CASE ${schema.modelos.id} ${casosParte} END` })
      .where(inArray(schema.modelos.id, parte));
  }
  return c.json({ ok: true });
});

rotasAdmin.put('/modelos/:id', async (c) => {
  const dados = await lerJson(c, esquemaModelo);
  const [atual] = await criarDb(c.env.DB)
    .update(schema.modelos)
    .set({ ...dados, descricao: dados.descricao ?? null })
    .where(eq(schema.modelos.id, lerIdParam(c)))
    .returning();
  if (!atual) throw new ErroHttp(404, 'Modelo não encontrado');
  return c.json(paraModelo(atual));
});

async function lerImagensModelo(db: ReturnType<typeof criarDb>, id: number): Promise<string[]> {
  const [modelo] = await db
    .select({ imagemKey: schema.modelos.imagemKey, imagensExtras: schema.modelos.imagensExtras })
    .from(schema.modelos)
    .where(eq(schema.modelos.id, id));
  if (!modelo) throw new ErroHttp(404, 'Modelo não encontrado');
  return imagensDoModelo(modelo);
}

/** Acrescenta uma foto ao final do carrossel do modelo (no máximo MAX_IMAGENS_MODELO). */
rotasAdmin.post('/modelos/:id/imagens', async (c) => {
  const db = criarDb(c.env.DB);
  const id = lerIdParam(c);
  const { bytes } = await lerImagemPainel(c, ['image/webp'], 5 * 1024 * 1024);
  const atuais = await lerImagensModelo(db, id);
  if (atuais.length >= MAX_IMAGENS_MODELO) {
    throw new ErroHttp(409, `Cada modelo aceita no máximo ${MAX_IMAGENS_MODELO} fotos`);
  }
  const chave = `catalogo/${crypto.randomUUID()}.webp`;
  await c.env.FOTOS.put(chave, bytes, { httpMetadata: { contentType: 'image/webp' } });
  const [atual] = await db
    .update(schema.modelos)
    .set(colunasImagens([...atuais, chave]))
    .where(eq(schema.modelos.id, id))
    .returning();
  if (!atual) throw new ErroHttp(404, 'Modelo não encontrado');
  return c.json(paraModelo(atual));
});

/** Reordena as fotos do modelo; as que ficarem de fora são apagadas do R2. */
rotasAdmin.put('/modelos/:id/imagens', async (c) => {
  const db = criarDb(c.env.DB);
  const id = lerIdParam(c);
  const { chaves } = await lerJson(c, esquemaImagensModelo);
  const atuais = await lerImagensModelo(db, id);
  if (new Set(chaves).size !== chaves.length || chaves.some((k) => !atuais.includes(k))) {
    throw new ErroHttp(400, 'Fotos inválidas para este modelo');
  }
  const [atual] = await db
    .update(schema.modelos)
    .set(colunasImagens(chaves))
    .where(eq(schema.modelos.id, id))
    .returning();
  if (!atual) throw new ErroHttp(404, 'Modelo não encontrado');
  const removidas = atuais.filter((k) => !chaves.includes(k));
  if (removidas.length > 0) await c.env.FOTOS.delete(removidas);
  return c.json(paraModelo(atual));
});

/**
 * Cadastra uma nova versão a partir de um produto existente: copia dados, foto e preços específicos.
 * A cópia nasce oculta, para ser revisada antes de aparecer no catálogo.
 */
rotasAdmin.post('/modelos/:id/duplicar', async (c) => {
  const db = criarDb(c.env.DB);
  const id = lerIdParam(c);
  const [[original], precosModelo, [maiorOrdem]] = await db.batch([
    db.select().from(schema.modelos).where(eq(schema.modelos.id, id)),
    db.select().from(schema.precos).where(eq(schema.precos.modeloId, id)),
    db.select({ ordem: sql<number>`coalesce(max(${schema.modelos.ordem}), 0)` }).from(schema.modelos),
  ]);
  if (!original) throw new ErroHttp(404, 'Modelo não encontrado');

  const copias: string[] = [];
  for (const chaveOriginal of imagensDoModelo(original)) {
    const objeto = await c.env.FOTOS.get(chaveOriginal);
    if (!objeto) continue;
    const chave = `catalogo/${crypto.randomUUID()}.webp`;
    await c.env.FOTOS.put(chave, await objeto.arrayBuffer(), { httpMetadata: { contentType: 'image/webp' } });
    copias.push(chave);
  }
  const [novo] = await db
    .insert(schema.modelos)
    .values({
      categoriaId: original.categoriaId,
      nome: `${original.nome} (nova versão)`.slice(0, 120),
      descricao: original.descricao,
      ...colunasImagens(copias),
      disponivel: original.disponivel,
      ativo: false,
      ordem: (maiorOrdem?.ordem ?? 0) + 1,
      criadoEm: Date.now(),
    })
    .returning();
  if (!novo) throw new ErroHttp(500, 'Não foi possível duplicar o modelo');
  // 4 colunas × 24 linhas = 96 parâmetros (limite de 100 por consulta no D1).
  for (let i = 0; i < precosModelo.length; i += 24) {
    await db.insert(schema.precos).values(
      precosModelo.slice(i, i + 24).map((p) => ({
        modeloId: novo.id,
        tamanhoId: p.tamanhoId,
        papelId: p.papelId,
        valorCentavos: p.valorCentavos,
      })),
    );
  }
  return c.json(paraModelo(novo), 201);
});

rotasAdmin.delete('/modelos/:id', async (c) => {
  const db = criarDb(c.env.DB);
  const id = lerIdParam(c);
  const imagens = await lerImagensModelo(db, id);
  // Itens de pedidos guardam cópia do nome, então o modelo pode ser apagado com segurança.
  await db.batch([
    db.delete(schema.precos).where(eq(schema.precos.modeloId, id)),
    db.delete(schema.modelos).where(eq(schema.modelos.id, id)),
  ]);
  if (imagens.length > 0) await c.env.FOTOS.delete(imagens);
  return c.json({ ok: true });
});

/** Valida o tamanho, recusa medidas repetidas e devolve os dados com o nome gerado pelas medidas. */
async function lerTamanho(c: Context<AppEnv>, idAtual?: number) {
  const dados = await lerJson(c, esquemaTamanho);
  const repetido = await criarDb(c.env.DB)
    .select({ id: schema.tamanhos.id })
    .from(schema.tamanhos)
    .where(and(eq(schema.tamanhos.larguraCm, dados.larguraCm), eq(schema.tamanhos.alturaCm, dados.alturaCm)));
  if (repetido.some((t) => t.id !== idAtual)) throw new ErroHttp(409, 'Já existe um tamanho com essas medidas');
  return { ...dados, nome: formatarMedidas(dados.larguraCm, dados.alturaCm) };
}

rotasAdmin.post('/tamanhos', async (c) => {
  const dados = await lerTamanho(c);
  const [novo] = await criarDb(c.env.DB).insert(schema.tamanhos).values(dados).returning();
  return c.json(novo, 201);
});

rotasAdmin.put('/tamanhos/:id', async (c) => {
  const id = lerIdParam(c);
  const dados = await lerTamanho(c, id);
  const [atual] = await criarDb(c.env.DB)
    .update(schema.tamanhos)
    .set(dados)
    .where(eq(schema.tamanhos.id, id))
    .returning();
  if (!atual) throw new ErroHttp(404, 'Tamanho não encontrado');
  return c.json(atual);
});

rotasAdmin.delete('/tamanhos/:id', async (c) => {
  const db = criarDb(c.env.DB);
  const id = lerIdParam(c);
  await db.batch([
    db.delete(schema.precos).where(eq(schema.precos.tamanhoId, id)),
    db.delete(schema.tamanhos).where(eq(schema.tamanhos.id, id)),
  ]);
  return c.json({ ok: true });
});

rotasAdmin.post('/papeis', async (c) => {
  const dados = await lerJson(c, esquemaPapel);
  const [novo] = await criarDb(c.env.DB).insert(schema.papeis).values(dados).returning();
  return c.json(novo, 201);
});

rotasAdmin.put('/papeis/:id', async (c) => {
  const dados = await lerJson(c, esquemaPapel);
  const [atual] = await criarDb(c.env.DB)
    .update(schema.papeis)
    .set(dados)
    .where(eq(schema.papeis.id, lerIdParam(c)))
    .returning();
  if (!atual) throw new ErroHttp(404, 'Papel não encontrado');
  return c.json(atual);
});

rotasAdmin.delete('/papeis/:id', async (c) => {
  const db = criarDb(c.env.DB);
  const id = lerIdParam(c);
  await db.batch([
    db.delete(schema.precos).where(eq(schema.precos.papelId, id)),
    db.delete(schema.papeis).where(eq(schema.papeis.id, id)),
  ]);
  return c.json({ ok: true });
});

/** Substitui os preços do modelo: cada tamanho marcado × cada papel marcado, com o valor do tamanho. */
rotasAdmin.put('/modelos/:id/precos', async (c) => {
  const id = lerIdParam(c);
  const { tamanhos, papelIds } = await lerJson(c, esquemaPrecosModelo);
  const db = criarDb(c.env.DB);
  const [[modelo], tams, paps] = await db.batch([
    db.select({ id: schema.modelos.id }).from(schema.modelos).where(eq(schema.modelos.id, id)),
    db.select({ id: schema.tamanhos.id }).from(schema.tamanhos),
    db.select({ id: schema.papeis.id }).from(schema.papeis),
  ]);
  if (!modelo) throw new ErroHttp(404, 'Modelo não encontrado');
  const tamanhosExistentes = new Set(tams.map((t) => t.id));
  const papeisExistentes = new Set(paps.map((p) => p.id));
  if (tamanhos.some((t) => !tamanhosExistentes.has(t.tamanhoId)) || papelIds.some((p) => !papeisExistentes.has(p))) {
    throw new ErroHttp(409, 'Um tamanho ou papel não existe mais. Recarregue a página.');
  }
  const linhas = tamanhos.flatMap((t) =>
    papelIds.map((papelId) => ({ modeloId: id, tamanhoId: t.tamanhoId, papelId, valorCentavos: t.valorCentavos })),
  );
  // D1 aceita até 100 parâmetros por consulta: 4 colunas × 24 linhas = 96.
  const insercoes = [];
  for (let i = 0; i < linhas.length; i += 24) insercoes.push(db.insert(schema.precos).values(linhas.slice(i, i + 24)));
  await db.batch([db.delete(schema.precos).where(eq(schema.precos.modeloId, id)), ...insercoes]);
  return c.json({ ok: true });
});

rotasAdmin.get('/config', async (c) => c.json(await lerConfig(criarDb(c.env.DB))));

rotasAdmin.put('/config', async (c) => {
  const dados = await lerJson(c, esquemaConfig);
  const db = criarDb(c.env.DB);
  const linhas = Object.entries(dados).map(([chave, valor]) => ({ chave, valor }));
  await db
    .insert(schema.config)
    .values(linhas)
    .onConflictDoUpdate({ target: schema.config.chave, set: { valor: sql`excluded.valor` } });
  return c.json(await lerConfig(db));
});

// ---------- Identidade visual (logo e personagem) ----------

rotasAdmin.get('/marca', async (c) => c.json(await lerMarcaAdmin(criarDb(c.env.DB))));

rotasAdmin.put('/marca/:item', async (c) => {
  const item = lerItemMarca(c.req.param('item'));
  const { bytes, tipo } = await lerImagemPainel(c, ['image/webp', 'image/png'], BYTES_MAXIMO_MARCA);
  const db = criarDb(c.env.DB);
  await publicarImagemMarca(c.env, db, item, bytes, tipo);
  return c.json(await lerMarcaAdmin(db));
});

rotasAdmin.post('/marca/:item/restaurar', async (c) => {
  const item = lerItemMarca(c.req.param('item'));
  const db = criarDb(c.env.DB);
  await restaurarAnterior(db, item);
  return c.json(await lerMarcaAdmin(db));
});

rotasAdmin.delete('/marca/:item', async (c) => {
  const item = lerItemMarca(c.req.param('item'));
  const db = criarDb(c.env.DB);
  await usarPadrao(c.env, db, item);
  return c.json(await lerMarcaAdmin(db));
});
