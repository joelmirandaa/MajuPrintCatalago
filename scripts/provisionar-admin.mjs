#!/usr/bin/env node
// Cadastra a conta inicial do painel — uma única vez por banco.
//
//   npm run admin:provisionar -- --local     (banco do `npm run dev`)
//   npm run admin:provisionar -- --remoto    (banco de produção)
//
// Usuário e senha são digitados no terminal (a senha não aparece) ou lidos da entrada padrão,
// uma linha cada. A senha nunca é gravada em arquivo, log ou no repositório: o script calcula o
// hash (PBKDF2-SHA256 com salt) aqui mesmo e envia só o hash ao D1. No primeiro login o painel
// exige trocar essa senha; depois disso ela deixa de valer para sempre.
//
// O banco recusa um segundo provisionamento (gatilhos da migração 0003), então a conta inicial
// nunca pode ser recriada — nem por este script, nem por deploys ou migrações futuras.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { gerarHashSenha, SENHA_MAXIMO } from '../src/compartilhado/senha.ts';

const BANCO = 'catalogo-db';
const args = process.argv.slice(2);
const remoto = args.includes('--remoto');
const local = args.includes('--local');
const indicePersist = args.indexOf('--persist-to');
const persistTo = indicePersist >= 0 ? args[indicePersist + 1] : undefined;

function sair(mensagem) {
  console.error(`\n✗ ${mensagem}`);
  process.exit(1);
}

if (remoto === local) sair('Informe o banco: --local ou --remoto.');
if (remoto && persistTo) sair('--persist-to só vale com --local.');

const alvo = remoto ? ['--remote'] : ['--local', ...(persistTo ? ['--persist-to', persistTo] : [])];

function wrangler(extra, { silencioso = false } = {}) {
  const r = spawnSync('npx', ['wrangler', 'd1', 'execute', BANCO, ...alvo, ...extra], {
    encoding: 'utf8',
    stdio: silencioso ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'inherit', 'inherit'],
  });
  return r;
}

// ---------- Leitura de usuário e senha ----------

const interativo = process.stdin.isTTY;

/** Linhas da entrada padrão (modo não interativo, ex.: `printf 'u\ns\n' | npm run ...`). */
async function lerLinhasEntrada() {
  const linhas = [];
  const rl = createInterface({ input: process.stdin, terminal: false });
  for await (const linha of rl) linhas.push(linha);
  return linhas;
}

function perguntar(texto) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolver) =>
    rl.question(texto, (resposta) => {
      rl.close();
      resolver(resposta);
    }),
  );
}

/** Lê uma senha sem mostrar o que é digitado. */
function perguntarOculto(texto) {
  return new Promise((resolver) => {
    process.stdout.write(texto);
    const entrada = process.stdin;
    entrada.setRawMode(true);
    entrada.resume();
    entrada.setEncoding('utf8');
    let valor = '';
    const aoDigitar = (pedaco) => {
      for (const ch of pedaco) {
        if (ch === '\r' || ch === '\n') {
          entrada.setRawMode(false);
          entrada.pause();
          entrada.removeListener('data', aoDigitar);
          process.stdout.write('\n');
          resolver(valor);
          return;
        }
        if (ch === '\u0003') {
          entrada.setRawMode(false);
          process.stdout.write('\n');
          process.exit(130);
        }
        if (ch === '\u007f' || ch === '\b') valor = valor.slice(0, -1);
        else valor += ch;
      }
    };
    entrada.on('data', aoDigitar);
  });
}

// ---------- Execução ----------

const conferencia = wrangler(['--json', '--command', 'SELECT COUNT(*) AS n FROM admin_provisionamento'], {
  silencioso: true,
});
if (conferencia.status !== 0) {
  sair(
    'Não foi possível consultar o banco. Aplique as migrações antes ' +
      `(npm run db:migrar:${remoto ? 'remoto' : 'local'}) e confira o login do wrangler.`,
  );
}
let jaProvisionado = true;
try {
  jaProvisionado = JSON.parse(conferencia.stdout)[0].results[0].n > 0;
} catch {
  sair('Resposta inesperada do wrangler ao consultar o banco.');
}
if (jaProvisionado) {
  sair('Este banco já foi provisionado. A credencial inicial não pode ser recriada; use a senha cadastrada no painel.');
}

let usuario;
let senha;
if (interativo) {
  console.log(`Conta inicial do painel — banco ${remoto ? 'REMOTO (produção)' : 'local'}.`);
  console.log('A senha é provisória: o painel vai exigir uma senha nova no primeiro acesso.\n');
  usuario = (await perguntar('Usuário: ')).trim();
  senha = await perguntarOculto('Senha inicial: ');
  const repetida = await perguntarOculto('Repita a senha: ');
  if (senha !== repetida) sair('As senhas não conferem.');
} else {
  const linhas = await lerLinhasEntrada();
  usuario = (linhas[0] ?? '').trim();
  senha = linhas[1] ?? '';
}

if (!/^[A-Za-z0-9._-]{3,40}$/.test(usuario)) {
  sair('Usuário inválido: use de 3 a 40 letras, números, ponto, hífen ou sublinhado.');
}
if (!senha) sair('Informe a senha inicial.');
if (senha.length > SENHA_MAXIMO) sair(`A senha pode ter no máximo ${SENHA_MAXIMO} caracteres.`);

if (remoto && interativo) {
  const ok = (await perguntar('Gravar no banco de PRODUÇÃO? (s/N) ')).trim().toLowerCase();
  if (ok !== 's') sair('Cancelado.');
}

const hash = await gerarHashSenha(senha);
senha = '';
const agora = Date.now();
// Só o hash vai para o SQL. Usuário já validado (sem aspas). A ordem importa: o gatilho
// admin_usuarios_sem_recriar só deixa inserir enquanto não existir o registro de provisionamento.
const sql = [
  'INSERT INTO admin_usuarios (usuario, senha_hash, senha_inicial_hash, precisa_trocar_senha, criado_em)',
  `  VALUES ('${usuario}', '${hash}', '${hash}', 1, ${agora});`,
  `INSERT INTO admin_provisionamento (id, provisionado_em) VALUES (1, ${agora});`,
].join('\n');

const pasta = mkdtempSync(join(tmpdir(), 'maju-admin-'));
const arquivo = join(pasta, 'provisionar.sql');
try {
  writeFileSync(arquivo, sql, { mode: 0o600 });
  const r = wrangler(['--yes', '--file', arquivo], { silencioso: true });
  if (r.status !== 0) {
    sair('O banco recusou o provisionamento (ele pode já ter sido feito).');
  }
} finally {
  rmSync(pasta, { recursive: true, force: true });
}

console.log(`\n✓ Conta "${usuario}" criada. Entre em /admin/entrar e cadastre a senha definitiva.`);
