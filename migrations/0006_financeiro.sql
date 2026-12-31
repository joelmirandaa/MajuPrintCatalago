-- Financeiro do painel: cada movimento de dinheiro é um lançamento.
--   entrada       → entra em uma conta (destino), ex.: pagamento de um pedido
--   despesa       → sai de uma conta (origem), ex.: compra de papel
--   pagamento     → sai de uma conta (origem), pagamento de funcionário
--   transferencia → muda de conta (origem → destino), ex.: caixa → caixinha; não altera o total
-- Contas fixas: dinheiro e banco (juntas = caixa), caixinha e pagamentos.
-- pedido_codigo é só uma cópia do código: o pedido é apagado 24 h depois de entregue, o lançamento fica.
CREATE TABLE lancamentos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo            TEXT    NOT NULL CHECK (tipo IN ('entrada', 'despesa', 'pagamento', 'transferencia')),
  valor_centavos  INTEGER NOT NULL CHECK (valor_centavos > 0),
  origem          TEXT    CHECK (origem IN ('dinheiro', 'banco', 'caixinha', 'pagamentos')),
  destino         TEXT    CHECK (destino IN ('dinheiro', 'banco', 'caixinha', 'pagamentos')),
  descricao       TEXT    NOT NULL,
  pedido_codigo   TEXT,
  data            TEXT    NOT NULL, -- 'AAAA-MM-DD', dia em que o dinheiro mexeu
  criado_em       INTEGER NOT NULL
);

CREATE INDEX idx_lancamentos_data ON lancamentos (data);
-- Um recebimento por pedido.
CREATE UNIQUE INDEX idx_lancamentos_pedido ON lancamentos (pedido_codigo) WHERE pedido_codigo IS NOT NULL;
