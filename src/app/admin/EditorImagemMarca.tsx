// Editor de uma imagem da marca (logo ou personagem): escolher → ver a prévia → publicar,
// além de "Restaurar anterior" e "Usar padrão". Usado em Identidade visual e Campanha.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowCounterClockwise, CheckCircle, ImageSquare, UploadSimple, X } from '@phosphor-icons/react';
import type { ItemMarca, MarcaAdmin } from '../../compartilhado/tipos';
import { admin } from '../api';
import { Alerta } from '../componentes/Alerta';
import { Botao } from '../componentes/Botao';
import { comprimirParaWebp, formatarBytes } from '../util/imagem';

type Mensagem = { tipo: 'sucesso' | 'erro'; texto: string } | null;

const BYTES_MAXIMO = 2 * 1024 * 1024;

/**
 * Converte para WebP (mantém a transparência) com no máximo 1200 px de lado.
 * Se o navegador não gerar WebP, usa o próprio PNG/WebP quando estiver dentro do limite.
 */
async function prepararImagem(arquivo: File): Promise<Blob> {
  try {
    const webp = await comprimirParaWebp(arquivo, 1200, 0.9);
    if (webp.size <= BYTES_MAXIMO) return webp;
  } catch {
    /* tenta o arquivo original abaixo */
  }
  if ((arquivo.type === 'image/png' || arquivo.type === 'image/webp') && arquivo.size <= BYTES_MAXIMO) return arquivo;
  throw new Error('Não foi possível usar esta imagem. Envie um PNG, WebP ou JPG de até 2 MB.');
}

function Miniatura({ src, legenda, destaque = false }: { src: string; legenda: string; destaque?: boolean }) {
  return (
    <figure className="flex flex-col items-center gap-1">
      <div
        className={`grid h-28 w-28 place-items-center rounded-md border-2 p-2 ${
          destaque ? 'border-primaria-escura bg-white' : 'border-borda bg-fundo-secao'
        }`}
      >
        <img src={src} alt="" className="max-h-full max-w-full object-contain" />
      </div>
      <figcaption className={`text-sm ${destaque ? 'font-bold text-secundaria' : 'text-texto-suave'}`}>{legenda}</figcaption>
    </figure>
  );
}

