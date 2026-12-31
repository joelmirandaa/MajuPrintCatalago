// Financeiro do painel (/api/admin/financeiro/*). Montado dentro de rotasAdmin, que já exige login.
// Pensado para o plano gratuito do D1: uma leitura agregada (GROUP BY) + os lançamentos de um mês.
import { Hono } from 'hono';
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { esquemaLancamento } from '../../compartilhado/esquemas';
import { hojeNaLoja, mesValido, type FinanceiroResposta, type GrupoFinanceiro } from '../../compartilhado/financeiro';
import type { AppEnv } from '../env';
import { criarDb, schema } from '../db/client';
import { ErroHttp } from '../utils/respostas';
import { lerIdParam, lerJson } from '../utils/validacao';

/** Limite de segurança da lista de um mês (uma loja pequena fica bem abaixo disso). */
const MAX_LANCAMENTOS_MES = 1000;

export const rotasFinanceiro = new Hono<AppEnv>();

rotasFinanceiro.get('/', async (c) => {
  const db = criarDb(c.env.DB);
  const pedido = c.req.query('mes') ?? '';
  const mes = mesValido(pedido) ? pedido : hojeNaLoja().slice(0, 7);
  const l = schema.lancamentos;
  const mesDoLancamento = sql<string>`substr(${l.data}, 1, 7)`;

  const [grupos, lancamentos] = await db.batch([
    db
      .select({
        mes: mesDoLancamento,
        tipo: l.tipo,
        origem: l.origem,
        destino: l.destino,
        totalCentavos: sql<number>`sum(${l.valorCentavos})`,
      })
      .from(l)
      .groupBy(mesDoLancamento, l.tipo, l.origem, l.destino),
    db
      .select()
      .from(l)
      .where(and(gte(l.data, `${mes}-01`), lte(l.data, `${mes}-31`)))
      .orderBy(desc(l.data), desc(l.id))
      .limit(MAX_LANCAMENTOS_MES),
  ]);

  const resposta: FinanceiroResposta = {
    mes,
    grupos: grupos.map((g) => ({ ...g, totalCentavos: Number(g.totalCentavos) }) as GrupoFinanceiro),
    lancamentos,
  };
  return c.json(resposta);
});

rotasFinanceiro.post('/lancamentos', async (c) => {
  const db = criarDb(c.env.DB);
  const dados = await lerJson(c, esquemaLancamento);

  const pedidoCodigo = dados.tipo === 'entrada' ? dados.pedidoCodigo : null;
  if (pedidoCodigo) {
    const [[pedido], [jaRecebido]] = await db.batch([
      db.select({ id: schema.pedidos.id }).from(schema.pedidos).where(eq(schema.pedidos.codigo, pedidoCodigo)),
      db
        .select({ id: schema.lancamentos.id })
        .from(schema.lancamentos)
        .where(eq(schema.lancamentos.pedidoCodigo, pedidoCodigo)),
    ]);
    if (!pedido) throw new ErroHttp(404, 'Pedido não encontrado');
    if (jaRecebido) throw new ErroHttp(409, 'Esse pedido já tem o recebimento registrado');
  }

  const [novo] = await db
    .insert(schema.lancamentos)
    .values({
      tipo: dados.tipo,
      valorCentavos: dados.valorCentavos,
      origem: dados.tipo === 'entrada' ? null : dados.origem,
      destino: dados.tipo === 'entrada' || dados.tipo === 'transferencia' ? dados.destino : null,
      descricao: dados.descricao || 'Transferência',
      pedidoCodigo,
      data: dados.data,
      criadoEm: Date.now(),
    })
    .returning();
  return c.json(novo, 201);
});

rotasFinanceiro.delete('/lancamentos/:id', async (c) => {
  const apagados = await criarDb(c.env.DB)
    .delete(schema.lancamentos)
    .where(eq(schema.lancamentos.id, lerIdParam(c)))
    .returning({ id: schema.lancamentos.id });
  if (apagados.length === 0) throw new ErroHttp(404, 'Lançamento não encontrado');
  return c.json({ ok: true });
});
