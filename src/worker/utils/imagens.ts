// Validação de imagens enviadas pelo painel: tipo declarado, tamanho e assinatura real do arquivo.
import type { Context } from 'hono';
import { ErroHttp } from './respostas';

export type TipoImagemPainel = 'image/webp' | 'image/png';

/** Confere os primeiros bytes do arquivo (assinatura) com o tipo declarado; impede executáveis renomeados. */
export function assinaturaConfere(bytes: Uint8Array, tipo: TipoImagemPainel): boolean {
  if (tipo === 'image/png') {
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return bytes.length > png.length && png.every((b, i) => bytes[i] === b);
  }
  // WebP: "RIFF" + 4 bytes de tamanho + "WEBP"
  const ascii = (inicio: number, fim: number) => String.fromCharCode(...bytes.subarray(inicio, fim));
  return bytes.length > 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
}

/**
 * Lê o corpo de um upload de imagem do painel e valida tipo, tamanho e assinatura.
 * Retorna os bytes prontos para gravar no R2.
 */
export async function lerImagemPainel(
  c: Context,
  tiposAceitos: readonly TipoImagemPainel[],
  bytesMaximo: number,
): Promise<{ bytes: ArrayBuffer; tipo: TipoImagemPainel }> {
  const tipo = (c.req.header('Content-Type') ?? '').split(';')[0]!.trim().toLowerCase() as TipoImagemPainel;
  if (!tiposAceitos.includes(tipo)) {
    throw new ErroHttp(415, `Formato não aceito. Envie ${tiposAceitos.map((t) => t.replace('image/', '').toUpperCase()).join(' ou ')}.`);
  }
  const megas = Math.round(bytesMaximo / (1024 * 1024));
  const declarado = Number(c.req.header('Content-Length'));
  if (Number.isFinite(declarado) && declarado > bytesMaximo) {
    throw new ErroHttp(413, `Imagem muito grande (máximo ${megas} MB)`);
  }
  const bytes = await c.req.arrayBuffer();
  if (bytes.byteLength === 0) throw new ErroHttp(400, 'Imagem vazia');
  if (bytes.byteLength > bytesMaximo) throw new ErroHttp(413, `Imagem muito grande (máximo ${megas} MB)`);
  if (!assinaturaConfere(new Uint8Array(bytes, 0, Math.min(16, bytes.byteLength)), tipo)) {
    throw new ErroHttp(415, 'O arquivo não é uma imagem válida');
  }
  return { bytes, tipo };
}
