// Bindings e variáveis do Worker (wrangler.jsonc + segredos).
import type { AdminLogado } from './servicos/authAdmin';

export interface Env {
  DB: D1Database;
  FOTOS: R2Bucket;
  ASSETS: Fetcher;
  /** Segredo HMAC do token de sessão (wrangler secret put SESSAO_SEGREDO). */
  SESSAO_SEGREDO: string;
  /** Segredo do Turnstile (wrangler secret put TURNSTILE_SECRET). */
  TURNSTILE_SECRET: string;
  TURNSTILE_SITE_KEY: string;
}

export interface Variaveis {
  sessaoId: string;
  /** Admin da sessão atual (definido por exigirAdmin). */
  admin: AdminLogado;
}

export type AppEnv = { Bindings: Env; Variables: Variaveis };
