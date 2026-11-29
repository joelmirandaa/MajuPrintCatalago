-- Login próprio do painel (usuário + senha), substituindo o Cloudflare Access.
-- Nenhuma credencial é criada aqui: a conta inicial é cadastrada uma única vez pelo
-- script scripts/provisionar-admin.mjs, que grava apenas o hash da senha.

CREATE TABLE admin_usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario TEXT NOT NULL UNIQUE COLLATE NOCASE,
  -- pbkdf2_sha256$<iterações>$<salt base64url>$<hash base64url>
  senha_hash TEXT NOT NULL,
  -- Hash da senha provisionada, mantido só para recusar que ela volte a ser usada como senha nova.
  senha_inicial_hash TEXT NOT NULL,
  -- 1 =credencial inicial: só permite trocar a senha. Depois da troca vira 0 para sempre.
  precisa_trocar_senha INTEGER NOT NULL DEFAULT 1,
  criado_em INTEGER NOT NULL,
  senha_alterada_em INTEGER
);

-- Sessões do painel. Guardamos só o SHA-256 do token; o token em si fica apenas no cookie HttpOnly.
CREATE TABLE admin_sessoes (
  token_hash TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES admin_usuarios(id) ON DELETE CASCADE,
  criado_em INTEGER NOT NULL,
  expira_em INTEGER NOT NULL
);
CREATE INDEX admin_sessoes_usuario ON admin_sessoes(usuario_id);
CREATE INDEX admin_sessoes_expira ON admin_sessoes(expira_em);

-- Tentativas de login com erro, por IP (guardado como hash), para bloquear força bruta.
CREATE TABLE admin_tentativas (
  chave TEXT PRIMARY KEY,
  falhas INTEGER NOT NULL,
  janela_inicio INTEGER NOT NULL,
  bloqueado_ate INTEGER
);

-- Registro permanente de que a conta inicial já foi provisionada (no máximo uma linha, nunca apagada).
CREATE TABLE admin_provisionamento (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  provisionado_em INTEGER NOT NULL
);

CREATE TRIGGER admin_provisionamento_permanente
BEFORE DELETE ON admin_provisionamento
BEGIN
  SELECT RAISE(ABORT, 'O registro de provisionamento do painel é permanente');
END;

-- Depois do provisionamento, nenhuma conta pode ser criada (nem recriada) por nenhum caminho.
CREATE TRIGGER admin_usuarios_sem_recriar
BEFORE INSERT ON admin_usuarios
WHEN EXISTS (SELECT 1 FROM admin_provisionamento)
BEGIN
  SELECT RAISE(ABORT, 'O painel já foi provisionado');
END;

-- A troca da senha inicial não pode ser desfeita: 0 nunca volta a ser 1.
CREATE TRIGGER admin_troca_senha_irreversivel
BEFORE UPDATE OF precisa_trocar_senha ON admin_usuarios
WHEN OLD.precisa_trocar_senha = 0 AND NEW.precisa_trocar_senha <> 0
BEGIN
  SELECT RAISE(ABORT, 'A troca da senha inicial é permanente');
END;
