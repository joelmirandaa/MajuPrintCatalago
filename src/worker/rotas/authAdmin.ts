// Entrar, sair e trocar a senha do painel (/api/admin/auth/*).
// Montadas antes do restante do painel; cada rota confere a própria sessão quando precisa.
import { Hono } from 'hono';
import { esquemaLogin, esquemaTrocaSenha } from '../../compartilhado/esquemas';
import type { AppEnv } from '../env';
import { criarDb } from '../db/client';
import {
  apagarCookieSessao,
  CODIGO_LOGIN,
  exigirMesmaOrigem,
  gravarCookieSessao,
  lerTokenSessao,
} from '../middlewares/adminAuth';
import {
  autenticar,
  chaveTentativa,
  conferirBloqueio,
  criarSessao,
  encerrarSessao,
  lerSessao,
  limparFalhas,
  MENSAGEM_LOGIN_INVALIDO,
  MENSAGEM_SENHA_ATUAL_INCORRETA,
  registrarFalha,
  trocarSenha,
} from '../servicos/authAdmin';
import { ErroHttp } from '../utils/respostas';
import { lerJson } from '../utils/validacao';

export const rotasAuthAdmin = new Hono<AppEnv>();

rotasAuthAdmin.use('*', exigirMesmaOrigem);
rotasAuthAdmin.use('*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'private, no-store');
});

rotasAuthAdmin.post('/entrar', async (c) => {
  const db = criarDb(c.env.DB);
  const chave = await chaveTentativa(c.req.header('CF-Connecting-IP') ?? 'desconhecido');
  await conferirBloqueio(db, chave);
  let entrada;
  try {
    entrada = await lerJson(c, esquemaLogin);
  } catch {
    // Mensagem única para qualquer entrada inválida (não revela qual campo falhou).
    throw new ErroHttp(400, MENSAGEM_LOGIN_INVALIDO);
  }
  const admin = await autenticar(db, entrada.usuario, entrada.senha);
  if (!admin) {
    await registrarFalha(db, chave);
    throw new ErroHttp(401, MENSAGEM_LOGIN_INVALIDO);
  }
  await limparFalhas(db, chave);
  await encerrarSessao(db, lerTokenSessao(c));
  gravarCookieSessao(c, await criarSessao(db, admin.id));
  return c.json({ usuario: admin.usuario, precisaTrocarSenha: admin.precisaTrocarSenha });
});

rotasAuthAdmin.post('/sair', async (c) => {
  await encerrarSessao(criarDb(c.env.DB), lerTokenSessao(c));
  apagarCookieSessao(c);
  return c.json({ ok: true });
});

rotasAuthAdmin.post('/trocar-senha', async (c) => {
  const db = criarDb(c.env.DB);
  const admin = await lerSessao(db, lerTokenSessao(c));
  if (!admin) {
    apagarCookieSessao(c);
    throw new ErroHttp(401, 'Faça login para continuar', { codigo: CODIGO_LOGIN });
  }
  // A senha atual também é tentativa de senha: entra no mesmo bloqueio do login.
  const chave = await chaveTentativa(c.req.header('CF-Connecting-IP') ?? 'desconhecido');
  await conferirBloqueio(db, chave);
  const { senhaAtual, novaSenha } = await lerJson(c, esquemaTrocaSenha);
  try {
    await trocarSenha(db, admin.id, senhaAtual, novaSenha);
  } catch (erro) {
    if (erro instanceof ErroHttp && erro.message === MENSAGEM_SENHA_ATUAL_INCORRETA) await registrarFalha(db, chave);
    throw erro;
  }
  await limparFalhas(db, chave);
  // Todas as sessões antigas foram encerradas; quem trocou a senha continua conectado com uma nova.
  gravarCookieSessao(c, await criarSessao(db, admin.id));
  return c.json({ usuario: admin.usuario, precisaTrocarSenha: false });
});
