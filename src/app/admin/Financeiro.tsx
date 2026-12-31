// /admin/financeiro: saldos (caixa, caixinha, pagamentos), resumo do mês, gráfico de 12 meses e lançamentos.
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowsLeftRight,
  ArrowUp,
  CaretLeft,
  CaretRight,
  Handshake,
  PiggyBank,
  Receipt,
  Trash,
} from '@phosphor-icons/react';
import { formatarCentavos, textoParaCentavos } from '../../compartilhado/dinheiro';
import type { EntradaLancamento } from '../../compartilhado/esquemas';
import {
  CONTAS,
  CONTAS_CAIXA,
  dadosDoMes,
  diaMes,
  hojeNaLoja,
  mesValido,
  nomeMes,
  resumirFinanceiro,
  ROTULOS_CONTA,
  somarMeses,
  ultimosMeses,
  type Conta,
  type Lancamento,
  type ResumoFinanceiro,
  type TipoLancamento,
} from '../../compartilhado/financeiro';
import { admin } from '../api';
import { Alerta } from '../componentes/Alerta';
import { Botao } from '../componentes/Botao';
import { Campo } from '../componentes/Campo';
import { Carregando, EstadoErro } from '../componentes/Estados';
import { Modal } from '../componentes/Modal';
import { useCarregar } from '../util/useCarregar';

const sinal = (v: number) => (v < 0 ? 'text-erro' : 'text-secundaria');

// ---------- Saldos ----------

function CartaoSaldo({ titulo, valor, children, icone }: { titulo: string; valor: number; children?: ReactNode; icone: ReactNode }) {
  return (
    <section className="cartao flex flex-col gap-1 p-4">
      <h2 className="flex items-center gap-2 font-corpo text-base font-bold text-texto-suave">
        {icone}
        {titulo}
      </h2>
      <p className={`font-titulo text-2xl font-semibold md:text-3xl ${sinal(valor)}`}>{formatarCentavos(valor)}</p>
      {children}
    </section>
  );
}

function Saldos({ resumo, pagoNoMes, mes }: { resumo: ResumoFinanceiro; pagoNoMes: number; mes: string }) {
  const { saldos } = resumo;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <section className="cartao flex flex-col gap-1 bg-secundaria p-4 text-fundo-secao sm:col-span-2 lg:col-span-1">
        <h2 className="flex items-center gap-2 font-corpo text-base font-bold text-fundo-secao opacity-80">
          <Receipt size={20} weight="bold" aria-hidden />
          Caixa
        </h2>
        <p className={`font-titulo text-3xl font-semibold md:text-4xl ${resumo.caixa < 0 ? 'text-destaque' : ''}`}>
          {formatarCentavos(resumo.caixa)}
        </p>
        <dl className="mt-1 space-y-0.5 text-sm">
          {CONTAS_CAIXA.map((c) => (
            <div key={c} className="flex justify-between gap-2">
              <dt className="opacity-80">{ROTULOS_CONTA[c]}</dt>
              <dd className={`font-bold ${saldos[c] < 0 ? 'text-destaque' : ''}`}>{formatarCentavos(saldos[c])}</dd>
            </div>
          ))}
        </dl>
      </section>
      <CartaoSaldo titulo="Caixinha" valor={saldos.caixinha} icone={<PiggyBank size={20} weight="bold" aria-hidden />}>
        <p className="text-sm text-texto-suave">Guardado, fora do caixa</p>
      </CartaoSaldo>
      <CartaoSaldo titulo="Pagamentos" valor={resumo.totalPago} icone={<Handshake size={20} weight="bold" aria-hidden />}>
        <p className="text-sm text-texto-suave">
          Total já pago à equipe · {formatarCentavos(pagoNoMes)} em {nomeMes(mes, { curto: true })}
        </p>
      </CartaoSaldo>
    </div>
  );
}

// ---------- Gráfico de 12 meses ----------

