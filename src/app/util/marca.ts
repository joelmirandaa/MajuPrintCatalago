// Identidade visual vinda do painel (logo, personagem e textos da campanha), com as imagens padrão do site
// como reserva. As URLs ficam guardadas no navegador para a logo/personagem antigas não piscarem
// enquanto o catálogo carrega.
import type { ConfigPublica } from '../../compartilhado/tipos';
import { useCatalogo } from '../loja/catalogo';

export const LOGO_PADRAO = '/logo.webp';
export const MASCOTE_PADRAO = '/mascote.webp';
export const TITULO_CAMPANHA_PADRAO = 'Personalizados feitos com carinho';
export const TEXTO_BOAS_VINDAS_PADRAO = 'Escolha seu modelo, envie sua foto e a gente imprime do seu jeito.';

const CHAVE = 'majuprint-marca';

interface MarcaLembrada {
  logoUrl: string | null;
  mascoteUrl: string | null;
}

function lerLembrada(): MarcaLembrada | null {
  try {
    const bruto = localStorage.getItem(CHAVE);
    return bruto ? (JSON.parse(bruto) as MarcaLembrada) : null;
  } catch {
    return null;
  }
}

export function lembrarMarca(config: Pick<ConfigPublica, 'logoUrl' | 'mascoteUrl'>) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify({ logoUrl: config.logoUrl, mascoteUrl: config.mascoteUrl }));
  } catch {
    /* navegação privada: segue sem guardar */
  }
}

/** URLs da logo e da personagem em uso (painel → último valor conhecido → padrão do site). */
export function useMarca() {
  const config = useCatalogo((s) => s.dados?.config);
  const origem = config ?? lerLembrada();
  return {
    logo: origem?.logoUrl ?? LOGO_PADRAO,
    mascote: origem?.mascoteUrl ?? MASCOTE_PADRAO,
  };
}
