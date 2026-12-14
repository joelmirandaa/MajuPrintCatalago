import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ShoppingBag, ShoppingBagOpen, Sparkle, Storefront } from '@phosphor-icons/react';
import { calcularLinha } from '../../compartilhado/calculo';
import { formatarCentavos } from '../../compartilhado/dinheiro';
import type { Modelo as TipoModelo } from '../../compartilhado/tipos';
import { Alerta } from '../componentes/Alerta';
import { AvisoQualidade, TextoQualidade } from '../componentes/AvisoQualidade';
import { Botao, classesBotao } from '../componentes/Botao';
import { CarrosselModelo, ImagemModelo } from '../componentes/CardModelo';
import { EstadoErro } from '../componentes/Estados';
import { SeletorOpcoes } from '../componentes/SeletorOpcoes';
import { UploadFoto } from '../componentes/UploadFoto';
import { useCarrinho, type FotoEnviada } from '../loja/carrinho';
import { useCatalogo } from '../loja/catalogo';
import { useOpcoes } from '../util/opcoes';

/** Estado de navegação que pede ao LayoutLoja para não voltar ao topo (troca de modelo na mesma página). */
export const MANTER_ROLAGEM = { manterRolagem: true } as const;

/**
 * Escolha do modelo entre os da mesma categoria (ex.: as versões de Polaroid).
 * Tamanho, acabamento, quantidade e foto continuam valendo ao trocar de modelo.
 */