function Grafico({ resumo, mes, aoEscolher }: { resumo: ResumoFinanceiro; mes: string; aoEscolher: (m: string) => void }) {
  const meses = ultimosMeses(mes, 12).map((m) => dadosDoMes(resumo, m));
  // Mês sob o mouse (ou com foco do teclado); sem nenhum, mostra o mês escolhido.
  const [foco, setFoco] = useState<string | null>(null);
  const visto = meses.find((m) => m.mes === foco) ?? meses[meses.length - 1]!;
  const maior = Math.max(1, ...meses.flatMap((m) => [m.entradas, m.despesas + m.pagamentos]));
  const altura = (v: number) => `${Math.max(0, (v / maior) * 100)}%`;

  return (
    <section className="cartao space-y-3 p-4 md:p-6" aria-labelledby="t-grafico">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="t-grafico" className="text-xl md:text-2xl">
          Últimos 12 meses
        </h2>
        <ul className="flex gap-4 text-sm" aria-label="Legenda">
          <li className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-primaria" aria-hidden /> Recebido
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-secundaria" aria-hidden /> Saídas (despesas e pagamentos)
          </li>
        </ul>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-md bg-fundo-secao p-3 text-sm sm:grid-cols-4" aria-live="polite">
        <div className="col-span-2 font-bold text-secundaria sm:col-span-4">{nomeMes(visto.mes, { maiuscula: true })}</div>
        <div>
          <dt className="text-texto-suave">Recebido</dt>
          <dd className="font-bold">{formatarCentavos(visto.entradas)}</dd>
        </div>
        <div>
          <dt className="text-texto-suave">Saídas</dt>
          <dd className="font-bold">{formatarCentavos(visto.despesas + visto.pagamentos)}</dd>
        </div>
        <div>
          <dt className="text-texto-suave">Resultado</dt>
          <dd className={`font-bold ${sinal(visto.resultado)}`}>{formatarCentavos(visto.resultado)}</dd>
        </div>
        <div>
          <dt className="text-texto-suave">Caixa no fim do mês</dt>
          <dd className={`font-bold ${sinal(visto.caixaFinal)}`}>{formatarCentavos(visto.caixaFinal)}</dd>
        </div>
      </dl>
      <div className="sem-barra -mx-1 overflow-x-auto px-1" onMouseLeave={() => setFoco(null)}>
        <div className="flex h-48 min-w-[560px] items-end gap-1 border-b border-borda">
          {meses.map((m) => {
            const saidas = m.despesas + m.pagamentos;
            const ativo = m.mes === mes;
            const resumoMes = `${nomeMes(m.mes)}: recebido ${formatarCentavos(m.entradas)}, saídas ${formatarCentavos(saidas)}, resultado ${formatarCentavos(m.resultado)}`;
            return (
              <button
                key={m.mes}
                type="button"
                onClick={() => aoEscolher(m.mes)}
                onMouseEnter={() => setFoco(m.mes)}
                onFocus={() => setFoco(m.mes)}
                onBlur={() => setFoco(null)}
                aria-label={resumoMes}
                aria-pressed={ativo}
                className={`flex h-full flex-1 items-end justify-center gap-[2px] rounded-t-sm px-0.5 ${ativo ? 'bg-primaria/10' : 'hover:bg-fundo-secao'}`}
              >
                <span className="w-1/3 max-w-4 rounded-t-[4px] bg-primaria" style={{ height: altura(m.entradas) }} />
                <span className="w-1/3 max-w-4 rounded-t-[4px] bg-secundaria" style={{ height: altura(saidas) }} />
              </button>
            );
          })}
        </div>
        <div className="flex min-w-[560px] gap-1 pt-1 text-center text-xs text-texto-suave">
          {meses.map((m) => (
            <span key={m.mes} className={`flex-1 ${m.mes === mes ? 'font-bold text-secundaria' : ''}`}>
              {nomeMes(m.mes, { curto: true })}
            </span>
          ))}
        </div>
      </div>
      <p className="text-sm text-texto-suave">Toque em um mês para ver os lançamentos dele.</p>
    </section>
  );
}

// ---------- Formulário de lançamento ----------

type Formulario = 'entrada' | 'despesa' | 'pagamento' | 'transferencia';

const TITULOS_FORM: Record<Formulario, string> = {
  entrada: 'Registrar entrada',
  despesa: 'Adicionar despesa',
  pagamento: 'Pagar funcionário',
  transferencia: 'Mover dinheiro',
};

