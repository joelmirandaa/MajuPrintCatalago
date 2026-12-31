import { describe, expect, it } from 'vitest';
import { esquemaLancamento } from '../src/compartilhado/esquemas';
import {
  dadosDoMes,
  dataValida,
  hojeNaLoja,
  nomeMes,
  resumirFinanceiro,
  somarMeses,
  ultimosMeses,
  type GrupoFinanceiro,
} from '../src/compartilhado/financeiro';

const grupos: GrupoFinanceiro[] = [
  // Novembro: recebe 100 (60 banco + 40 dinheiro), gasta 10, guarda 20 na caixinha.
  { mes: '2026-11', tipo: 'entrada', origem: null, destino: 'banco', totalCentavos: 6000 },
  { mes: '2026-11', tipo: 'entrada', origem: null, destino: 'dinheiro', totalCentavos: 4000 },
  { mes: '2026-11', tipo: 'despesa', origem: 'banco', destino: null, totalCentavos: 1000 },
  { mes: '2026-11', tipo: 'transferencia', origem: 'banco', destino: 'caixinha', totalCentavos: 2000 },
  // Dezembro: separa 30 para pagamentos e paga 25; tira 5 da caixinha de volta ao caixa.
  { mes: '2026-12', tipo: 'transferencia', origem: 'dinheiro', destino: 'pagamentos', totalCentavos: 3000 },
  { mes: '2026-12', tipo: 'pagamento', origem: 'pagamentos', destino: null, totalCentavos: 2500 },
  { mes: '2026-12', tipo: 'transferencia', origem: 'caixinha', destino: 'dinheiro', totalCentavos: 500 },
];

describe('resumirFinanceiro', () => {
  const r = resumirFinanceiro(grupos);

  it('calcula o saldo de cada conta', () => {
    expect(r.saldos).toEqual({ banco: 3000, dinheiro: 1500, caixinha: 1500, pagamentos: 500 });
    expect(r.caixa).toBe(4500);
  });

  it('transferência não muda o total; despesa e pagamento descontam', () => {
    expect(r.total).toBe(10000 - 1000 - 2500);
  });

  it('resume cada mês e acumula o saldo', () => {
    expect(r.meses).toEqual([
      { mes: '2026-11', entradas: 10000, despesas: 1000, pagamentos: 0, resultado: 9000, guardado: 2000, saldoFinal: 9000 },
      { mes: '2026-12', entradas: 0, despesas: 0, pagamentos: 2500, resultado: -2500, guardado: -500, saldoFinal: 6500 },
    ]);
  });

  it('mês sem lançamento vem zerado com o saldo que vinha de antes', () => {
    expect(dadosDoMes(r, '2027-02')).toMatchObject({ entradas: 0, resultado: 0, saldoFinal: 6500 });
    expect(dadosDoMes(r, '2026-01').saldoFinal).toBe(0);
  });

  it('sem lançamentos tudo fica zerado', () => {
    expect(resumirFinanceiro([])).toEqual({
      saldos: { dinheiro: 0, banco: 0, caixinha: 0, pagamentos: 0 },
      caixa: 0,
      total: 0,
      meses: [],
    });
  });
});

describe('datas e meses', () => {
  it('soma meses atravessando o ano', () => {
    expect(somarMeses('2026-12', 1)).toBe('2027-01');
    expect(somarMeses('2026-01', -1)).toBe('2025-12');
    expect(ultimosMeses('2026-02', 3)).toEqual(['2025-12', '2026-01', '2026-02']);
  });
  it('confere datas de verdade', () => {
    expect(dataValida('2026-02-28')).toBe(true);
    expect(dataValida('2026-02-30')).toBe(false);
    expect(dataValida('26-02-01')).toBe(false);
  });
  it('usa o dia de Brasília', () => {
    // 02:00 UTC do dia 1º ainda é dia 31 em Brasília (UTC−3).
    expect(hojeNaLoja(new Date('2027-01-01T02:00:00Z'))).toBe('2026-12-31');
  });
  it('escreve o nome do mês', () => {
    expect(nomeMes('2026-03')).toBe('março de 2026');
    expect(nomeMes('2026-03', { curto: true })).toBe('mar/26');
    expect(nomeMes('2026-03', { maiuscula: true })).toBe('Março de 2026');
  });
});

describe('esquemaLancamento', () => {
  const base = { valorCentavos: 1000, data: '2026-12-10' };
  it('aceita cada tipo', () => {
    expect(esquemaLancamento.safeParse({ ...base, tipo: 'entrada', destino: 'banco', descricao: 'Venda' }).success).toBe(true);
    expect(esquemaLancamento.safeParse({ ...base, tipo: 'despesa', origem: 'dinheiro', descricao: 'Papel' }).success).toBe(true);
    expect(esquemaLancamento.safeParse({ ...base, tipo: 'pagamento', origem: 'pagamentos', descricao: 'Ana' }).success).toBe(true);
    expect(esquemaLancamento.safeParse({ ...base, tipo: 'transferencia', origem: 'banco', destino: 'caixinha' }).success).toBe(true);
  });
  it('recusa transferência para a mesma conta', () => {
    const r = esquemaLancamento.safeParse({ ...base, tipo: 'transferencia', origem: 'banco', destino: 'banco' });
    expect(r.success).toBe(false);
  });
  it('recusa entrada direto na caixinha, valor zero e despesa sem nome', () => {
    expect(esquemaLancamento.safeParse({ ...base, tipo: 'entrada', destino: 'caixinha', descricao: 'x' }).success).toBe(false);
    expect(esquemaLancamento.safeParse({ ...base, valorCentavos: 0, tipo: 'despesa', origem: 'banco', descricao: 'x' }).success).toBe(false);
    expect(esquemaLancamento.safeParse({ ...base, tipo: 'despesa', origem: 'banco', descricao: '  ' }).success).toBe(false);
  });
});