function SeletorModelo({ atual, modelos }: { atual: TipoModelo; modelos: TipoModelo[] }) {
  const navegar = useNavigate();
  return (
    // min-w-0: um <fieldset> não encolhe por padrão, e a fileira de modelos alargaria a página inteira.
    <fieldset className="min-w-0">
      <legend className="mb-2 font-bold text-secundaria">Modelo</legend>
      <div role="radiogroup" aria-label="Modelo" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {modelos.map((m) => {
          const ativo = m.id === atual.id;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={ativo}
              onClick={() => !ativo && navegar(`/modelo/${m.id}`, { replace: true, state: MANTER_ROLAGEM })}
              className={`flex w-24 shrink-0 flex-col items-center gap-1 rounded-md border-2 bg-white p-1.5 text-center transition-colors ${
                ativo ? 'border-primaria-escura' : 'border-borda hover:border-primaria'
              }`}
            >
              <span className="relative block w-full">
                <ImagemModelo modelo={m} className="aspect-square w-full rounded" />
                {!m.disponivel && (
                  <span className="absolute inset-x-0 bottom-0 rounded-b bg-destaque/90 text-xs font-bold text-secundaria">
                    Esgotado
                  </span>
                )}
              </span>
              <span className={`line-clamp-2 text-xs leading-tight ${ativo ? 'font-bold text-secundaria' : 'text-texto-suave'}`}>
                {m.nome}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function Modelo() {
  const { id } = useParams();
  const dados = useCatalogo((s) => s.dados);
  const adicionar = useCarrinho((s) => s.adicionar);
  const abrirGaveta = useCarrinho((s) => s.abrirGaveta);
  const modelo = dados?.modelos.find((m) => m.id === Number(id));
  const opcoes = useOpcoes(dados, modelo?.id ?? null, true);
  const [foto, setFoto] = useState<FotoEnviada | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [adicionado, setAdicionado] = useState<string | null>(null);
  const confirmacao = useRef<HTMLDivElement>(null);

  // Ao trocar de modelo, a confirmação do item anterior deixa de valer.
  useEffect(() => setAdicionado(null), [modelo?.id]);

  useEffect(() => {
    if (adicionado) confirmacao.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [adicionado]);

  if (!dados) return null;
  if (!modelo) {
    return (
      <div>
        <EstadoErro mensagem="Esse modelo não existe ou não está mais disponível." />
        <div className="text-center">
          <Link to="/" className="font-bold text-primaria-escura underline">
            Voltar ao catálogo
          </Link>
        </div>
      </div>
    );
  }

  const modelosDaCategoria =
    modelo.categoriaId === null ? [] : dados.modelos.filter((m) => m.categoriaId === modelo.categoriaId);
  const nomeCategoria = dados.categorias.find((c) => c.id === modelo.categoriaId)?.nome;
  const tamanho = dados.tamanhos.find((t) => t.id === opcoes.tamanhoId);
  // Só aparecem os tamanhos e acabamentos cadastrados neste modelo (Produtos, no painel).
  const precosDoModelo = dados.precos.filter((p) => p.modeloId === modelo.id);
  const tamanhosDoModelo = dados.tamanhos.filter((t) => precosDoModelo.some((p) => p.tamanhoId === t.id));
  const papeisDoModelo = dados.papeis.filter((papel) => precosDoModelo.some((p) => p.papelId === papel.id));
  const preco =
    opcoes.tamanhoId !== null && opcoes.papelId !== null
      ? calcularLinha(dados.precos, {
          tipo: 'catalogo',
          modeloId: modelo.id,
          tamanhoId: opcoes.tamanhoId,
          papelId: opcoes.papelId,
          quantidade: opcoes.quantidade,
        })
      : null;
  const podeAdicionar = modelo.disponivel && !!foto && !enviando && preco?.subtotalCentavos != null;

  function aoAdicionar() {
    if (!podeAdicionar || !foto || !modelo || opcoes.tamanhoId === null || opcoes.papelId === null) return;
    adicionar({
      tipo: 'catalogo',
      modeloId: modelo.id,
      modeloNome: modelo.nome,
      tamanhoId: opcoes.tamanhoId,
      papelId: opcoes.papelId,
      quantidade: opcoes.quantidade,
      foto,
    });
    setFoto(null);
    opcoes.reiniciar();
    setAdicionado(modelo.nome);
  }

  return (
    <article className="space-y-4">
      <Link to="/" className="inline-flex h-11 items-center gap-1 font-bold text-primaria-escura">
        <ArrowLeft size={20} weight="bold" aria-hidden /> Catálogo
      </Link>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
        <div className="cartao min-w-0 self-start overflow-hidden p-2">
          <CarrosselModelo key={modelo.id} modelo={modelo} controles className="aspect-square w-full overflow-hidden rounded-md" />
        </div>
        <div className="cartao min-w-0 space-y-5 p-4 md:p-6">
          <div>
            {nomeCategoria && <p className="font-pincel text-xl text-primaria-escura">{nomeCategoria}</p>}
            <h1 className="text-[26px] md:text-[34px]">{modelo.nome}</h1>
            {modelo.descricao && <p className="mt-2 whitespace-pre-line text-texto-suave">{modelo.descricao}</p>}
          </div>

          {!modelo.disponivel && (
            <Alerta tipo="alerta">
              Esse modelo está esgotado no momento.{' '}
              {modelosDaCategoria.some((m) => m.disponivel) ? 'Escolha outro modelo abaixo ou volte em breve!' : 'Volte em breve!'}
            </Alerta>
          )}

          {modelo.disponivel && (
            <SeletorOpcoes
              tamanhos={tamanhosDoModelo}
              papeis={papeisDoModelo}
              tamanhoId={opcoes.tamanhoId}
              papelId={opcoes.papelId}
              quantidade={opcoes.quantidade}
              aoMudarTamanho={opcoes.mudarTamanho}
              aoMudarPapel={opcoes.setPapelId}
              aoMudarQuantidade={opcoes.setQuantidade}
              tamanhoDisponivel={opcoes.tamanhoDisponivel}
              papelDisponivel={opcoes.papelDisponivel}
            />
          )}

          {modelosDaCategoria.length > 1 && <SeletorModelo atual={modelo} modelos={modelosDaCategoria} />}
          <Link
            to="/personalizado"
            className="flex items-center gap-2 text-[15px] font-bold text-primaria-escura underline-offset-4 hover:underline"
          >
            <Sparkle size={18} weight="fill" aria-hidden />
            Não achou o modelo que queria? Envie o seu
            <ArrowRight size={16} weight="bold" aria-hidden />
          </Link>

          {modelo.disponivel && (
            <>
              <div className="space-y-3">
                <UploadFoto
                  rotulo="Sua foto"
                  ajuda="JPG, PNG, HEIC ou WEBP · até 25 MB"
                  valor={foto}
                  aoMudar={(f) => {
                    setFoto(f);
                    if (f) setAdicionado(null);
                  }}
                  aoMudarEnviando={setEnviando}
                />
                <TextoQualidade texto={dados.config.avisoQualidade} />
                {foto && <AvisoQualidade largura={foto.largura} altura={foto.altura} tamanho={tamanho} />}
              </div>
              <div className="flex items-baseline justify-between border-t border-borda pt-4">
                <span className="font-bold text-secundaria">Total do item</span>
                <span className="font-titulo text-[28px] font-semibold text-primaria-escura" aria-live="polite">
                  {preco?.subtotalCentavos != null ? formatarCentavos(preco.subtotalCentavos) : 'indisponível'}
                </span>
              </div>
              <Botao
                larguraTotal
                tamanho="destaque"
                icone={<ShoppingBagOpen size={24} weight="bold" aria-hidden />}
                disabled={!podeAdicionar}
                onClick={aoAdicionar}
              >
                {enviando ? 'Aguarde a foto subir...' : foto ? 'Adicionar ao carrinho' : 'Envie sua foto para adicionar'}
              </Botao>
            </>
          )}

          {adicionado && (
            <div ref={confirmacao} className="space-y-3">
              <Alerta tipo="sucesso">
                <strong>{adicionado}</strong> foi para o carrinho! Quer outra cópia com outra foto? É só enviar de novo.
              </Alerta>
              <div className="grid gap-2 sm:grid-cols-2">
                <Link to="/" className={classesBotao({ variante: 'secundario', larguraTotal: true })}>
                  <Storefront size={22} weight="bold" aria-hidden />
                  Continuar comprando
                </Link>
                <Botao
                  larguraTotal
                  className="lg:hidden"
                  icone={<ShoppingBag size={22} weight="bold" aria-hidden />}
                  onClick={abrirGaveta}
                >
                  Ver carrinho
                </Botao>
                <Link to="/finalizar" className={`${classesBotao({ larguraTotal: true })} hidden lg:inline-flex`}>
                  Finalizar pedido
                  <ArrowRight size={22} weight="bold" aria-hidden />
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
