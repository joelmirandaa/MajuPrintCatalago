// Mensagem do pedido e link wa.me (estrutura.md, seção 9).
import { formatarTelefone } from '../../compartilhado/telefone';
import { ROTULOS_PAGAMENTO, type FormaPagamento } from '../../compartilhado/tipos';
import { formatarCentavos } from '../utils/dinheiro';

export interface DadosMensagem {
  codigo: string;
  nome: string;
  telefone: string;
  endereco: string;
  pagamento: FormaPagamento;
  observacao?: string | null;
  subtotalCentavos: number;
  temAOrcar: boolean;
  itens: {
    modeloNome: string;
    tamanhoNome: string;
    papelNome: string;
    quantidade: number;
    precoUnitCentavos: number | null;
    subtotalCentavos: number | null;
    descricao?: string | null;
  }[];
}

export function montarMensagem(d: DadosMensagem): string {
  const linhas: string[] = [
    `*Novo pedido #${d.codigo}*`,
    '',
    `*Cliente:* ${d.nome}`,
    `*WhatsApp:* ${formatarTelefone(d.telefone)}`,
    `*Endereço:* ${d.endereco}`,
    '',
    '*Itens:*',
  ];
  d.itens.forEach((item, i) => {
    const valor =
      item.subtotalCentavos === null || item.precoUnitCentavos === null
        ? 'a orçar'
        : `${formatarCentavos(item.precoUnitCentavos)} cada = ${formatarCentavos(item.subtotalCentavos)}`;
    linhas.push(
      `${i + 1}) ${item.modeloNome} — ${item.tamanhoNome} — ${item.papelNome} — ${item.quantidade} un. — ${valor}`,
    );
    if (item.descricao) linhas.push(`   Obs.: ${item.descricao}`);
  });
  linhas.push('');
  linhas.push(`*Total:* ${formatarCentavos(d.subtotalCentavos)}${d.temAOrcar ? ' (+ itens a orçar)' : ''}`);
  linhas.push(`*Pagamento:* ${ROTULOS_PAGAMENTO[d.pagamento]}`);
  if (d.observacao) linhas.push(`*Observação:* ${d.observacao}`);
  return linhas.join('\n');
}

/** Sem número configurado, o link abre o WhatsApp para a cliente escolher o contato. */
export function montarLinkWhatsapp(numero: string, mensagem: string): string {
  const digitos = numero.replace(/\D/g, '');
  return `https://wa.me/${digitos}?text=${encodeURIComponent(mensagem)}`;
}
