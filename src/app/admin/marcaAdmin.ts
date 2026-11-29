// Carregamento da marca no painel e reflexo imediato das mudanças no catálogo aberto neste navegador.
import type { MarcaAdmin } from '../../compartilhado/tipos';
import { admin } from '../api';
import { useCatalogo } from '../loja/catalogo';
import { lembrarMarca } from '../util/marca';
import { useCarregar } from '../util/useCarregar';

/** Recarrega o catálogo já aberto (se houver) para mostrar o que acabou de ser salvo no painel. */
export function atualizarCatalogoAberto() {
  if (useCatalogo.getState().dados) void useCatalogo.getState().carregar(true);
}

export function useMarcaAdmin() {
  const carga = useCarregar(() => admin.marca(), []);
  const aoAtualizar = (marca: MarcaAdmin) => {
    carga.setDados(marca);
    lembrarMarca({ logoUrl: marca.logo.atual, mascoteUrl: marca.mascote.atual });
    atualizarCatalogoAberto();
  };
  return { ...carga, aoAtualizar };
}
