-- Até 3 fotos por modelo: imagem_key continua sendo a capa; as demais (no máximo 2) ficam aqui,
-- em ordem, como array JSON de chaves do R2. NULL = só a capa.
ALTER TABLE modelos ADD COLUMN imagens_extras TEXT;
