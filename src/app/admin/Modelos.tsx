import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, CopySimple, Crop, PencilSimple, Plus, Trash, X } from '@phosphor-icons/react';
import { formatarCentavos, textoParaCentavos } from '../../compartilhado/dinheiro';
import { formatarMedidas } from '../../compartilhado/personalizado';
import { MAX_IMAGENS_MODELO, type Categoria, type Modelo, type Papel, type Preco, type Tamanho } from '../../compartilhado/tipos';
import { admin, chavesImagensModelo, urlImagemModelo } from '../api';
import { Alerta } from '../componentes/Alerta';
import { Botao } from '../componentes/Botao';
import { AreaTexto, Campo } from '../componentes/Campo';
import { ImagemModelo } from '../componentes/CardModelo';
import { Carregando, EstadoErro, EstadoVazio } from '../componentes/Estados';
import { Modal } from '../componentes/Modal';
import { comprimirParaWebp } from '../util/imagem';
import { RecorteFoto } from './RecorteFoto';
import { useCarregar } from '../util/useCarregar';

function Interruptor({ rotulo, valor, aoMudar }: { rotulo: string; valor: boolean; aoMudar: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <input type="checkbox" checked={valor} onChange={(e) => aoMudar(e.target.checked)} className="h-5 w-5 accent-primaria-escura" />
      <span className="font-bold text-secundaria">{rotulo}</span>
    </label>
  );
}

// ---------- Categorias ----------

function Categorias({ categorias, aoMudar }: { categorias: Categoria[]; aoMudar: () => void }) {
  const [nova, setNova] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function executar(acao: () => Promise<unknown>) {
    setOcupado(true);
    setErro(null);
    try {
      await acao();
      aoMudar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="cartao space-y-3 p-4 md:p-6" aria-labelledby="t-categorias">
      <h2 id="t-categorias" className="text-xl md:text-2xl">
        Categorias
      </h2>
      <ul className="divide-y divide-borda">
        {categorias.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className={`flex-1 font-bold ${c.ativo ? 'text-secundaria' : 'text-texto-suave line-through'}`}>{c.nome}</span>
            <Botao
              tamanho="pequeno"
              variante="fantasma"
              disabled={ocupado}
              onClick={() => {
                const nome = window.prompt('Novo nome da categoria', c.nome)?.trim();
                if (nome) void executar(() => admin.salvarCategoria({ ...c, nome }, c.id));
              }}
            >
              Renomear
            </Botao>
            <Botao
              tamanho="pequeno"
              variante="fantasma"
              disabled={ocupado}
              onClick={() => void executar(() => admin.salvarCategoria({ ...c, ativo: !c.ativo }, c.id))}
            >
              {c.ativo ? 'Ocultar' : 'Mostrar'}
            </Botao>
            <button
              type="button"
              aria-label={`Apagar categoria ${c.nome}`}
              disabled={ocupado}
              onClick={() => window.confirm(`Apagar a categoria "${c.nome}"?`) && void executar(() => admin.apagarCategoria(c.id))}
              className="grid h-11 w-11 place-items-center rounded-full text-erro hover:bg-erro/10"
            >
              <Trash size={20} weight="bold" />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!nova.trim()) return;
          void executar(async () => {
            await admin.salvarCategoria({ nome: nova.trim(), ordem: categorias.length + 1, ativo: true });
            setNova('');
          });
        }}
      >
        <label htmlFor="nova-categoria" className="sr-only">
          Nova categoria
        </label>
        <input id="nova-categoria" className="campo" placeholder="Nova categoria" value={nova} onChange={(e) => setNova(e.target.value)} maxLength={80} />
        <Botao type="submit" disabled={ocupado || !nova.trim()} icone={<Plus size={20} weight="bold" aria-hidden />}>
          Adicionar
        </Botao>
      </form>
      {erro && <Alerta tipo="erro">{erro}</Alerta>}
    </section>
  );
}

// ---------- Formulário de modelo ----------

/**
 * Foto no formulário: já publicada (chave no R2) ou nova, ainda só no navegador.
 * `original` guarda a imagem antes do recorte, para recortar de novo sem perder qualidade.
 */
type FotoForm = { id: string; url: string; original?: Blob } & (
  | { chave: string; blob?: undefined }
  | { chave?: undefined; blob: Blob }
);