function SeletorConta({
  rotulo,
  contas,
  valor,
  aoMudar,
  saldos,
}: {
  rotulo: string;
  contas: readonly Conta[];
  valor: Conta;
  aoMudar: (c: Conta) => void;
  saldos: Record<Conta, number>;
}) {
  return (
    <fieldset>
      <legend className="mb-1 font-bold text-secundaria">{rotulo}</legend>
      <div role="radiogroup" className="grid grid-cols-2 gap-2">
        {contas.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={valor === c}
            onClick={() => aoMudar(c)}
            className={`flex flex-col items-start rounded-md border-2 px-3 py-2 text-left ${
              valor === c ? 'border-primaria bg-primaria/10' : 'border-borda bg-white hover:border-primaria'
            }`}
          >
            <span className="font-bold text-secundaria">{ROTULOS_CONTA[c]}</span>
            <span className={`text-sm ${saldos[c] < 0 ? 'text-erro' : 'text-texto-suave'}`}>{formatarCentavos(saldos[c])}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function FormLancamento({
  tipo,
  saldos,
  aoSalvar,
}: {
  tipo: Formulario;
  saldos: Record<Conta, number>;
  aoSalvar: () => void;
}) {
  const [valor, setValor] = useState('');
  const [descricao, setDescricao] = useState('');
  const [data, setData] = useState(hojeNaLoja());
  const [origem, setOrigem] = useState<Conta>('banco');
  const [destino, setDestino] = useState<Conta>(tipo === 'transferencia' ? 'caixinha' : 'banco');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const centavos = textoParaCentavos(valor);
  const saiDe = tipo === 'despesa' || tipo === 'pagamento' || tipo === 'transferencia';
  const semSaldo = saiDe && centavos !== null && centavos > saldos[origem];

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!centavos) return setErro('Informe um valor maior que zero');
    if (tipo !== 'transferencia' && !descricao.trim()) {
      return setErro(tipo === 'pagamento' ? 'Informe quem recebeu o pagamento' : tipo === 'despesa' ? 'Informe o nome da despesa' : 'Informe de onde veio o dinheiro');
    }
    if (tipo === 'transferencia' && origem === destino) return setErro('Escolha contas diferentes');

    const base = { valorCentavos: centavos, descricao: descricao.trim(), data };
    const dados: EntradaLancamento =
      tipo === 'entrada'
        ? { ...base, tipo, destino: destino === 'dinheiro' ? 'dinheiro' : 'banco' }
        : tipo === 'transferencia'
          ? { ...base, tipo, origem, destino }
          : { ...base, tipo, origem };
    setSalvando(true);
    try {
      await admin.lancar(dados);
      aoSalvar();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível salvar');
    } finally {
      setSalvando(false);
    }
  }

  const rotuloDescricao: Record<Formulario, string> = {
    entrada: 'De onde veio',
    despesa: 'Nome da despesa',
    pagamento: 'Funcionário',
    transferencia: 'Observação (opcional)',
  };
  const exemplo: Record<Formulario, string> = {
    entrada: 'Ex.: venda no balcão',
    despesa: 'Ex.: papel fotográfico',
    pagamento: 'Ex.: Ana — dezembro',
    transferencia: 'Ex.: reserva do mês',
  };

  return (
    <form onSubmit={salvar} className="space-y-4" noValidate>
      <div>
        <label htmlFor="valor-lancamento" className="mb-1 block font-bold text-secundaria">
          Valor
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-texto-suave">R$</span>
          <input
            id="valor-lancamento"
            data-foco-inicial
            inputMode="decimal"
            className="campo pl-10 text-lg font-bold"
            placeholder="0,00"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
          />
        </div>
      </div>

      {tipo === 'entrada' && (
        <SeletorConta rotulo="Entrou em" contas={CONTAS_CAIXA} valor={destino} aoMudar={setDestino} saldos={saldos} />
      )}
      {saiDe && (
        <SeletorConta
          rotulo={tipo === 'transferencia' ? 'Tirar de' : 'Saiu de'}
          contas={CONTAS}
          valor={origem}
          aoMudar={(c) => {
            setOrigem(c);
            if (tipo === 'transferencia' && c === destino) setDestino(c === 'caixinha' ? 'banco' : 'caixinha');
          }}
          saldos={saldos}
        />
      )}
      {tipo === 'transferencia' && (
        <SeletorConta
          rotulo="Colocar em"
          contas={CONTAS.filter((c) => c !== origem)}
          valor={destino}
          aoMudar={setDestino}
          saldos={saldos}
        />
      )}
      {semSaldo && <Alerta tipo="alerta">{ROTULOS_CONTA[origem]} tem só {formatarCentavos(saldos[origem])}. O saldo vai ficar negativo.</Alerta>}

      <Campo
        rotulo={rotuloDescricao[tipo]}
        placeholder={exemplo[tipo]}
        value={descricao}
        maxLength={120}
        onChange={(e) => setDescricao(e.target.value)}
      />
      <Campo rotulo="Data" type="date" value={data} onChange={(e) => setData(e.target.value)} />

      {erro && <Alerta tipo="erro">{erro}</Alerta>}
      <Botao type="submit" larguraTotal carregando={salvando} textoCarregando="Salvando...">
        {TITULOS_FORM[tipo]}
      </Botao>
    </form>
  );
}

// ---------- Lista de lançamentos ----------

const ICONES_TIPO: Record<TipoLancamento, ReactNode> = {
  entrada: <ArrowDown size={20} weight="bold" className="text-sucesso" aria-hidden />,
  despesa: <ArrowUp size={20} weight="bold" className="text-erro" aria-hidden />,
  pagamento: <Handshake size={20} weight="bold" className="text-erro" aria-hidden />,
  transferencia: <ArrowsLeftRight size={20} weight="bold" className="text-info" aria-hidden />,
};

function contasDoLancamento(l: Lancamento) {
  if (l.tipo === 'entrada') return `Entrou em ${ROTULOS_CONTA[l.destino ?? 'banco']}`;
  if (l.tipo === 'transferencia') {
    return (
      <span className="inline-flex items-center gap-1">
        {ROTULOS_CONTA[l.origem ?? 'banco']} <ArrowRight size={14} weight="bold" aria-label="para" /> {ROTULOS_CONTA[l.destino ?? 'caixinha']}
      </span>
    );
  }
  return `${l.tipo === 'pagamento' ? 'Pagamento' : 'Despesa'} · saiu de ${ROTULOS_CONTA[l.origem ?? 'banco']}`;
}

function valorDoLancamento(l: Lancamento) {
  if (l.tipo === 'entrada') return <span className="text-sucesso">+ {formatarCentavos(l.valorCentavos)}</span>;
  if (l.tipo === 'transferencia') return <span className="text-texto-suave">{formatarCentavos(l.valorCentavos)}</span>;
  return <span className="text-erro">− {formatarCentavos(l.valorCentavos)}</span>;
}

function Lancamentos({ lista, aoApagar }: { lista: Lancamento[]; aoApagar: (l: Lancamento) => void }) {
  if (lista.length === 0) return <p className="py-6 text-center text-texto-suave">Nenhum lançamento neste mês.</p>;
  return (
    <ul className="divide-y divide-borda">
      {lista.map((l) => (
        <li key={l.id} className="flex items-center gap-3 py-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-fundo-secao">{ICONES_TIPO[l.tipo]}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className="min-w-0 break-words font-bold text-secundaria">{l.descricao}</p>
              <span className="shrink-0 font-bold">{valorDoLancamento(l)}</span>
            </div>
            <p className="text-sm text-texto-suave">
              {diaMes(l.data)} · {contasDoLancamento(l)}
              {l.pedidoCodigo && (
                <>
                  {' · '}
                  <Link to={`/admin/pedidos/${l.pedidoCodigo}`} className="text-primaria-escura underline">
                    ver pedido
                  </Link>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            aria-label={`Apagar lançamento ${l.descricao}`}
            onClick={() => aoApagar(l)}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-erro hover:bg-erro/10"
          >
            <Trash size={20} weight="bold" />
          </button>
        </li>
      ))}
    </ul>
  );
}

// ---------- Página ----------

function Indicador({ rotulo, valor: bruto, destaque = false, mais = false }: { rotulo: string; valor: number; destaque?: boolean; mais?: boolean }) {
  const valor = bruto || 0; // evita "-R$ 0,00" quando a saída do mês é zero
  return (
    <div className={`rounded-md p-3 ${destaque ? 'bg-primaria/10' : 'bg-fundo-secao'}`}>
      <dt className="text-sm text-texto-suave">{rotulo}</dt>
      <dd className={`font-titulo text-xl font-semibold ${sinal(valor)}`}>
        {mais && valor > 0 ? '+ ' : ''}
        {formatarCentavos(valor)}
      </dd>
    </div>
  );
}

export default function Financeiro() {
  const [params, setParams] = useSearchParams();
  const mesAtual = hojeNaLoja().slice(0, 7);
  const mesParam = params.get('mes') ?? '';
  const mes = mesValido(mesParam) ? mesParam : mesAtual;
  const { dados, erro, carregando, recarregar } = useCarregar(() => admin.financeiro(mes), [mes]);
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [erroAcao, setErroAcao] = useState<string | null>(null);

  const resumo = useMemo(() => (dados ? resumirFinanceiro(dados.grupos) : null), [dados]);

  const irPara = (m: string) => setParams(m === mesAtual ? {} : { mes: m });

  async function apagar(l: Lancamento) {
    const aviso = l.pedidoCodigo ? ' O pedido volta a ficar sem recebimento registrado.' : '';
    if (!window.confirm(`Apagar "${l.descricao}" (${formatarCentavos(l.valorCentavos)})?${aviso}`)) return;
    setErroAcao(null);
    try {
      await admin.apagarLancamento(l.id);
      await recarregar();
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : 'Não foi possível apagar');
    }
  }

  if (carregando && !dados) return <Carregando texto="Carregando financeiro..." />;
  if (erro || !dados || !resumo) return <EstadoErro mensagem={erro ?? 'Erro ao carregar'} aoTentarDeNovo={() => void recarregar()} />;

  const doMes = dadosDoMes(resumo, mes);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1>Financeiro</h1>
          <p className="text-texto-suave">Tudo o que entrou, saiu e está guardado.</p>
        </div>
      </div>

      <Saldos resumo={resumo} pagoNoMes={doMes.pagamentos} mes={mes} />

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Botao icone={<ArrowDown size={20} weight="bold" aria-hidden />} onClick={() => setFormulario('entrada')}>
          Entrada
        </Botao>
        <Botao variante="secundario" icone={<ArrowUp size={20} weight="bold" aria-hidden />} onClick={() => setFormulario('despesa')}>
          Despesa
        </Botao>
        <Botao variante="secundario" icone={<PiggyBank size={20} weight="bold" aria-hidden />} onClick={() => setFormulario('transferencia')}>
          Guardar
        </Botao>
        <Botao variante="secundario" icone={<Handshake size={20} weight="bold" aria-hidden />} onClick={() => setFormulario('pagamento')}>
          Pagamento
        </Botao>
      </div>
      <p className="text-sm text-texto-suave">
        O que os clientes pagam entra pela tela de cada pedido, em <strong>Recebimento</strong>. Use <strong>Entrada</strong> para
        valores fora dos pedidos.
      </p>

      <section className="cartao space-y-4 p-4 md:p-6" aria-labelledby="t-mes">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Mês anterior"
            onClick={() => irPara(somarMeses(mes, -1))}
            className="grid h-11 w-11 place-items-center rounded-full hover:bg-fundo-secao"
          >
            <CaretLeft size={22} weight="bold" />
          </button>
          <h2 id="t-mes" className="text-center text-xl md:text-2xl">
            {nomeMes(mes, { maiuscula: true })}
          </h2>
          <button
            type="button"
            aria-label="Próximo mês"
            onClick={() => irPara(somarMeses(mes, 1))}
            disabled={mes >= mesAtual}
            className="grid h-11 w-11 place-items-center rounded-full hover:bg-fundo-secao disabled:opacity-30"
          >
            <CaretRight size={22} weight="bold" />
          </button>
        </div>
        <dl className="grid grid-cols-2 gap-2 md:grid-cols-3">
          <Indicador rotulo="Recebido" valor={doMes.entradas} />
          <Indicador rotulo="Despesas" valor={-doMes.despesas} />
          <Indicador rotulo="Pagamentos" valor={-doMes.pagamentos} />
          <Indicador rotulo="Resultado do mês" valor={doMes.resultado} mais destaque />
          <Indicador rotulo="Guardado na caixinha" valor={doMes.guardado} />
          <Indicador rotulo="Caixa no fim do mês" valor={doMes.caixaFinal} destaque />
        </dl>
        {erroAcao && <Alerta tipo="erro">{erroAcao}</Alerta>}
        <div>
          <h3 className="mb-1 font-corpo text-lg font-bold text-secundaria">Lançamentos</h3>
          <Lancamentos lista={dados.lancamentos} aoApagar={(l) => void apagar(l)} />
        </div>
      </section>

      <Grafico resumo={resumo} mes={mes} aoEscolher={irPara} />

      <Modal aberto={formulario !== null} aoFechar={() => setFormulario(null)} titulo={formulario ? TITULOS_FORM[formulario] : ''}>
        {formulario && (
          <FormLancamento
            key={formulario}
            tipo={formulario}
            saldos={resumo.saldos}
            aoSalvar={() => {
              setFormulario(null);
              void recarregar();
            }}
          />
        )}
      </Modal>
    </div>
  );
}
