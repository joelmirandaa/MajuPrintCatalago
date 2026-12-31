// Funções de acesso à API. Toda falha vira um ErroApi com mensagem amigável.
import type { EntradaLancamento, EntradaLogin, EntradaPedido, EntradaTrocaSenha, PrecosModelo } from '../compartilhado/esquemas';
import type { FinanceiroResposta, Lancamento } from '../compartilhado/financeiro';
import type {
  AdminSessao,
  CatalogoAdminResposta,
  CatalogoResposta,
  Categoria,
  ConfigCompleta,
  ItemMarca,
  ListaPedidosResposta,
  MarcaAdmin,
  Modelo,
  Papel,
  PedidoCompleto,
  PedidoCriadoResposta,
  SessaoResposta,
  StatusPedido,
  Tamanho,
  UploadResposta,
} from '../compartilhado/tipos';
import { obterTokenSessao, invalidarSessao } from './util/sessao';

export class ErroApi extends Error {
  constructor(
    mensagem: string,
    public readonly status: number,
    public readonly detalhes?: unknown,
  ) {
    super(mensagem);
  }
}

const MENSAGEM_REDE = 'Sem conexão com a internet. Confira sua rede e tente de novo.';

/** Códigos enviados pelo servidor quando a sessão do painel não permite seguir (middlewares/adminAuth.ts). */
const CODIGO_LOGIN = 'login_necessario';
const CODIGO_TROCA = 'troca_senha_obrigatoria';

function codigoErro(detalhes: unknown): string | undefined {
  return detalhes && typeof detalhes === 'object' && 'codigo' in detalhes ? String(detalhes.codigo) : undefined;
}

/** Sessão do painel ausente/vencida → tela de login; senha inicial ainda ativa → troca obrigatória. */
function redirecionarPainel(caminho: string, detalhes: unknown) {
  if (!caminho.startsWith('/api/admin/') || caminho.startsWith('/api/admin/auth/')) return;
  const codigo = codigoErro(detalhes);
  const aqui = window.location.pathname;
  if (codigo === CODIGO_LOGIN && aqui !== '/admin/entrar') {
    window.location.assign(`/admin/entrar?volta=${encodeURIComponent(aqui + window.location.search)}`);
  } else if (codigo === CODIGO_TROCA && aqui !== '/admin/trocar-senha') {
    window.location.assign('/admin/trocar-senha');
  }
}

async function requisitar<T>(caminho: string, opcoes: RequestInit = {}): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(caminho, {
      ...opcoes,
      headers: { ...(opcoes.body && typeof opcoes.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...opcoes.headers },
    });
  } catch {
    throw new ErroApi(MENSAGEM_REDE, 0);
  }
  const tipo = resposta.headers.get('Content-Type') ?? '';
  const corpo: unknown = tipo.includes('application/json') ? await resposta.json().catch(() => null) : null;
  if (!resposta.ok) {
    const dados = (corpo ?? {}) as { erro?: string; detalhes?: unknown };
    redirecionarPainel(caminho, dados.detalhes);
    throw new ErroApi(dados.erro ?? 'Ops, algo deu errado. Tenta de novo?', resposta.status, dados.detalhes);
  }
  return corpo as T;
}

const json = (corpo: unknown) => JSON.stringify(corpo);

// ---------- Público ----------

export const buscarCatalogo = () => requisitar<CatalogoResposta>('/api/catalogo');

export const criarSessao = (turnstileToken: string, tokenAnterior?: string) =>
  requisitar<SessaoResposta>('/api/sessao', { method: 'POST', body: json({ turnstileToken, tokenAnterior }) });

/** Executa uma chamada autenticada; se a sessão expirou no servidor, renova uma vez e repete. */
async function comSessao<T>(executar: (token: string) => Promise<T>): Promise<T> {
  try {
    return await executar(await obterTokenSessao());
  } catch (erro) {
    if (erro instanceof ErroApi && erro.status === 401) {
      invalidarSessao();
      return executar(await obterTokenSessao());
    }
    throw erro;
  }
}

