// Autenticação do painel: conferência de usuário e senha, sessões guardadas no D1, bloqueio de
// força bruta e troca de senha. Nenhuma senha ou token aparece em logs ou respostas.
import { and, eq, gt, lte } from 'drizzle-orm';
import { gerarHashSenha, validarNovaSenha, verificarSenha } from '../../compartilhado/senha';
import { schema, type Db } from '../db/client';
import { paraBase64Url } from '../utils/ids';
import { ErroHttp } from '../utils/respostas';

const MINUTO = 60 * 1000;
export const DURACAO_SESSAO_MS = 12 * 60 * MINUTO;
const LIMITE_FALHAS = 5;
const JANELA_FALHAS_MS = 15 * MINUTO;
const BLOQUEIO_MS = 15 * MINUTO;

export const MENSAGEM_LOGIN_INVALIDO = 'Usuário ou senha incorretos';
export const MENSAGEM_SENHA_ATUAL_INCORRETA = 'Senha atual incorreta';

export interface AdminLogado {
  id: number;
  usuario: string;
  precisaTrocarSenha: boolean;
}

async function sha256(texto: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return paraBase64Url(new Uint8Array(bytes));
}

// ---------- Sessões ----------

/** Cria a sessão e devolve o token (256 bits). No banco fica só o hash dele. */
export async function criarSessao(db: Db, usuarioId: number, agora = Date.now()): Promise<string> {
  const token = paraBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  await db.insert(schema.adminSessoes).values({
    tokenHash: await sha256(token),
    usuarioId,
    criadoEm: agora,
    expiraEm: agora + DURACAO_SESSAO_MS,
  });
  return token;
}

export async function lerSessao(db: Db, token: string | undefined, agora = Date.now()): Promise<AdminLogado | null> {
  if (!token || token.length > 100) return null;
  const [linha] = await db
    .select({
      id: schema.adminUsuarios.id,
      usuario: schema.adminUsuarios.usuario,
      precisaTrocarSenha: schema.adminUsuarios.precisaTrocarSenha,
    })
    .from(schema.adminSessoes)
    .innerJoin(schema.adminUsuarios, eq(schema.adminSessoes.usuarioId, schema.adminUsuarios.id))
    .where(and(eq(schema.adminSessoes.tokenHash, await sha256(token)), gt(schema.adminSessoes.expiraEm, agora)));
  return linha ?? null;
}

export async function encerrarSessao(db: Db, token: string | undefined): Promise<void> {
  if (!token || token.length > 100) return;
  await db.delete(schema.adminSessoes).where(eq(schema.adminSessoes.tokenHash, await sha256(token)));
}

export async function apagarSessoesVencidas(db: Db, agora = Date.now()): Promise<void> {
  await db.delete(schema.adminSessoes).where(lte(schema.adminSessoes.expiraEm, agora));
  await db.delete(schema.adminTentativas).where(lte(schema.adminTentativas.janelaInicio, agora - JANELA_FALHAS_MS - BLOQUEIO_MS));
}

// ---------- Bloqueio de força bruta (por IP) ----------

export async function chaveTentativa(ip: string): Promise<string> {
  return `ip:${await sha256(ip)}`;
}

/** Lança 429 se a origem estiver bloqueada por excesso de erros. */
export async function conferirBloqueio(db: Db, chave: string, agora = Date.now()): Promise<void> {
  const [t] = await db.select().from(schema.adminTentativas).where(eq(schema.adminTentativas.chave, chave));
  if (t?.bloqueadoAte && t.bloqueadoAte > agora) {
    const minutos = Math.ceil((t.bloqueadoAte - agora) / MINUTO);
    throw new ErroHttp(429, `Muitas tentativas sem sucesso. Tente de novo em ${minutos} min.`);
  }
}

export async function registrarFalha(db: Db, chave: string, agora = Date.now()): Promise<void> {
  const [t] = await db.select().from(schema.adminTentativas).where(eq(schema.adminTentativas.chave, chave));
  const novaJanela = !t || agora - t.janelaInicio > JANELA_FALHAS_MS;
  const falhas = novaJanela ? 1 : t.falhas + 1;
  const valores = {
    falhas,
    janelaInicio: novaJanela ? agora : t.janelaInicio,
    bloqueadoAte: falhas >= LIMITE_FALHAS ? agora + BLOQUEIO_MS : null,
  };
  await db
    .insert(schema.adminTentativas)
    .values({ chave, ...valores })
    .onConflictDoUpdate({ target: schema.adminTentativas.chave, set: valores });
}

export async function limparFalhas(db: Db, chave: string): Promise<void> {
  await db.delete(schema.adminTentativas).where(eq(schema.adminTentativas.chave, chave));
}

// ---------- Usuário e senha ----------

// Hash de uma senha aleatória, usado quando o usuário não existe: o tempo de resposta fica igual
// ao de uma senha errada e não revela quais usuários existem.
let hashFalso: Promise<string> | null = null;

export async function autenticar(db: Db, usuario: string, senha: string): Promise<AdminLogado | null> {
  const [conta] = await db
    .select()
    .from(schema.adminUsuarios)
    .where(eq(schema.adminUsuarios.usuario, usuario.trim()));
  if (!conta) {
    hashFalso ??= gerarHashSenha(crypto.randomUUID());
    await verificarSenha(senha, await hashFalso);
    return null;
  }
  if (!(await verificarSenha(senha, conta.senhaHash))) return null;
  return { id: conta.id, usuario: conta.usuario, precisaTrocarSenha: conta.precisaTrocarSenha };
}

/**
 * Troca a senha. Confere a senha atual, aplica as regras de senha nova e recusa reaproveitar a senha
 * atual ou a inicial. Depois disso a credencial inicial deixa de valer para sempre e todas as sessões
 * do usuário são encerradas (quem chamou recebe uma sessão nova).
 */
export async function trocarSenha(db: Db, usuarioId: number, senhaAtual: string, novaSenha: string): Promise<void> {
  const [conta] = await db.select().from(schema.adminUsuarios).where(eq(schema.adminUsuarios.id, usuarioId));
  if (!conta) throw new ErroHttp(401, 'Faça login para continuar');
  if (!(await verificarSenha(senhaAtual, conta.senhaHash))) throw new ErroHttp(400, MENSAGEM_SENHA_ATUAL_INCORRETA);
  const problema = validarNovaSenha(novaSenha, conta.usuario);
  if (problema) throw new ErroHttp(400, problema);
  if (await verificarSenha(novaSenha, conta.senhaHash)) {
    throw new ErroHttp(400, 'A nova senha precisa ser diferente da atual');
  }
  if (await verificarSenha(novaSenha, conta.senhaInicialHash)) {
    throw new ErroHttp(400, 'A senha inicial não pode ser usada de novo');
  }
  const agora = Date.now();
  await db.batch([
    db
      .update(schema.adminUsuarios)
      .set({ senhaHash: await gerarHashSenha(novaSenha), precisaTrocarSenha: false, senhaAlteradaEm: agora })
      .where(eq(schema.adminUsuarios.id, usuarioId)),
    db.delete(schema.adminSessoes).where(eq(schema.adminSessoes.usuarioId, usuarioId)),
  ]);
}
