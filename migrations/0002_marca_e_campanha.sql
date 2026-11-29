-- Identidade visual editável pelo painel (logo, personagem e mensagem da campanha)
-- e número oficial do WhatsApp que recebe os pedidos.

-- Título exibido ao lado da personagem no topo do catálogo (antes fixo no código).
INSERT OR IGNORE INTO config (chave, valor) VALUES ('campanha_titulo', 'Personalizados feitos com carinho');

-- Imagens da marca guardadas no R2 (prefixo marca/). Vazio = usa a imagem padrão do site.
-- *_anterior guarda a versão substituída, para o botão "Restaurar anterior".
INSERT OR IGNORE INTO config (chave, valor) VALUES
  ('marca_logo', ''),
  ('marca_logo_anterior', ''),
  ('marca_mascote', ''),
  ('marca_mascote_anterior', '');

-- Número oficial da Maju Print, só se ainda não houver um configurado no painel.
UPDATE config SET valor = '559192576159' WHERE chave = 'whatsapp_numero' AND valor = '';
