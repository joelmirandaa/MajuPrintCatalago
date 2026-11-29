// Imagens públicas do catálogo (prefixo catalogo/) e da marca (prefixo marca/), com cache longo.
// As chaves têm um UUID, então cada versão tem uma URL nova e o cache pode ser imutável.
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../env';

export const rotasImagens = new Hono<AppEnv>();

async function servir(c: Context<AppEnv>, chave: string) {
  const objeto = await c.env.FOTOS.get(chave);
  if (!objeto) return c.json({ erro: 'Imagem não encontrada' }, 404);
  const cabecalhos = new Headers();
  objeto.writeHttpMetadata(cabecalhos);
  cabecalhos.set('ETag', objeto.httpEtag);
  cabecalhos.set('Cache-Control', 'public, max-age=31536000, immutable');
  return new Response(objeto.body, { headers: cabecalhos });
}

rotasImagens.get('/catalogo/:arquivo{[A-Za-z0-9-]+\\.webp}', (c) => servir(c, `catalogo/${c.req.param('arquivo')}`));
rotasImagens.get('/marca/:arquivo{[A-Za-z0-9-]+\\.[a-z]+}', (c) => {
  const arquivo = c.req.param('arquivo');
  if (!/^(logo|mascote)-[A-Za-z0-9-]+\.(webp|png)$/.test(arquivo)) return c.json({ erro: 'Imagem não encontrada' }, 404);
  return servir(c, `marca/${arquivo}`);
});
