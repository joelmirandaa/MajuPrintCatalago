// Hash de senha do painel (PBKDF2-SHA256 com salt aleatório) e regras de senha nova.
// Usa só a Web Crypto, então roda igual no Worker, no navegador, nos testes e no script de
// provisionamento (Node). Sem imports, para o script poder carregar este arquivo diretamente.

/** Máximo aceito pelo PBKDF2 do Cloudflare Workers. */
export const ITERACOES_PBKDF2 = 100_000;
export const SENHA_MINIMO = 10;
export const SENHA_MAXIMO = 128;

const PREFIXO = 'pbkdf2_sha256';
const BYTES_SALT = 16;
const BITS_HASH = 256;

function paraBase64Url(bytes: Uint8Array): string {
  let binario = '';
  for (const b of bytes) binario += String.fromCharCode(b);
  return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function deBase64Url(texto: string): Uint8Array<ArrayBuffer> {
  const normal = texto.replace(/-/g, '+').replace(/_/g, '/');
  const binario = atob(normal + '='.repeat((4 - (normal.length % 4)) % 4));
  return Uint8Array.from(binario, (c) => c.charCodeAt(0));
}

async function derivar(senha: string, salt: Uint8Array<ArrayBuffer>, iteracoes: number): Promise<Uint8Array> {
  const chave = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(senha.normalize('NFC')),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iteracoes },
    chave,
    BITS_HASH,
  );
  return new Uint8Array(bits);
}

/** Comparação em tempo constante (não revela em que byte a senha diverge). */
function iguais(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a[i]! ^ b[i]!;
  return diferenca === 0;
}

/** Gera o texto guardado no banco: pbkdf2_sha256$<iterações>$<salt>$<hash>. */
export async function gerarHashSenha(senha: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(BYTES_SALT));
  const hash = await derivar(senha, salt, ITERACOES_PBKDF2);
  return `${PREFIXO}$${ITERACOES_PBKDF2}$${paraBase64Url(salt)}$${paraBase64Url(hash)}`;
}

/** Confere a senha com o hash guardado. Hash malformado = senha incorreta. */
export async function verificarSenha(senha: string, guardado: string): Promise<boolean> {
  const partes = guardado.split('$');
  if (partes.length !== 4 || partes[0] !== PREFIXO) return false;
  const iteracoes = Number(partes[1]);
  if (!Number.isInteger(iteracoes) || iteracoes < 1 || iteracoes > ITERACOES_PBKDF2) return false;
  try {
    const salt = deBase64Url(partes[2]!);
    const esperado = deBase64Url(partes[3]!);
    return iguais(await derivar(senha, salt, iteracoes), esperado);
  } catch {
    return false;
  }
}

/** Regras para uma senha nova do painel. Retorna a mensagem de erro ou null se estiver ok. */
export function validarNovaSenha(senha: string, usuario: string): string | null {
  if (senha.length < SENHA_MINIMO) return `A senha precisa ter pelo menos ${SENHA_MINIMO} caracteres`;
  if (senha.length > SENHA_MAXIMO) return `A senha pode ter no máximo ${SENHA_MAXIMO} caracteres`;
  if (senha.trim() !== senha) return 'A senha não pode começar nem terminar com espaço';
  if (usuario && senha.toLowerCase().includes(usuario.trim().toLowerCase())) {
    return 'A senha não pode conter o nome de usuário';
  }
  if (new Set(senha).size < 4) return 'Use uma senha com mais variedade de caracteres';
  return null;
}
