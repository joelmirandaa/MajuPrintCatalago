// Identidade visual: logo exibida no topo do catálogo.
import { Carregando, EstadoErro } from '../componentes/Estados';
import { LOGO_PADRAO } from '../util/marca';
import { EditorImagemMarca } from './EditorImagemMarca';
import { useMarcaAdmin } from './marcaAdmin';

/** Miniatura do topo do catálogo com a logo informada. */
function PreviaTopo({ logo }: { logo: string }) {
  return (
    <div className="flex h-16 items-center gap-3 rounded-md border border-borda bg-white px-4" aria-hidden>
      <img src={logo} alt="" width={56} height={56} className="h-11 w-11 object-contain lg:h-14 lg:w-14" />
      <span className="font-pincel text-2xl text-secundaria">catálogo</span>
    </div>
  );
}

export default function IdentidadeVisual() {
  const { dados, erro, carregando, recarregar, aoAtualizar } = useMarcaAdmin();

  if (carregando && !dados) return <Carregando />;
  if (erro || !dados) return <EstadoErro mensagem={erro ?? 'Erro'} aoTentarDeNovo={() => void recarregar()} />;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1>Identidade visual</h1>
      <EditorImagemMarca
        item="logo"
        titulo="Logo"
        ajuda="Aparece no topo do catálogo. Prefira uma imagem quadrada em PNG ou WebP com fundo transparente (até 2 MB)."
        padrao={LOGO_PADRAO}
        marca={dados}
        aoAtualizar={aoAtualizar}
        previa={(url) => <PreviaTopo logo={url} />}
      />
    </div>
  );
}
