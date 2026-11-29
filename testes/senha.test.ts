import { describe, expect, it } from 'vitest';
import { gerarHashSenha, ITERACOES_PBKDF2, SENHA_MINIMO, validarNovaSenha, verificarSenha } from '../src/compartilhado/senha';

const aleatoria = () => `${crypto.randomUUID()}-Ç`;

describe('hash de senha', () => {
  it('confere a senha certa e recusa a errada', async () => {
    const senha = aleatoria();
    const hash = await gerarHashSenha(senha);
    expect(await verificarSenha(senha, hash)).toBe(true);
    expect(await verificarSenha(`${senha}x`, hash)).toBe(false);
    expect(await verificarSenha('', hash)).toBe(false);
  });

  it('não guarda a senha e usa salt aleatório', async () => {
    const senha = aleatoria();
    const [a, b] = [await gerarHashSenha(senha), await gerarHashSenha(senha)];
    expect(a).not.toContain(senha);
    expect(a).not.toBe(b);
    expect(a.startsWith(`pbkdf2_sha256$${ITERACOES_PBKDF2}$`)).toBe(true);
  });

  it('hash malformado ou adulterado nunca confere', async () => {
    const senha = aleatoria();
    const hash = await gerarHashSenha(senha);
    const partes = hash.split('$');
    for (const ruim of ['', 'texto', `md5$1$${partes[2]}$${partes[3]}`, `pbkdf2_sha256$1000000$${partes[2]}$${partes[3]}`, `${hash}A`]) {
      expect(await verificarSenha(senha, ruim)).toBe(false);
    }
  });

  it('normaliza acentos (NFC/NFD dão o mesmo resultado)', async () => {
    const hash = await gerarHashSenha('senha-maçã-ação'.normalize('NFC'));
    expect(await verificarSenha('senha-maçã-ação'.normalize('NFD'), hash)).toBe(true);
  });
});

describe('regras de senha nova', () => {
  it('exige tamanho mínimo e variedade', () => {
    expect(validarNovaSenha('a'.repeat(SENHA_MINIMO - 1), 'equipe')).toMatch(/pelo menos/);
    expect(validarNovaSenha('aaaaaaaaaaaaaaa', 'equipe')).toMatch(/variedade/);
    expect(validarNovaSenha(' ' + aleatoria(), 'equipe')).toMatch(/espaço/);
    expect(validarNovaSenha(`xx-Equipe-${aleatoria()}`, 'equipe')).toMatch(/usuário/);
    expect(validarNovaSenha(aleatoria(), 'equipe')).toBeNull();
  });
});
