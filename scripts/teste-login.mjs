// Teste de segurança do login do painel contra um servidor local com banco RECÉM-PROVISIONADO.
// Consome a credencial inicial (troca a senha), então use um banco descartável:
//
//   ESTADO_LOCAL=/tmp/estado-teste npx wrangler d1 migrations apply catalogo-db --local --persist-to /tmp/estado-teste
//   printf 'usuario\nsenha-inicial\n' | npm run admin:provisionar -- --local --persist-to /tmp/estado-teste
//   ESTADO_LOCAL=/tmp/estado-teste npm run dev -- --port 5181
//   ADMIN_USUARIO=... ADMIN_SENHA_INICIAL=... ADMIN_NOVA_SENHA=... node scripts/teste-login.mjs http://localhost:5181
//
// As credenciais vêm só de variáveis de ambiente; nada fica escrito aqui.
const BASE = process.argv[2] ?? 'http://localhost:5181';
const ORIGEM = new URL(BASE).origin;
const { ADMIN_USUARIO: USUARIO, ADMIN_SENHA_INICIAL: INICIAL, ADMIN_NOVA_SENHA: NOVA } = process.env;
if (!USUARIO || !INICIAL || !NOVA) {
  console.error('Defina ADMIN_USUARIO, ADMIN_SENHA_INICIAL e ADMIN_NOVA_SENHA.');
  process.exit(1);
}

let falhas = 0;
function verificar(condicao, descricao, extra) {
  if (condicao) console.log(`  ✓ ${descricao}`);
  else {
    falhas++;
    console.log(`  ✗ ${descricao}`, extra ?? '');
  }
}

