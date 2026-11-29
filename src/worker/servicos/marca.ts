// Imagens da marca (logo e personagem) editáveis pelo painel.
// Ficam no R2 com o prefixo marca/ e as chaves ficam na tabela config:
//   marca_<item>          → imagem publicada ('' = imagem padrão do site)
//   marca_<item>_anterior → versão substituída mais recente, para "Restaurar anterior"
import { inArray, sql } from 'drizzle-orm';
import type { ImagemMarca, ItemMarca, MarcaAdmin } from '../../compartilhado/tipos';
import type { Env } from '../env';
import { schema, type Db } from '../db/client';
import { ErroHttp } from '../utils/respostas';
import type { TipoImagemPainel } from '../utils/imagens';

export const ITENS_MARCA: readonly ItemMarca[] = ['logo', 'mascote'];
export const BYTES_MAXIMO_MARCA = 2 * 1024 * 1024;

const EXTENSAO: Record<TipoImagemPainel, string> = { 'image/webp': 'webp', 'image/png': 'png' };

const chaveAtual = (item: ItemMarca) => `marca_${item}`;
const chaveAnterior = (item: ItemMarca) => `marca_${item}_anterior`;

/** Caminho público de uma imagem da marca (servida por rotas/imagens.ts). */
export function urlMarca(chaveR2: string | undefined): string | null {
  return chaveR2 ? `/img/${chaveR2}` : null;
}

export function lerItemMarca(valor: string): ItemMarca {
  if (!(ITENS_MARCA as readonly string[]).includes(valor)) throw new ErroHttp(404, 'Imagem da marca não encontrada');
  return valor as ItemMarca;
}

/** Valores de config com as chaves R2 da marca. */
export function chavesMarca(config: { chave: string; valor: string }[]): Record<string, string> {
  return Object.fromEntries(config.filter((l) => l.chave.startsWith('marca_')).map((l) => [l.chave, l.valor]));
}

async function lerChaves(db: Db, item: ItemMarca) {
  const linhas = await db
    .select()
    .from(schema.config)
    .where(inArray(schema.config.chave, [chaveAtual(item), chaveAnterior(item)]));
  const valores = chavesMarca(linhas);
  return { atual: valores[chaveAtual(item)] ?? '', anterior: valores[chaveAnterior(item)] ?? '' };
}

async function gravarChaves(db: Db, item: ItemMarca, atual: string, anterior: string) {
  await db
    .insert(schema.config)
    .values([
      { chave: chaveAtual(item), valor: atual },
      { chave: chaveAnterior(item), valor: anterior },
    ])
    .onConflictDoUpdate({ target: schema.config.chave, set: { valor: sql`excluded.valor` } });
}

export async function lerMarcaAdmin(db: Db): Promise<MarcaAdmin> {
  const resultado = {} as MarcaAdmin;
  const linhas = await db.select().from(schema.config);
  const valores = chavesMarca(linhas);
  for (const item of ITENS_MARCA) {
    const imagem: ImagemMarca = {
      atual: urlMarca(valores[chaveAtual(item)]),
      anterior: urlMarca(valores[chaveAnterior(item)]),
    };
    resultado[item] = imagem;
  }
  return resultado;
}

/**
 * Publica uma nova imagem: a atual passa a ser a "anterior" e a anterior antiga é apagada do R2.
 * Assim sempre existe exatamente uma versão para restaurar.
 */
export async function publicarImagemMarca(
  env: Env,
  db: Db,
  item: ItemMarca,
  bytes: ArrayBuffer,
  tipo: TipoImagemPainel,
): Promise<void> {
  const { atual, anterior } = await lerChaves(db, item);
  const nova = `marca/${item}-${crypto.randomUUID()}.${EXTENSAO[tipo]}`;
  await env.FOTOS.put(nova, bytes, { httpMetadata: { contentType: tipo } });
  await gravarChaves(db, item, nova, atual);
  if (anterior && anterior !== atual) await env.FOTOS.delete(anterior);
}

/** Troca a imagem atual pela anterior (e vice-versa), permitindo desfazer a restauração. */
export async function restaurarAnterior(db: Db, item: ItemMarca): Promise<void> {
  const { atual, anterior } = await lerChaves(db, item);
  if (!anterior) throw new ErroHttp(409, 'Não há uma imagem anterior para restaurar');
  await gravarChaves(db, item, anterior, atual);
}

/** Volta para a imagem padrão do site; a atual vira a "anterior" para poder ser restaurada. */
export async function usarPadrao(env: Env, db: Db, item: ItemMarca): Promise<void> {
  const { atual, anterior } = await lerChaves(db, item);
  if (!atual) return;
  await gravarChaves(db, item, '', atual);
  if (anterior && anterior !== atual) await env.FOTOS.delete(anterior);
}