function fotosIniciais(modelo: Modelo | null): FotoForm[] {
  return modelo ? chavesImagensModelo(modelo).map((chave) => ({ id: chave, chave, url: urlImagemModelo(chave)! })) : [];
}

/** Valores digitados por tamanho marcado no modelo (chave = id do tamanho). */
type ValoresTamanho = Record<number, string>;

const paraTexto = (c: number) => (c / 100).toFixed(2).replace('.', ',');

/** Lê os preços já gravados do modelo: um valor por tamanho e os papéis marcados. */
function precosIniciais(modelo: Modelo | null, precos: Preco[]) {
  const doModelo = modelo ? precos.filter((p) => p.modeloId === modelo.id) : [];
  const valores: ValoresTamanho = {};
  let valoresDiferentes = false;
  for (const p of doModelo) {
    const texto = paraTexto(p.valorCentavos);
    if (valores[p.tamanhoId] === undefined) valores[p.tamanhoId] = texto;
    else if (valores[p.tamanhoId] !== texto) valoresDiferentes = true;
  }
  return { valores, papeis: [...new Set(doModelo.map((p) => p.papelId))], valoresDiferentes };
}

const mesmaOrdem = (a: string[], b: string[]) => a.length === b.length && a.every((k, i) => k === b[i]);

interface Rascunho {
  nome: string;
  descricao: string;
  categoriaId: number | null;
  disponivel: boolean;
  ativo: boolean;
}

