-- O preço agora é cadastrado no próprio modelo (Produtos > Novo/Editar modelo), por tamanho,
-- e vale para todos os papéis (acabamentos) marcados no modelo. A tabela de preços base
-- (modelo_id NULL) deixa de existir: cada modelo passa a ter os seus próprios preços.

-- Copia o preço base para cada modelo nas combinações que ele ainda não tinha (mantém o preço atual).
INSERT OR IGNORE INTO precos (modelo_id, tamanho_id, papel_id, valor_centavos)
SELECT m.id, b.tamanho_id, b.papel_id, b.valor_centavos
FROM modelos m
JOIN precos b ON b.modelo_id IS NULL;

DELETE FROM precos WHERE modelo_id IS NULL;