/** Requisição como o navegador do painel: origem do site e, se houver, o cookie de sessão. */
async function req(caminho, { metodo = 'GET', corpo, cookie, origem = ORIGEM } = {}) {
  const headers = {};
  if (origem) headers.Origin = origem;
  if (cookie) headers.Cookie = cookie;
  if (corpo !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(BASE + caminho, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const texto = await r.text();
  let json = null;
  try {
    json = JSON.parse(texto);
  } catch {}
  const setCookie = r.headers.getSetCookie().find((c) => c.startsWith('__Host-maju_admin=')) ?? '';
  const novoCookie = setCookie && !/Max-Age=0/i.test(setCookie) ? setCookie.split(';')[0] : '';
  return { status: r.status, json, texto, setCookie, cookie: novoCookie, cache: r.headers.get('cache-control') };
}

const entrar = (usuario, senha) => req('/api/admin/auth/entrar', { metodo: 'POST', corpo: { usuario, senha } });
const vazou = (r) => [INICIAL, NOVA].some((s) => r.texto.includes(s));

console.log('Sem autenticação');
verificar((await req('/admin/entrar')).status === 200, 'tela /admin/entrar é servida');
for (const rota of ['/api/admin/eu', '/api/admin/pedidos?status=novo', '/api/admin/config', '/api/admin/marca', '/api/admin/catalogo']) {
  const r = await req(rota);
  verificar(r.status === 401 && r.json?.detalhes?.codigo === 'login_necessario', `GET ${rota} sem login → 401`);
}
const apagar = await req('/api/admin/modelos/1', { metodo: 'DELETE' });
verificar(apagar.status === 401, 'DELETE de produto sem login → 401');
const forjado = await req('/api/admin/eu', { cookie: '__Host-maju_admin=token-inventado' });
verificar(forjado.status === 401, 'cookie inventado → 401');

console.log('Credenciais erradas');
const senhaErrada = await entrar(USUARIO, INICIAL + 'x');
verificar(senhaErrada.status === 401 && !senhaErrada.cookie, 'senha errada → 401, sem sessão');
const usuarioErrado = await entrar(USUARIO + 'x', INICIAL);
verificar(usuarioErrado.status === 401 && usuarioErrado.json?.erro === senhaErrada.json?.erro, 'usuário inexistente → mesma mensagem genérica');
verificar(!vazou(senhaErrada) && !vazou(usuarioErrado), 'respostas não repetem a senha');
const vazio = await entrar('', '');
verificar(vazio.status === 400 && !vazio.cookie, 'login vazio é recusado');

console.log('Primeiro acesso');
const primeiro = await entrar(USUARIO, INICIAL);
verificar(primeiro.status === 200 && primeiro.json?.precisaTrocarSenha === true && primeiro.cookie, 'credencial inicial entra e exige troca');
verificar(/HttpOnly/i.test(primeiro.setCookie) && /Secure/i.test(primeiro.setCookie) && /SameSite=Strict/i.test(primeiro.setCookie), 'cookie HttpOnly, Secure, SameSite=Strict');
verificar(primeiro.cache?.includes('no-store'), 'resposta do login não é guardada em cache');
const cInicial = primeiro.cookie;
const eu = await req('/api/admin/eu', { cookie: cInicial });
verificar(eu.status === 200 && eu.json?.precisaTrocarSenha === true, '/eu informa troca obrigatória');
for (const [metodo, rota, corpo] of [
  ['GET', '/api/admin/pedidos?status=novo'],
  ['GET', '/api/admin/config'],
  ['PUT', '/api/admin/config', {}],
  ['DELETE', '/api/admin/modelos/1'],
]) {
  const r = await req(rota, { metodo, corpo, cookie: cInicial });
  verificar(r.status === 403 && r.json?.detalhes?.codigo === 'troca_senha_obrigatoria', `${metodo} ${rota} antes da troca → 403`);
}

console.log('Proteção de origem (CSRF)');
const semOrigem = await req('/api/admin/auth/trocar-senha', { metodo: 'POST', corpo: { senhaAtual: INICIAL, novaSenha: NOVA }, cookie: cInicial, origem: null });
verificar(semOrigem.status === 403, 'POST sem Origin → 403');
const outroSite = await req('/api/admin/auth/trocar-senha', { metodo: 'POST', corpo: { senhaAtual: INICIAL, novaSenha: NOVA }, cookie: cInicial, origem: 'https://site-malicioso.example' });
verificar(outroSite.status === 403, 'POST de outro site → 403');

console.log('Troca de senha');
const trocar = (cookie, senhaAtual, novaSenha) => req('/api/admin/auth/trocar-senha', { metodo: 'POST', corpo: { senhaAtual, novaSenha }, cookie });
const atualErrada = await trocar(cInicial, INICIAL + 'x', NOVA);
verificar(atualErrada.status === 400, 'senha atual errada → recusada');
verificar((await trocar(cInicial, INICIAL, 'curta')).status === 400, 'senha nova fraca → recusada');
verificar((await trocar(cInicial, INICIAL, INICIAL)).status === 400, 'repetir a senha inicial → recusada');
verificar((await trocar(undefined, INICIAL, NOVA)).status === 401, 'trocar sem sessão → 401');
const trocou = await trocar(cInicial, INICIAL, NOVA);
verificar(trocou.status === 200 && trocou.json?.precisaTrocarSenha === false && trocou.cookie, 'troca com sucesso gera sessão nova');
verificar(!vazou(trocou), 'resposta da troca não repete senhas');
const cNova = trocou.cookie;
verificar((await req('/api/admin/eu', { cookie: cInicial })).status === 401, 'sessão da senha inicial foi encerrada');
const liberado = await req('/api/admin/pedidos?status=novo', { cookie: cNova });
verificar(liberado.status === 200, 'painel liberado após a troca');

console.log('Credencial inicial invalidada');
const inicialDeNovo = await entrar(USUARIO, INICIAL);
verificar(inicialDeNovo.status === 401 && !inicialDeNovo.cookie, 'credencial inicial não entra mais');
const novaEntra = await entrar(USUARIO, NOVA);
verificar(novaEntra.status === 200 && novaEntra.json?.precisaTrocarSenha === false, 'senha nova entra direto no painel');
const voltarInicial = await trocar(novaEntra.cookie, NOVA, INICIAL);
verificar(voltarInicial.status === 400, 'não é possível voltar para a senha inicial');

console.log('Sair');
const sair = await req('/api/admin/auth/sair', { metodo: 'POST', cookie: novaEntra.cookie });
verificar(sair.status === 200 && /Max-Age=0/i.test(sair.setCookie), 'sair apaga o cookie');
verificar((await req('/api/admin/eu', { cookie: novaEntra.cookie })).status === 401, 'sessão encerrada não vale mais (mesmo reaproveitando o cookie)');
verificar((await req('/api/admin/eu', { cookie: cNova })).status === 200, 'outras sessões continuam até expirar ou trocar a senha');

console.log('Força bruta');
let ultima;
for (let i = 0; i < 6; i++) ultima = await entrar(USUARIO, `errada-${i}`);
verificar(ultima.status === 429, 'após 5 erros o login fica bloqueado (429)');
const certaBloqueada = await entrar(USUARIO, NOVA);
verificar(certaBloqueada.status === 429 && !certaBloqueada.cookie, 'durante o bloqueio nem a senha certa entra');

console.log(falhas === 0 ? '\nTudo certo!' : `\n${falhas} verificação(ões) falharam.`);
process.exit(falhas === 0 ? 0 : 1);
