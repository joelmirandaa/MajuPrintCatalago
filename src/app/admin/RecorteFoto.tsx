// Recorte quadrado da foto de um modelo: arrastar para posicionar e aproximar com o controle de zoom.
// O catálogo mostra as fotos em quadrado; recortar aqui escolhe exatamente a parte que aparece.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { MagnifyingGlassMinus, MagnifyingGlassPlus } from '@phosphor-icons/react';
import { Alerta } from '../componentes/Alerta';
import { Botao } from '../componentes/Botao';
import { recortarParaWebp } from '../util/imagem';

const ZOOM_MAXIMO = 4;

interface Estado {
  /** Centro do recorte, em pixels da imagem original. */
  cx: number;
  cy: number;
  zoom: number;
}

/** Mantém o quadrado inteiro dentro da imagem. */
function limitar(e: Estado, largura: number, altura: number): Estado {
  const zoom = Math.min(ZOOM_MAXIMO, Math.max(1, e.zoom));
  const meio = Math.min(largura, altura) / zoom / 2;
  return {
    zoom,
    cx: Math.min(largura - meio, Math.max(meio, e.cx)),
    cy: Math.min(altura - meio, Math.max(meio, e.cy)),
  };
}

export function RecorteFoto({
  fonte,
  numero,
  aoConfirmar,
  aoCancelar,
}: {
  fonte: Blob;
  numero: number;
  aoConfirmar: (recortada: Blob) => void;
  aoCancelar: () => void;
}) {
  const url = useMemo(() => URL.createObjectURL(fonte), [fonte]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  const janela = useRef<HTMLDivElement>(null);
  const [tamanhoJanela, setTamanhoJanela] = useState(0);
  const [dimensoes, setDimensoes] = useState<{ largura: number; altura: number } | null>(null);
  const [estado, setEstado] = useState<Estado>({ cx: 0, cy: 0, zoom: 1 });
  const arraste = useRef<{ x: number; y: number } | null>(null);
  const [aplicando, setAplicando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const el = janela.current;
    if (!el) return;
    const observador = new ResizeObserver(() => setTamanhoJanela(el.clientWidth));
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  const lado = dimensoes ? Math.min(dimensoes.largura, dimensoes.altura) / estado.zoom : 1;
  /** Pixels na tela por pixel da imagem. */
  const escala = tamanhoJanela / lado;

  function atualizar(novo: Partial<Estado>) {
    if (!dimensoes) return;
    setEstado((atual) => limitar({ ...atual, ...novo }, dimensoes.largura, dimensoes.altura));
  }

  function mover(dxTela: number, dyTela: number) {
    if (!dimensoes || !escala) return;
    setEstado((atual) =>
      limitar({ ...atual, cx: atual.cx - dxTela / escala, cy: atual.cy - dyTela / escala }, dimensoes.largura, dimensoes.altura),
    );
  }

  function aoPressionar(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    arraste.current = { x: e.clientX, y: e.clientY };
  }

  function aoArrastar(e: PointerEvent<HTMLDivElement>) {
    if (!arraste.current) return;
    mover(e.clientX - arraste.current.x, e.clientY - arraste.current.y);
    arraste.current = { x: e.clientX, y: e.clientY };
  }

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    const passo = tamanhoJanela * 0.05;
    const acoes: Record<string, () => void> = {
      ArrowLeft: () => mover(passo, 0),
      ArrowRight: () => mover(-passo, 0),
      ArrowUp: () => mover(0, passo),
      ArrowDown: () => mover(0, -passo),
      '+': () => atualizar({ zoom: estado.zoom + 0.2 }),
      '=': () => atualizar({ zoom: estado.zoom + 0.2 }),
      '-': () => atualizar({ zoom: estado.zoom - 0.2 }),
    };
    const acao = acoes[e.key];
    if (acao) {
      e.preventDefault();
      acao();
    }
  }

  async function aplicar() {
    if (!dimensoes) return;
    setAplicando(true);
    setErro(null);
    try {
      const recortada = await recortarParaWebp(fonte, { x: estado.cx - lado / 2, y: estado.cy - lado / 2, lado });
      aoConfirmar(recortada);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível recortar a imagem');
      setAplicando(false);
    }
  }

  return (
    <div className="space-y-4 p-4">
      <div>
        <h3 className="text-lg font-bold text-secundaria">Recortar foto {numero}</h3>
        <p className="text-sm text-texto-suave">
          Arraste a foto para escolher a parte que aparece e use o zoom para aproximar. O quadrado é exatamente o que a
          cliente vê no catálogo.
        </p>
      </div>

      <div
        ref={janela}
        role="application"
        aria-label="Área de recorte. Arraste ou use as setas para mover; + e - para o zoom."
        tabIndex={0}
        onPointerDown={aoPressionar}
        onPointerMove={aoArrastar}
        onPointerUp={() => (arraste.current = null)}
        onPointerCancel={() => (arraste.current = null)}
        onKeyDown={aoTeclar}
        className="relative mx-auto aspect-square w-full max-w-sm cursor-grab touch-none select-none overflow-hidden rounded-md bg-fundo-secao outline-none focus-visible:ring-4 focus-visible:ring-primaria/40 active:cursor-grabbing"
      >
        <img
          src={url}
          alt=""
          draggable={false}
          onLoad={(e) => {
            const { naturalWidth: largura, naturalHeight: altura } = e.currentTarget;
            setDimensoes({ largura, altura });
            setEstado({ cx: largura / 2, cy: altura / 2, zoom: 1 });
          }}
          className="pointer-events-none absolute left-0 top-0 max-w-none origin-top-left"
          style={
            dimensoes
              ? {
                  width: dimensoes.largura * escala,
                  height: dimensoes.altura * escala,
                  transform: `translate(${-(estado.cx - lado / 2) * escala}px, ${-(estado.cy - lado / 2) * escala}px)`,
                }
              : { visibility: 'hidden' }
          }
        />
        {/* Linhas de terço para ajudar a centralizar. */}
        <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3" aria-hidden>
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} className="border border-white/40" />
          ))}
        </div>
      </div>

      <label className="mx-auto flex max-w-sm items-center gap-3">
        <span className="sr-only">Zoom</span>
        <button
          type="button"
          aria-label="Afastar"
          onClick={() => atualizar({ zoom: estado.zoom - 0.25 })}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-fundo-secao"
        >
          <MagnifyingGlassMinus size={22} weight="bold" />
        </button>
        <input
          type="range"
          min={1}
          max={ZOOM_MAXIMO}
          step={0.01}
          value={estado.zoom}
          onChange={(e) => atualizar({ zoom: Number(e.target.value) })}
          className="h-11 flex-1 accent-primaria-escura"
        />
        <button
          type="button"
          aria-label="Aproximar"
          onClick={() => atualizar({ zoom: estado.zoom + 0.25 })}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-fundo-secao"
        >
          <MagnifyingGlassPlus size={22} weight="bold" />
        </button>
      </label>

      {erro && <Alerta tipo="erro">{erro}</Alerta>}
      <div className="flex gap-3">
        <Botao type="button" variante="secundario" larguraTotal onClick={aoCancelar} disabled={aplicando}>
          Cancelar
        </Botao>
        <Botao type="button" larguraTotal onClick={() => void aplicar()} carregando={aplicando} disabled={!dimensoes}>
          Aplicar recorte
        </Botao>
      </div>
    </div>
  );
}
