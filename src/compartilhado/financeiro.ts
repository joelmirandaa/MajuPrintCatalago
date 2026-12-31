// Financeiro do painel: contas, tipos de lançamento e o cálculo de saldos e meses.
// O servidor só soma os lançamentos agrupados; a conta (saldos, resultado, acumulado) é feita aqui,
// a mesma função no painel e nos testes.

/** dinheiro + banco = caixa. caixinha é o dinheiro separado (guardado). pagamentos é o que fica para a folha. */
export const CONTAS = ['dinheiro', 'banco', 'caixinha', 'pagamentos'] as const;
export type Conta = (typeof CONTAS)[number];

export const ROTULOS_CONTA: Record<Conta, string> = {
  dinheiro: 'Dinheiro',
  banco: 'Banco (Pix e cartão)',
  caixinha: 'Caixinha',
  pagamentos: 'Pagamentos',
};

/** Contas onde um recebimento pode entrar: as duas do caixa. */
export const CONTAS_CAIXA = ['dinheiro', 'banco'] as const satisfies readonly Conta[];

export const TIPOS_LANCAMENTO = ['entrada', 'despesa', 'pagamento', 'transferencia'] as const;
export type TipoLancamento = (typeof TIPOS_LANCAMENTO)[number];

export const ROTULOS_TIPO: Record<TipoLancamento, string> = {
  entrada: 'Entrada',
  despesa: 'Despesa',
  pagamento: 'Pagamento',
  transferencia: 'Transferência',
};

export interface Lancamento {
  id: number;
  tipo: TipoLancamento;
  valorCentavos: number;
  /** Conta de onde o dinheiro sai (despesa, pagamento, transferência). */
  origem: Conta | null;
  /** Conta onde o dinheiro entra (entrada, transferência). */
  destino: Conta | null;
  descricao: string;
  pedidoCodigo: string | null;
  /** 'AAAA-MM-DD'. */
  data: string;
  criadoEm: number;
}

/** Soma dos lançamentos por mês, tipo e contas (GROUP BY no servidor). */
export interface GrupoFinanceiro {
  mes: string;
  tipo: TipoLancamento;
  origem: Conta | null;
  destino: Conta | null;
  totalCentavos: number;
}

export interface FinanceiroResposta {
  /** Mês exibido, 'AAAA-MM'. */
  mes: string;
  grupos: GrupoFinanceiro[];
  /** Lançamentos do mês exibido, do mais recente para o mais antigo. */
  lancamentos: Lancamento[];
}

export interface MesFinanceiro {
  mes: string;
  entradas: number;
  despesas: number;
  pagamentos: number;
  /** entradas − despesas − pagamentos. */
  resultado: number;
  /** Quanto foi para a caixinha no mês (o que saiu dela desconta). */
  guardado: number;
  /** Total de todas as contas no fim do mês (acumulado desde o primeiro lançamento). */
  saldoFinal: number;
}

export interface ResumoFinanceiro {
  saldos: Record<Conta, number>;
  /** dinheiro + banco. */
  caixa: number;
  /** Todas as contas. */
  total: number;
  /** Só os meses com lançamento, do mais antigo para o mais recente. */
  meses: MesFinanceiro[];
}

export function resumirFinanceiro(grupos: readonly GrupoFinanceiro[]): ResumoFinanceiro {
  const saldos: Record<Conta, number> = { dinheiro: 0, banco: 0, caixinha: 0, pagamentos: 0 };
  const porMes = new Map<string, MesFinanceiro>();

  for (const g of grupos) {
    if (g.destino) saldos[g.destino] += g.totalCentavos;
    if (g.origem) saldos[g.origem] -= g.totalCentavos;

    let m = porMes.get(g.mes);
    if (!m) {
      m = { mes: g.mes, entradas: 0, despesas: 0, pagamentos: 0, resultado: 0, guardado: 0, saldoFinal: 0 };
      porMes.set(g.mes, m);
    }
    if (g.tipo === 'entrada') m.entradas += g.totalCentavos;
    else if (g.tipo === 'despesa') m.despesas += g.totalCentavos;
    else if (g.tipo === 'pagamento') m.pagamentos += g.totalCentavos;
    else {
      if (g.destino === 'caixinha') m.guardado += g.totalCentavos;
      if (g.origem === 'caixinha') m.guardado -= g.totalCentavos;
    }
  }

  const meses = [...porMes.values()].sort((a, b) => a.mes.localeCompare(b.mes));
  let acumulado = 0;
  for (const m of meses) {
    m.resultado = m.entradas - m.despesas - m.pagamentos;
    acumulado += m.resultado;
    m.saldoFinal = acumulado;
  }

  const caixa = saldos.dinheiro + saldos.banco;
  return { saldos, caixa, total: caixa + saldos.caixinha + saldos.pagamentos, meses };
}

/** Dados de um mês para o painel; mês sem lançamento vem zerado, com o saldo que já vinha de antes. */
export function dadosDoMes(resumo: ResumoFinanceiro, mes: string): MesFinanceiro {
  const achado = resumo.meses.find((m) => m.mes === mes);
  if (achado) return achado;
  const anteriores = resumo.meses.filter((m) => m.mes < mes);
  const saldoFinal = anteriores.length ? anteriores[anteriores.length - 1]!.saldoFinal : 0;
  return { mes, entradas: 0, despesas: 0, pagamentos: 0, resultado: 0, guardado: 0, saldoFinal };
}

const MES_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function mesValido(mes: string): boolean {
  return MES_RE.test(mes);
}

/** 'AAAA-MM' somando (ou subtraindo) meses. */
export function somarMeses(mes: string, n: number): string {
  const [ano, m] = mes.split('-').map(Number) as [number, number];
  const indice = ano * 12 + (m - 1) + n;
  return `${Math.floor(indice / 12)}-${String((indice % 12) + 1).padStart(2, '0')}`;
}

/** Os `n` meses que terminam em `mes`, do mais antigo para o mais recente. */
export function ultimosMeses(mes: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => somarMeses(mes, i - n + 1));
}

/** Data válida no formato 'AAAA-MM-DD' (confere dia 31 de fevereiro etc.). */
export function dataValida(data: string): boolean {
  const r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  if (!r) return false;
  const [ano, mes, dia] = [Number(r[1]), Number(r[2]), Number(r[3])];
  if (ano < 2000 || ano > 2100) return false;
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

/** Hoje em 'AAAA-MM-DD' no fuso da loja (Brasília), igual no servidor e no navegador. */
export function hojeNaLoja(agora = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora);
}

const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** 'dezembro de 2026' ('Dezembro de 2026' com maiuscula = true; 'dez/26' com curto = true). */
export function nomeMes(mes: string, { curto = false, maiuscula = false } = {}): string {
  const [ano, m] = mes.split('-').map(Number) as [number, number];
  const nome = NOMES_MES[m - 1]!;
  const texto = curto ? `${nome.slice(0, 3)}/${String(ano).slice(2)}` : `${nome} de ${ano}`;
  return maiuscula ? texto.charAt(0).toUpperCase() + texto.slice(1) : texto;
}

/** '2026-12-05' → '05/12'. */
export function diaMes(data: string): string {
  return `${data.slice(8, 10)}/${data.slice(5, 7)}`;
}