export function EditorImagemMarca({
  item,
  titulo,
  ajuda,
  padrao,
  marca,
  aoAtualizar,
  aoMudarPendente,
  previa,
}: {
  item: ItemMarca;
  titulo: string;
  ajuda: string;
  /** Imagem padrão do site, usada quando nada foi enviado pelo painel. */
  padrao: string;
  marca: MarcaAdmin;
  aoAtualizar: (m: MarcaAdmin) => void;
  /** Avisa a página sobre a imagem escolhida e ainda não publicada (null = nenhuma). */
  aoMudarPendente?: (url: string | null) => void;
  /** Desenha "como vai ficar no site" com a imagem informada. */
  previa?: (url: string) => ReactNode;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [pendente, setPendente] = useState<{ blob: Blob; url: string } | null>(null);
  const [ocupado, setOcupado] = useState<'preparar' | 'publicar' | 'restaurar' | 'padrao' | null>(null);
  const [mensagem, setMensagem] = useState<Mensagem>(null);
  const { atual, anterior } = marca[item];
  const nome = titulo.toLowerCase();

  function trocarPendente(novo: { blob: Blob; url: string } | null) {
    setPendente((velho) => {
      if (velho) URL.revokeObjectURL(velho.url);
      return novo;
    });
    aoMudarPendente?.(novo?.url ?? null);
  }

  // Libera a prévia ao sair da página.
  useEffect(() => () => trocarPendente(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  async function escolher(arquivo: File) {
    setOcupado('preparar');
    setMensagem(null);
    try {
      const blob = await prepararImagem(arquivo);
      trocarPendente({ blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Não foi possível ler a imagem' });
    } finally {
      setOcupado(null);
    }
  }

  async function executar(acao: NonNullable<typeof ocupado>, chamada: () => Promise<MarcaAdmin>, sucesso: string) {
    setOcupado(acao);
    setMensagem(null);
    try {
      aoAtualizar(await chamada());
      trocarPendente(null);
      setMensagem({ tipo: 'sucesso', texto: sucesso });
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Erro ao salvar' });
    } finally {
      setOcupado(null);
    }
  }

  return (
    <section className="cartao space-y-4 p-4 md:p-6" aria-labelledby={`titulo-${item}`}>
      <div>
        <h2 id={`titulo-${item}`} className="text-xl">
          {titulo}
        </h2>
        <p className="text-sm text-texto-suave">{ajuda}</p>
      </div>

      <div className="flex flex-wrap gap-4">
        {pendente && <Miniatura src={pendente.url} legenda="Nova (prévia)" destaque />}
        <Miniatura src={atual ?? padrao} legenda={atual ? 'No site agora' : 'No site agora (padrão)'} destaque={!pendente} />
        {anterior && !pendente && <Miniatura src={anterior} legenda="Anterior" />}
      </div>

      {previa && (
        <div className="space-y-1">
          <p className="text-sm font-bold text-secundaria">
            {pendente ? 'Como vai ficar no site (ainda não publicado)' : 'Como está no site'}
          </p>
          {previa(pendente?.url ?? atual ?? padrao)}
        </div>
      )}

      <input
        ref={entrada}
        type="file"
        accept="image/png,image/webp,image/jpeg"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const arquivo = e.target.files?.[0];
          e.target.value = '';
          if (arquivo) void escolher(arquivo);
        }}
      />

      {mensagem && <Alerta tipo={mensagem.tipo}>{mensagem.texto}</Alerta>}

      {pendente ? (
        <div className="space-y-2">
          <p className="text-sm text-texto-suave">
            Confira a prévia ({formatarBytes(pendente.blob.size)}). A imagem só aparece no site depois de publicar.
          </p>
          <div className="flex flex-wrap gap-2">
            <Botao
              tamanho="pequeno"
              icone={<CheckCircle size={20} weight="bold" aria-hidden />}
              carregando={ocupado === 'publicar'}
              textoCarregando="Publicando..."
              disabled={ocupado !== null}
              onClick={() =>
                void executar('publicar', () => admin.publicarMarca(item, pendente.blob), `Nova ${nome} publicada no site!`)
              }
            >
              Publicar
            </Botao>
            <Botao
              tamanho="pequeno"
              variante="secundario"
              icone={<UploadSimple size={20} weight="bold" aria-hidden />}
              disabled={ocupado !== null}
              onClick={() => entrada.current?.click()}
            >
              Escolher outra
            </Botao>
            <Botao
              tamanho="pequeno"
              variante="fantasma"
              icone={<X size={20} weight="bold" aria-hidden />}
              disabled={ocupado !== null}
              onClick={() => trocarPendente(null)}
            >
              Cancelar
            </Botao>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Botao
            tamanho="pequeno"
            icone={<UploadSimple size={20} weight="bold" aria-hidden />}
            carregando={ocupado === 'preparar'}
            textoCarregando="Preparando..."
            disabled={ocupado !== null}
            onClick={() => entrada.current?.click()}
          >
            Enviar nova imagem
          </Botao>
          {anterior && (
            <Botao
              tamanho="pequeno"
              variante="secundario"
              icone={<ArrowCounterClockwise size={20} weight="bold" aria-hidden />}
              carregando={ocupado === 'restaurar'}
              textoCarregando="Restaurando..."
              disabled={ocupado !== null}
              onClick={() => void executar('restaurar', () => admin.restaurarMarca(item), 'Imagem anterior restaurada.')}
            >
              Restaurar anterior
            </Botao>
          )}
          {atual && (
            <Botao
              tamanho="pequeno"
              variante="fantasma"
              icone={<ImageSquare size={20} weight="bold" aria-hidden />}
              carregando={ocupado === 'padrao'}
              textoCarregando="Salvando..."
              disabled={ocupado !== null}
              onClick={() => {
                if (!window.confirm(`Voltar a usar a ${nome} padrão do site? Você poderá restaurar a atual depois.`)) return;
                void executar('padrao', () => admin.usarMarcaPadrao(item), 'Imagem padrão em uso.');
              }}
            >
              Usar padrão
            </Botao>
          )}
        </div>
      )}
    </section>
  );
}
