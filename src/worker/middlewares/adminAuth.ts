// Proteção do painel: sessão por cookie (validada no D1 a cada requisição) e checagem de origem
// em toda requisição que altera dados.
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../env';
import { criarDb } from '../db/client';
import { DURACAO_SESSAO_MS, lerSessao } from '../servicos/authAdmin';
import { ErroHttp } from '../utils/respostas';

/** Nome do cookie; o prefixo __Host- obriga Secure, Path=/ e nenhum Domain (não vaza para subdomínios). */
const COOKIE = 'maju_admin';

/** Rotas que o usuário com a senha inicial ainda pode usar (o resto exige a troca antes). */
const LIVRES_DURANTE_TROCA = new Set(['/api/admin/eu']);

export const CODIGO_LOGIN = 'login_necessario';
export const CODIGO_TROCA = 'troca_senha_obrigatoria';

export function lerTokenSessao(c: Context): string | undefined {
  return getCookie(c, COOKIE, 'host');
}

export function gravarCookieSessao(c: Context, token: string) {
  setCookie(c, COOKIE, token, {
    prefix: 'host',
    httpOnly: true,
    secure: true,
    sameSite: 'Strict',
    path: '/',
    maxAge: Math.floor(DURACAO_SESSAO_MS / 1000),
  });
}

export function apagarCookieSessao(c: Context) {
  deleteCookie(c, COOKIE, { prefix: 'host', secure: true, path: '/' });
}

/**
 * Bloqueia requisições que alteram dados vindas de outro site (CSRF), além do SameSite=Strict do cookie.
 * O navegador sempre envia Origin em POST/PUT/PATCH/DELETE.
 */
export const exigirMesmaOrigem = createMiddleware<AppEnv>(async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    const origem = c.req.header('Origin');
    if (origem !== new URL(c.req.url).origin) throw new ErroHttp(403, 'Requisição de origem não permitida');
  }
  await next();
});

/** Exige sessão válida. Com a senha inicial, só libera /eu e as rotas de autenticação (troca de senha). */
export const exigirAdmin = createMiddleware<AppEnv>(async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  if (c.req.path.startsWith('/api/admin/auth/')) return next();
  const admin = await lerSessao(criarDb(c.env.DB), lerTokenSessao(c));
  if (!admin) {
    apagarCookieSessao(c);
    throw new ErroHttp(401, 'Faça login para continuar', { codigo: CODIGO_LOGIN });
  }
  if (admin.precisaTrocarSenha && !LIVRES_DURANTE_TROCA.has(c.req.path)) {
    throw new ErroHttp(403, 'Troque a senha inicial para usar o painel', { codigo: CODIGO_TROCA });
  }
  c.set('admin', admin);
  await next();
});
