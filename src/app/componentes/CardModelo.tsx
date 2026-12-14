import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Image as IconeImagem } from '@phosphor-icons/react';
import { formatarCentavos } from '../../compartilhado/dinheiro';
import type { Modelo } from '../../compartilhado/tipos';
import { chavesImagensModelo, urlImagemModelo } from '../api';

export function ImagemModelo({ modelo, className = '' }: { modelo: Pick<Modelo, 'nome' | 'imagemKey'>; className?: string }) {
  const url = urlImagemModelo(modelo.imagemKey);
  if (!url) {
    return (
      <div className={`grid place-items-center bg-fundo-secao text-borda-campo ${className}`} aria-hidden>
        <IconeImagem size={48} weight="duotone" />
      </div>
    );
  }
  return <img src={url} alt={modelo.nome} loading="lazy" decoding="async" className={`object-cover ${className}`} />;
}

const INTERVALO_CARROSSEL_MS = 4000;
/** Depois que a cliente mexe no carrossel, espera um pouco antes de voltar a girar sozinho. */
const PAUSA_APOS_TOQUE_MS = 8000;

/**
 * Fotos do modelo em carrossel: desliza com o dedo e gira sozinho (a menos que o sistema peça
 * menos movimento). Com uma foto só, vira uma imagem comum. `controles` mostra bolinhas clicáveis;
 * sem eles (dentro de um link, como no card), as bolinhas são só indicadores.
 */
export function CarrosselModelo({
  modelo,
  className = '',
  controles = false,
  atrasoInicialMs = 0,
}: {
  modelo: Pick<Modelo, 'nome' | 'imagemKey' | 'imagensExtras'>;
  className?: string;
  controles?: boolean;
  atrasoInicialMs?: number;
}) {
  const chaves = chavesImagensModelo(modelo);
  if (chaves.length <= 1) return <ImagemModelo modelo={modelo} className={className} />;
  return (
    <Carrossel
      key={chaves.join('|')}
      nome={modelo.nome}
      urls={chaves.map((k) => urlImagemModelo(k)!)}
      className={className}
      controles={controles}
      atrasoInicialMs={atrasoInicialMs}
    />
  );
}

function Carrossel({
  nome,
  urls,
  className,
  controles,
  atrasoInicialMs,
}: {
  nome: string;
  urls: string[];
  className: string;
  controles: boolean;
  atrasoInicialMs: number;
}) {
  const trilho = useRef<HTMLDivElement>(null);
  const [indice, setIndice] = useState(0);
  const pausadoAte = useRef(0);
  const sobOPonteiro = useRef(false);

  function irPara(i: number) {
    const el = trilho.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  }

  function pausar() {
    pausadoAte.current = Date.now() + PAUSA_APOS_TOQUE_MS;
  }

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let intervalo: number | undefined;
    const inicio = window.setTimeout(() => {
      intervalo = window.setInterval(() => {
        const el = trilho.current;
        if (!el || document.hidden || sobOPonteiro.current || Date.now() < pausadoAte.current) return;
        const atual = Math.round(el.scrollLeft / el.clientWidth);
        irPara((atual + 1) % urls.length);
      }, INTERVALO_CARROSSEL_MS);
    }, atrasoInicialMs);
    return () => {
      window.clearTimeout(inicio);
      window.clearInterval(intervalo);
    };
  }, [urls.length, atrasoInicialMs]);

  return (
    <div
      className={`relative ${className}`}
      role={controles ? 'region' : undefined}
      aria-roledescription={controles ? 'carrossel' : undefined}
      aria-label={controles ? `Fotos de ${nome}` : undefined}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') sobOPonteiro.current = true;
      }}
      onPointerLeave={() => {
        sobOPonteiro.current = false;
      }}
      onTouchStart={pausar}
      onFocus={pausar}
    >
      <div
        ref={trilho}
        className="sem-barra flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndice(Math.round(el.scrollLeft / el.clientWidth));
        }}
      >
        {urls.map((url, i) => (
          <img
            key={url}
            src={url}
            alt={`${nome} — foto ${i + 1} de ${urls.length}`}
            loading={i === 0 ? undefined : 'lazy'}
            decoding="async"
            draggable={false}
            className="h-full w-full shrink-0 snap-center object-cover"
          />
        ))}
      </div>
      {/* Fundo escuro translúcido: as bolinhas aparecem sobre qualquer foto, até as laranja. */}
      <div className="pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-secundaria/45 px-1.5 py-0.5">
        {urls.map((url, i) =>
          controles ? (
            <button
              key={url}
              type="button"
              aria-label={`Ver foto ${i + 1} de ${urls.length}`}
              aria-current={i === indice}
              onClick={() => {
                pausar();
                irPara(i);
              }}
              className="pointer-events-auto grid h-6 min-w-6 place-items-center"
            >
              <span className={`block h-2 rounded-full transition-all ${i === indice ? 'w-5 bg-white' : 'w-2 bg-white/55'}`} />
            </button>
          ) : (
            <span
              key={url}
              aria-hidden
              className={`my-0.5 block h-1.5 rounded-full transition-all ${i === indice ? 'w-4 bg-white' : 'w-1.5 bg-white/55'}`}
            />
          ),
        )}
      </div>
    </div>
  );
}

export function CardModelo({ modelo, aPartirDe, indice = 0 }: { modelo: Modelo; aPartirDe: number | null; indice?: number }) {
  return (
    <Link
      to={`/modelo/${modelo.id}`}
      className="cartao group flex flex-col p-2 transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-elevado md:p-3"
    >
      <div className="relative overflow-hidden rounded-md">
        <CarrosselModelo
          modelo={modelo}
          // Desencontra os cards para as fotos não trocarem todas ao mesmo tempo.
          atrasoInicialMs={(indice % 4) * 700}
          className="aspect-square w-full transition-transform duration-300 group-hover:scale-[1.03]"
        />
        {!modelo.disponivel && (
          <span className="absolute left-2 top-2 rounded-pilula bg-destaque px-3 py-0.5 font-pincel text-lg text-secundaria">
            Esgotado
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col px-1 pb-1 pt-2">
        <h3 className="line-clamp-2 text-base md:text-lg">{modelo.nome}</h3>
        <p className="mt-auto pt-1 text-sm text-texto-suave">
          {aPartirDe !== null ? (
            <>
              a partir de <strong className="text-base text-primaria-escura">{formatarCentavos(aPartirDe)}</strong>
            </>
          ) : (
            'sob consulta'
          )}
        </p>
      </div>
    </Link>
  );
}

export function SkeletonCards({ quantidade = 6 }: { quantidade?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-6 xl:grid-cols-4" aria-hidden>
      {Array.from({ length: quantidade }, (_, i) => (
        <div key={i} className="cartao p-2 md:p-3">
          <div className="skeleton aspect-square w-full" />
          <div className="skeleton mt-3 h-4 w-3/4" />
          <div className="skeleton mt-2 h-4 w-1/2" />
        </div>
      ))}
    </div>
  );
}
