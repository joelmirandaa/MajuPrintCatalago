// Tipos compartilhados entre o front-end e o Worker.
import type { Lancamento } from './financeiro';

export type StatusPedido = 'novo' | 'confirmado' | 'producao' | 'entregue' | 'cancelado';
export type FormaPagamento = 'pix' | 'cartao';

/** Como cada forma de pagamento aparece para a cliente, no painel e na mensagem do WhatsApp. */
export const ROTULOS_PAGAMENTO: Record<FormaPagamento, string> = { pix: 'Pix/dinheiro', cartao: 'Cartão' };

/** Fotos por modelo: a capa (imagemKey) + até 2 extras, exibidas em carrossel. */
export const MAX_IMAGENS_MODELO = 3;
export type TipoItem = 'catalogo' | 'personalizado';
export type FuncaoFoto = 'cliente' | 'referencia';

export interface Categoria {
  id: number;
  nome: string;
  ordem: number;
  ativo: boolean;
}

export interface Modelo {
  id: number;
  categoriaId: number | null;
  nome: string;
  descricao: string | null;
  /** Capa do modelo (primeira foto do carrossel). */
  imagemKey: string | null;
  /** Demais fotos, em ordem; no máximo MAX_IMAGENS_MODELO - 1. */
  imagensExtras: string[];
  disponivel: boolean;
  ativo: boolean;
  ordem: number;
}

export interface Tamanho {
  id: number;
  nome: string;
  larguraCm: number | null;
  alturaCm: number | null;
  ordem: number;
  ativo: boolean;
}

export interface Papel {
  id: number;
  nome: string;
  ordem: number;
  ativo: boolean;
}

/** Preço de um modelo em um tamanho × papel (a coluna no banco aceita NULL, mas não há mais preço base). */
export interface Preco {
  modeloId: number | null;
  tamanhoId: number;
  papelId: number;
  valorCentavos: number;
}

export interface ConfigPublica {
  nomeLoja: string;
  /** Título da campanha exibido ao lado da personagem (editável em Campanha, no painel). */
  campanhaTitulo: string;
  textoBoasVindas: string;
  avisoQualidade: string;
  /** Número que recebe os pedidos (55 + DDD + celular), também exibido no rodapé. Vazio se não configurado. */
  whatsappNumero: string;
  /** URLs das imagens da marca enviadas pelo painel; null = imagem padrão do site. */
  logoUrl: string | null;
  mascoteUrl: string | null;
}

export interface CatalogoResposta {
  categorias: Categoria[];
  modelos: Modelo[];
  tamanhos: Tamanho[];
  papeis: Papel[];
  precos: Preco[];
  config: ConfigPublica;
  turnstileSiteKey: string;
}

export interface SessaoResposta {
  token: string;
  expiraEm: number;
}

export interface UploadResposta {
  uploadId: string;
}

export interface PedidoCriadoResposta {
  codigo: string;
  linkWhatsapp: string;
}

// ---------- Admin ----------

export interface PedidoResumo {
  codigo: string;
  nome: string;
  status: StatusPedido;
  subtotalCentavos: number;
  temPersonalizado: boolean;
  criadoEm: number;
}

export interface ListaPedidosResposta {
  pedidos: PedidoResumo[];
  pagina: number;
  temMais: boolean;
}

export interface FotoPedido {
  id: number;
  itemId: number;
  funcao: FuncaoFoto;
  nomeOriginal: string | null;
  tipoMime: string | null;
  bytes: number | null;
  largura: number | null;
  altura: number | null;
}

export interface ItemPedido {
  id: number;
  tipo: TipoItem;
  modeloId: number | null;
  modeloNome: string;
  tamanhoNome: string;
  papelNome: string;
  quantidade: number;
  precoUnitCentavos: number | null;
  subtotalCentavos: number | null;
  descricao: string | null;
  fotos: FotoPedido[];
}

export interface PedidoCompleto {
  codigo: string;
  nome: string;
  telefone: string;
  endereco: string;
  pagamento: FormaPagamento;
  observacao: string | null;
  subtotalCentavos: number;
  temPersonalizado: boolean;
  status: StatusPedido;
  criadoEm: number;
  atualizadoEm: number;
  entregueEm: number | null;
  apagarEm: number | null;
  itens: ItemPedido[];
  /** Recebimento registrado no financeiro (entrada com o código do pedido), se houver. */
  recebimento: Lancamento | null;
}

export interface ConfigCompleta {
  nome_loja: string;
  whatsapp_numero: string;
  campanha_titulo: string;
  texto_boas_vindas: string;
  aviso_qualidade: string;
}

/** Sessão do painel (GET /api/admin/eu e respostas de login). */
export interface AdminSessao {
  usuario: string;
  /** true enquanto a senha inicial não foi trocada: o painel só libera a troca de senha. */
  precisaTrocarSenha: boolean;
}

/** Imagens da marca editáveis no painel. */
export type ItemMarca = 'logo' | 'mascote';

export interface ImagemMarca {
  /** URL da imagem publicada; null = imagem padrão do site. */
  atual: string | null;
  /** URL da versão substituída mais recente (para restaurar); null = nenhuma. */
  anterior: string | null;
}

export type MarcaAdmin = Record<ItemMarca, ImagemMarca>;

export interface CatalogoAdminResposta {
  categorias: Categoria[];
  modelos: Modelo[];
  tamanhos: Tamanho[];
  papeis: Papel[];
  precos: Preco[];
}