export interface OpcoesUpload {
  arquivo: File;
  tipo: string;
  largura: number | null;
  altura: number | null;
  aoProgredir?: (fracao: number) => void;
  sinal?: AbortSignal;
}

function enviarComXhr(token: string, o: OpcoesUpload): Promise<UploadResposta> {
  return new Promise((resolver, rejeitar) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/uploads');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', o.tipo);
    xhr.setRequestHeader('X-Nome-Arquivo', encodeURIComponent(o.arquivo.name));
    if (o.largura) xhr.setRequestHeader('X-Largura', String(o.largura));
    if (o.altura) xhr.setRequestHeader('X-Altura', String(o.altura));
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) o.aoProgredir?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      let corpo: { erro?: string; uploadId?: string } = {};
      try {
        corpo = JSON.parse(xhr.responseText) as typeof corpo;
      } catch {
        /* resposta sem JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300 && corpo.uploadId) resolver({ uploadId: corpo.uploadId });
      else rejeitar(new ErroApi(corpo.erro ?? 'Não foi possível enviar a foto. Tenta de novo?', xhr.status));
    };
    xhr.onerror = () => rejeitar(new ErroApi(MENSAGEM_REDE, 0));
    xhr.onabort = () => rejeitar(new ErroApi('Envio cancelado', -1));
    o.sinal?.addEventListener('abort', () => xhr.abort());
    xhr.send(o.arquivo);
  });
}

export const enviarFoto = (o: OpcoesUpload) => comSessao((token) => enviarComXhr(token, o));

export const removerFoto = (uploadId: string) =>
  comSessao((token) =>
    requisitar<{ ok: true }>(`/api/uploads/${encodeURIComponent(uploadId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }),
  );

export const criarPedido = (pedido: EntradaPedido) =>
  comSessao((token) =>
    requisitar<PedidoCriadoResposta>('/api/pedidos', {
      method: 'POST',
      body: json(pedido),
      headers: { Authorization: `Bearer ${token}` },
    }),
  );

// ---------- Admin ----------

export const authAdmin = {
  entrar: (dados: EntradaLogin) => requisitar<AdminSessao>('/api/admin/auth/entrar', { method: 'POST', body: json(dados) }),
  sair: () => requisitar('/api/admin/auth/sair', { method: 'POST' }),
  trocarSenha: (dados: EntradaTrocaSenha) =>
    requisitar<AdminSessao>('/api/admin/auth/trocar-senha', { method: 'POST', body: json(dados) }),
};

export const admin = {
  eu: () => requisitar<AdminSessao>('/api/admin/eu'),
  pedidos: (status: StatusPedido | '', pagina: number) =>
    requisitar<ListaPedidosResposta>(`/api/admin/pedidos?status=${status}&pagina=${pagina}`),
  contagem: () => requisitar<Partial<Record<StatusPedido, number>>>('/api/admin/pedidos/contagem'),
  pedido: (codigo: string) => requisitar<PedidoCompleto>(`/api/admin/pedidos/${encodeURIComponent(codigo)}`),
  mudarStatus: (codigo: string, status: StatusPedido) =>
    requisitar<PedidoCompleto>(`/api/admin/pedidos/${encodeURIComponent(codigo)}`, {
      method: 'PATCH',
      body: json({ status }),
    }),
  financeiro: (mes: string) => requisitar<FinanceiroResposta>(`/api/admin/financeiro?mes=${encodeURIComponent(mes)}`),
  lancar: (dados: EntradaLancamento) =>
    requisitar<Lancamento>('/api/admin/financeiro/lancamentos', { method: 'POST', body: json(dados) }),
  apagarLancamento: (id: number) => requisitar(`/api/admin/financeiro/lancamentos/${id}`, { method: 'DELETE' }),
  urlFoto: (id: number, inline = false) => `/api/admin/fotos/${id}${inline ? '?inline=1' : ''}`,

  catalogo: () => requisitar<CatalogoAdminResposta>('/api/admin/catalogo'),

  salvarCategoria: (dados: Omit<Categoria, 'id'>, id?: number) =>
    requisitar<Categoria>(id ? `/api/admin/categorias/${id}` : '/api/admin/categorias', {
      method: id ? 'PUT' : 'POST',
      body: json(dados),
    }),
  apagarCategoria: (id: number) => requisitar(`/api/admin/categorias/${id}`, { method: 'DELETE' }),

  salvarModelo: (dados: Omit<Modelo, 'id' | 'imagemKey' | 'imagensExtras'>, id?: number) =>
    requisitar<Modelo>(id ? `/api/admin/modelos/${id}` : '/api/admin/modelos', {
      method: id ? 'PUT' : 'POST',
      body: json(dados),
    }),
  /** Acrescenta uma foto ao final do carrossel do modelo. */
  adicionarImagemModelo: (id: number, imagem: Blob) =>
    requisitar<Modelo>(`/api/admin/modelos/${id}/imagens`, {
      method: 'POST',
      body: imagem,
      headers: { 'Content-Type': 'image/webp' },
    }),
  /** Define a ordem das fotos (a primeira é a capa); as que ficarem de fora são apagadas. */
  ordenarImagensModelo: (id: number, chaves: string[]) =>
    requisitar<Modelo>(`/api/admin/modelos/${id}/imagens`, { method: 'PUT', body: json({ chaves }) }),
  ordenarModelos: (ids: number[]) =>
    requisitar('/api/admin/modelos/ordem', { method: 'PUT', body: json({ ids }) }),
  apagarModelo: (id: number) => requisitar(`/api/admin/modelos/${id}`, { method: 'DELETE' }),
  duplicarModelo: (id: number) => requisitar<Modelo>(`/api/admin/modelos/${id}/duplicar`, { method: 'POST' }),

  salvarTamanho: (dados: Omit<Tamanho, 'id' | 'nome'>, id?: number) =>
    requisitar<Tamanho>(id ? `/api/admin/tamanhos/${id}` : '/api/admin/tamanhos', {
      method: id ? 'PUT' : 'POST',
      body: json(dados),
    }),
  apagarTamanho: (id: number) => requisitar(`/api/admin/tamanhos/${id}`, { method: 'DELETE' }),

  salvarPapel: (dados: Omit<Papel, 'id'>, id?: number) =>
    requisitar<Papel>(id ? `/api/admin/papeis/${id}` : '/api/admin/papeis', {
      method: id ? 'PUT' : 'POST',
      body: json(dados),
    }),
  apagarPapel: (id: number) => requisitar(`/api/admin/papeis/${id}`, { method: 'DELETE' }),

  /** Preços do modelo: um valor por tamanho, válido para todos os papéis marcados. */
  salvarPrecosModelo: (id: number, dados: PrecosModelo) =>
    requisitar(`/api/admin/modelos/${id}/precos`, { method: 'PUT', body: json(dados) }),

  config: () => requisitar<ConfigCompleta>('/api/admin/config'),
  salvarConfig: (dados: ConfigCompleta) =>
    requisitar<ConfigCompleta>('/api/admin/config', { method: 'PUT', body: json(dados) }),

  marca: () => requisitar<MarcaAdmin>('/api/admin/marca'),
  publicarMarca: (item: ItemMarca, imagem: Blob) =>
    requisitar<MarcaAdmin>(`/api/admin/marca/${item}`, {
      method: 'PUT',
      body: imagem,
      headers: { 'Content-Type': imagem.type },
    }),
  restaurarMarca: (item: ItemMarca) => requisitar<MarcaAdmin>(`/api/admin/marca/${item}/restaurar`, { method: 'POST' }),
  usarMarcaPadrao: (item: ItemMarca) => requisitar<MarcaAdmin>(`/api/admin/marca/${item}`, { method: 'DELETE' }),
};

export function urlImagemModelo(imagemKey: string | null): string | null {
  return imagemKey ? `/img/${imagemKey}` : null;
}

/** Chaves de todas as fotos do modelo, capa primeiro. */
export function chavesImagensModelo(modelo: Pick<Modelo, 'imagemKey' | 'imagensExtras'>): string[] {
  return [modelo.imagemKey, ...(modelo.imagensExtras ?? [])].filter((k): k is string => !!k);
}