function FormModelo({
  modelo,
  categorias,
  tamanhos,
  papeis,
  precos,
  proximaOrdem,
  aoSalvar,
}: {
  modelo: Modelo | null;
  categorias: Categoria[];
  tamanhos: Tamanho[];
  papeis: Papel[];
  precos: Preco[];
  proximaOrdem: number;
  aoSalvar: () => void;
}) {
  const [inicio] = useState(() => precosIniciais(modelo, precos));
  const [valores, setValores] = useState<ValoresTamanho>(inicio.valores);
  const [papeisMarcados, setPapeisMarcados] = useState<number[]>(inicio.papeis);
  const [r, setR] = useState<Rascunho>({
    nome: modelo?.nome ?? '',
    descricao: modelo?.descricao ?? '',
    categoriaId: modelo?.categoriaId ?? categorias[0]?.id ?? null,
    disponivel: modelo?.disponivel ?? true,
    ativo: modelo?.ativo ?? true,
  });
  const [fotos, setFotos] = useState<FotoForm[]>(() => fotosIniciais(modelo));
  const [comprimindo, setComprimindo] = useState(false);
  const [recortando, setRecortando] = useState<{ id: string; numero: number; fonte: Blob } | null>(null);
  const [abrindoRecorte, setAbrindoRecorte] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Libera as prévias locais (blob:) quando o formulário fecha.
  const fotosAtuais = useRef(fotos);
  fotosAtuais.current = fotos;
  useEffect(
    () => () => {
      for (const f of fotosAtuais.current) if (f.blob) URL.revokeObjectURL(f.url);
    },
    [],
  );

  const vagas = MAX_IMAGENS_MODELO - fotos.length;

  async function escolherImagens(arquivos: File[]) {
    if (arquivos.length > vagas) {
      setErro(`Cada modelo aceita no máximo ${MAX_IMAGENS_MODELO} fotos. Só as primeiras ${vagas} foram usadas.`);
    } else {
      setErro(null);
    }
    setComprimindo(true);
    try {
      const novas: FotoForm[] = [];
      for (const arquivo of arquivos.slice(0, vagas)) {
        const blob = await comprimirParaWebp(arquivo);
        novas.push({ id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob), original: arquivo });
      }
      setFotos((atuais) => [...atuais, ...novas].slice(0, MAX_IMAGENS_MODELO));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível ler a imagem');
    } finally {
      setComprimindo(false);
    }
  }

  function removerFoto(id: string) {
    setFotos((atuais) => {
      const foto = atuais.find((f) => f.id === id);
      if (foto?.blob) URL.revokeObjectURL(foto.url);
      return atuais.filter((f) => f.id !== id);
    });
  }

  /** Abre o recorte a partir da imagem original (ou da publicada, baixada do site). */
  async function abrirRecorte(f: FotoForm, numero: number) {
    setErro(null);
    setAbrindoRecorte(f.id);
    try {
      let fonte = f.original ?? f.blob;
      if (!fonte) {
        const resposta = await fetch(f.url);
        if (!resposta.ok) throw new Error('foto indisponível');
        fonte = await resposta.blob();
      }
      setRecortando({ id: f.id, numero, fonte });
    } catch {
      setErro('Não foi possível abrir a foto para recortar. Tente de novo.');
    } finally {
      setAbrindoRecorte(null);
    }
  }

  /** A foto recortada substitui a anterior na mesma posição (a antiga é apagada ao salvar). */
  function aplicarRecorte(id: string, fonte: Blob, recortada: Blob) {
    setFotos((atuais) =>
      atuais.map((f) => {
        if (f.id !== id) return f;
        if (f.blob) URL.revokeObjectURL(f.url);
        return { id: crypto.randomUUID(), blob: recortada, url: URL.createObjectURL(recortada), original: fonte };
      }),
    );
    setRecortando(null);
  }

  function moverParaEsquerda(i: number) {
    if (i === 0) return;
    setFotos((atuais) => {
      const nova = [...atuais];
      [nova[i - 1], nova[i]] = [nova[i]!, nova[i - 1]!];
      return nova;
    });
  }

  /** Publica as fotos: remove as tiradas, envia as novas e grava a ordem final. */
  async function salvarFotos(salvo: Modelo) {
    const doServidor = chavesImagensModelo(salvo);
    const mantidas = fotos.flatMap((f) => (f.chave ? [f.chave] : []));
    let atual = salvo;
    if (!mesmaOrdem(mantidas, doServidor)) atual = await admin.ordenarImagensModelo(salvo.id, mantidas);
    const chaveDe = new Map<string, string>();
    for (const f of fotos) {
      if (!f.blob) continue;
      atual = await admin.adicionarImagemModelo(salvo.id, f.blob);
      const chaves = chavesImagensModelo(atual);
      chaveDe.set(f.id, chaves[chaves.length - 1]!);
    }
    const ordemFinal = fotos.map((f) => f.chave ?? chaveDe.get(f.id)!);
    if (!mesmaOrdem(ordemFinal, chavesImagensModelo(atual))) await admin.ordenarImagensModelo(salvo.id, ordemFinal);
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!r.nome.trim()) {
      setErro('Informe o nome do modelo');
      return;
    }
    const tamanhosPreco: { tamanhoId: number; valorCentavos: number }[] = [];
    for (const t of tamanhos) {
      const texto = valores[t.id];
      if (texto === undefined) continue;
      const centavos = textoParaCentavos(texto);
      if (centavos === null || centavos === 0) {
        setErro(`Informe o valor do tamanho ${t.nome}`);
        return;
      }
      tamanhosPreco.push({ tamanhoId: t.id, valorCentavos: centavos });
    }
    const papelIds = papeis.filter((p) => papeisMarcados.includes(p.id)).map((p) => p.id);
    if (tamanhosPreco.length === 0) {
      setErro('Marque pelo menos um tamanho e informe o valor');
      return;
    }
    if (papelIds.length === 0) {
      setErro('Marque pelo menos um tipo de papel');
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      const salvo = await admin.salvarModelo(
        {
          nome: r.nome.trim(),
          descricao: r.descricao.trim() || null,
          categoriaId: r.categoriaId,
          disponivel: r.disponivel,
          ativo: r.ativo,
          ordem: modelo?.ordem ?? proximaOrdem,
        },
        modelo?.id,
      );
      await admin.salvarPrecosModelo(salvo.id, { tamanhos: tamanhosPreco, papelIds });
      await salvarFotos(salvo);
      aoSalvar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar');
    } finally {
      setSalvando(false);
    }
  }

  if (recortando) {
    return (
      <RecorteFoto
        fonte={recortando.fonte}
        numero={recortando.numero}
        aoCancelar={() => setRecortando(null)}
        aoConfirmar={(recortada) => aplicarRecorte(recortando.id, recortando.fonte, recortada)}
      />
    );
  }

  return (
    <form onSubmit={salvar} className="space-y-4 p-4">
      <div>
        <p className="mb-2 font-bold text-secundaria">
          Fotos do modelo <span className="font-normal text-texto-suave">(até {MAX_IMAGENS_MODELO})</span>
        </p>
        <ul className="flex flex-wrap gap-3">
          {fotos.map((f, i) => (
            <li key={f.id} className="relative h-24 w-24 shrink-0 overflow-hidden rounded-md bg-fundo-secao">
              <img src={f.url} alt={`Foto ${i + 1}`} className="h-full w-full object-cover" />
              {i === 0 && (
                <span className="absolute inset-x-0 bottom-0 bg-secundaria/80 text-center text-xs font-bold text-white">Capa</span>
              )}
              <button
                type="button"
                aria-label={`Remover foto ${i + 1}`}
                onClick={() => removerFoto(f.id)}
                className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-white/90 text-erro shadow"
              >
                <X size={16} weight="bold" />
              </button>
              <button
                type="button"
                aria-label={`Recortar foto ${i + 1}`}
                title="Recortar"
                disabled={abrindoRecorte !== null}
                onClick={() => void abrirRecorte(f, i + 1)}
                className="absolute bottom-6 right-1 grid h-7 w-7 place-items-center rounded-full bg-white/90 text-secundaria shadow disabled:opacity-50"
              >
                <Crop size={16} weight="bold" />
              </button>
              {i > 0 && (
                <button
                  type="button"
                  aria-label={`Mover foto ${i + 1} para a esquerda`}
                  title={i === 1 ? 'Usar como capa' : 'Mover para a esquerda'}
                  onClick={() => moverParaEsquerda(i)}
                  className="absolute left-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-white/90 text-secundaria shadow"
                >
                  <ArrowLeft size={16} weight="bold" />
                </button>
              )}
            </li>
          ))}
          {vagas > 0 && (
            <li>
              <label className="grid h-24 w-24 cursor-pointer place-items-center rounded-md border-2 border-dashed border-borda-campo text-center text-sm font-bold text-secundaria hover:bg-fundo-secao">
                {comprimindo ? (
                  'Comprimindo...'
                ) : (
                  <span className="flex flex-col items-center gap-1">
                    <Plus size={22} weight="bold" aria-hidden />
                    {fotos.length === 0 ? 'Escolher fotos' : 'Adicionar'}
                  </span>
                )}
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={comprimindo}
                  onChange={(e) => {
                    const arquivos = Array.from(e.target.files ?? []);
                    e.target.value = '';
                    if (arquivos.length > 0) void escolherImagens(arquivos);
                  }}
                />
              </label>
            </li>
          )}
        </ul>
        <p className="mt-1 text-sm text-texto-suave">
          A primeira é a capa. Toque no ícone de recorte para escolher a parte que aparece. Com mais de uma, as fotos
          giram em carrossel no catálogo. Convertidas para WebP (máx. 1600 px)
          no seu navegador antes de enviar.
        </p>
      </div>
      <Campo rotulo="Nome" value={r.nome} maxLength={120} onChange={(e) => setR({ ...r, nome: e.target.value })} />
      <AreaTexto
        rotulo="Descrição"
        value={r.descricao}
        maxLength={1000}
        rows={5}
        ajuda="Use Enter para quebrar linha; a cliente vê do mesmo jeito."
        onChange={(e) => setR({ ...r, descricao: e.target.value })}
      />
      <div>
        <label htmlFor="categoria" className="mb-1 block font-bold text-secundaria">
          Categoria
        </label>
        <select
          id="categoria"
          className="campo"
          value={r.categoriaId ?? ''}
          onChange={(e) => setR({ ...r, categoriaId: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">Sem categoria</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
      </div>
      <fieldset className="space-y-2">
        <legend className="mb-1 font-bold text-secundaria">Tamanhos e valores</legend>
        {tamanhos.length === 0 ? (
          <Alerta tipo="alerta">
            Nenhum tamanho cadastrado.{' '}
            <Link to="/admin/detalhes" className="font-bold underline">
              Cadastre em Detalhes
            </Link>
            .
          </Alerta>
        ) : (
          <ul className="space-y-2">
            {tamanhos
              .filter((t) => t.ativo || valores[t.id] !== undefined)
              .map((t) => {
                const marcado = valores[t.id] !== undefined;
                return (
                  <li key={t.id} className="flex flex-wrap items-center gap-2">
                    <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        checked={marcado}
                        onChange={(e) => {
                          const novo = { ...valores };
                          if (e.target.checked) novo[t.id] = '';
                          else delete novo[t.id];
                          setValores(novo);
                        }}
                        className="h-5 w-5 accent-primaria-escura"
                      />
                      <span className={t.ativo ? '' : 'text-texto-suave line-through'}>
                        <span className="font-bold">{t.nome}</span>
                        {t.larguraCm && t.alturaCm ? (
                          <span className="ml-2 text-texto-suave">{formatarMedidas(t.larguraCm, t.alturaCm)}</span>
                        ) : null}
                      </span>
                    </label>
                    {marcado && (
                      <div className="relative w-36">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-texto-suave">R$</span>
                        <input
                          aria-label={`Valor do tamanho ${t.nome}`}
                          inputMode="decimal"
                          className="campo pl-10"
                          placeholder="0,00"
                          value={valores[t.id]}
                          onChange={(e) => setValores({ ...valores, [t.id]: e.target.value })}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
          </ul>
        )}
        {inicio.valoresDiferentes && (
          <p className="text-sm text-texto-suave">
            Este modelo tinha valores diferentes por papel. Agora é um valor por tamanho, que vale para todos os papéis
            marcados.
          </p>
        )}
      </fieldset>
      <fieldset>
        <legend className="mb-1 font-bold text-secundaria">Tipo de papel (acabamento)</legend>
        {papeis.length === 0 ? (
          <Alerta tipo="alerta">
            Nenhum tipo de papel cadastrado.{' '}
            <Link to="/admin/detalhes" className="font-bold underline">
              Cadastre em Detalhes
            </Link>
            .
          </Alerta>
        ) : (
          <div className="flex flex-wrap gap-x-5">
            {papeis
              .filter((p) => p.ativo || papeisMarcados.includes(p.id))
              .map((p) => (
                <label key={p.id} className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={papeisMarcados.includes(p.id)}
                    onChange={(e) =>
                      setPapeisMarcados(
                        e.target.checked ? [...papeisMarcados, p.id] : papeisMarcados.filter((x) => x !== p.id),
                      )
                    }
                    className="h-5 w-5 accent-primaria-escura"
                  />
                  <span className={`font-bold ${p.ativo ? '' : 'text-texto-suave line-through'}`}>{p.nome}</span>
                </label>
              ))}
          </div>
        )}
        <p className="mt-1 text-sm text-texto-suave">A cliente escolhe entre os papéis marcados; o valor é o do tamanho.</p>
      </fieldset>
      <Interruptor rotulo="Disponível (desmarque para “Esgotado”)" valor={r.disponivel} aoMudar={(v) => setR({ ...r, disponivel: v })} />
      <Interruptor rotulo="Visível no catálogo" valor={r.ativo} aoMudar={(v) => setR({ ...r, ativo: v })} />
      {erro && <Alerta tipo="erro">{erro}</Alerta>}
      <Botao type="submit" larguraTotal carregando={salvando} textoCarregando="Salvando..." disabled={comprimindo}>
        Salvar modelo
      </Botao>
    </form>
  );
}

// ---------- Página ----------

export default function Modelos() {
  const { dados, erro, carregando, recarregar } = useCarregar(() => admin.catalogo(), []);
  const [editando, setEditando] = useState<Modelo | null | 'novo'>(null);
  const [erroAcao, setErroAcao] = useState<string | null>(null);

  if (carregando && !dados) return <Carregando />;
  if (erro || !dados) return <EstadoErro mensagem={erro ?? 'Erro'} aoTentarDeNovo={() => void recarregar()} />;

  const nomeCategoria = (id: number | null) => dados.categorias.find((c) => c.id === id)?.nome ?? 'Sem categoria';
  /** "10×15 R$ 5,00 · 15×21 R$ 10,00" — tamanhos e menor valor de cada um, para a lista. */
  const resumoPrecos = (m: Modelo) =>
    dados.tamanhos
      .flatMap((t) => {
        const valores = dados.precos.filter((p) => p.modeloId === m.id && p.tamanhoId === t.id).map((p) => p.valorCentavos);
        return valores.length > 0 ? [`${t.nome} ${formatarCentavos(Math.min(...valores))}`] : [];
      })
      .join(' · ');

  async function mover(indice: number, direcao: -1 | 1) {
    if (!dados) return;
    const ids = dados.modelos.map((m) => m.id);
    const alvo = indice + direcao;
    if (alvo < 0 || alvo >= ids.length) return;
    [ids[indice], ids[alvo]] = [ids[alvo]!, ids[indice]!];
    try {
      await admin.ordenarModelos(ids);
      await recarregar();
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : 'Erro ao reordenar');
    }
  }

  async function duplicar(m: Modelo) {
    setErroAcao(null);
    try {
      const copia = await admin.duplicarModelo(m.id);
      await recarregar();
      setEditando(copia);
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : 'Erro ao duplicar');
    }
  }

  async function apagar(m: Modelo) {
    if (!window.confirm(`Apagar o modelo "${m.nome}"? Pedidos antigos não são afetados.`)) return;
    try {
      await admin.apagarModelo(m.id);
      await recarregar();
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : 'Erro ao apagar');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Produtos</h1>
        <Botao icone={<Plus size={20} weight="bold" aria-hidden />} onClick={() => setEditando('novo')}>
          Novo modelo
        </Botao>
      </div>
      {erroAcao && <Alerta tipo="erro">{erroAcao}</Alerta>}

      <section className="cartao p-2 md:p-4" aria-label="Lista de modelos">
        {dados.modelos.length === 0 ? (
          <EstadoVazio titulo="Nenhum modelo cadastrado ainda" />
        ) : (
          <ul className="divide-y divide-borda">
            {dados.modelos.map((m, i) => (
              <li key={m.id} className="flex items-center gap-3 p-2">
                <ImagemModelo modelo={m} className="h-16 w-16 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-secundaria">{m.nome}</p>
                  <p className="text-sm text-texto-suave">{nomeCategoria(m.categoriaId)}</p>
                  <p className="truncate text-sm text-texto-suave">
                    {resumoPrecos(m) || <span className="font-bold text-erro">Sem tamanho e valor</span>}
                  </p>
                  <div className="mt-1 flex gap-1">
                    {!m.disponivel && <span className="rounded-pilula bg-destaque px-2 text-sm font-bold">Esgotado</span>}
                    {!m.ativo && <span className="rounded-pilula bg-borda px-2 text-sm font-bold text-texto-suave">Oculto</span>}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap justify-end gap-1">
                  <button type="button" aria-label={`Subir ${m.nome}`} disabled={i === 0} onClick={() => void mover(i, -1)} className="grid h-11 w-11 place-items-center rounded-full hover:bg-fundo-secao disabled:opacity-30">
                    <ArrowUp size={20} weight="bold" />
                  </button>
                  <button type="button" aria-label={`Descer ${m.nome}`} disabled={i === dados.modelos.length - 1} onClick={() => void mover(i, 1)} className="grid h-11 w-11 place-items-center rounded-full hover:bg-fundo-secao disabled:opacity-30">
                    <ArrowDown size={20} weight="bold" />
                  </button>
                  <button type="button" aria-label={`Editar ${m.nome}`} onClick={() => setEditando(m)} className="grid h-11 w-11 place-items-center rounded-full hover:bg-fundo-secao">
                    <PencilSimple size={20} weight="bold" />
                  </button>
                  <button type="button" aria-label={`Duplicar ${m.nome}`} title="Criar nova versão (cópia oculta)" onClick={() => void duplicar(m)} className="grid h-11 w-11 place-items-center rounded-full hover:bg-fundo-secao">
                    <CopySimple size={20} weight="bold" />
                  </button>
                  <button type="button" aria-label={`Apagar ${m.nome}`} onClick={() => void apagar(m)} className="grid h-11 w-11 place-items-center rounded-full text-erro hover:bg-erro/10">
                    <Trash size={20} weight="bold" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Categorias categorias={dados.categorias} aoMudar={() => void recarregar()} />

      <Modal aberto={editando !== null} aoFechar={() => setEditando(null)} titulo={editando === 'novo' ? 'Novo modelo' : 'Editar modelo'}>
        {editando !== null && (
          <FormModelo
            key={editando === 'novo' ? 'novo' : editando.id}
            modelo={editando === 'novo' ? null : editando}
            categorias={dados.categorias}
            tamanhos={dados.tamanhos}
            papeis={dados.papeis}
            precos={dados.precos}
            proximaOrdem={dados.modelos.length + 1}
            aoSalvar={() => {
              setEditando(null);
              void recarregar();
            }}
          />
        )}
      </Modal>
    </div>
  );
}
