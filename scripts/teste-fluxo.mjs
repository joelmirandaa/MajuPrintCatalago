// Teste de ponta a ponta da API contra o servidor local (npm run dev).
// Uso: node scripts/teste-fluxo.mjs [http://localhost:5173]
// Requer .dev.vars com as chaves de TESTE do Turnstile e uma conta do painel já com senha definitiva,
// informada por variáveis de ambiente (nunca escreva a senha aqui):
//   ADMIN_USUARIO=... ADMIN_SENHA=... node scripts/teste-fluxo.mjs
import { readFileSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://localhost:5173';
const ORIGEM = new URL(BASE).origin;
/** Cookie da sessão do painel, preenchido pelo login. */
let cookieAdmin = '';
let falhas = 0;

function verificar(condicao, descricao, extra) {
  if (condicao) console.log(`  ✓ ${descricao}`);
  else {
    falhas++;
    console.log(`  ✗ ${descricao}`, extra ?? '');
  }
}

async function api(caminho, opcoes = {}) {
  if (caminho.startsWith('/api/admin')) {
    // Como o navegador: envia a origem do site e o cookie da sessão.
    opcoes = { ...opcoes, headers: { Origin: ORIGEM, ...(cookieAdmin ? { Cookie: cookieAdmin } : {}), ...opcoes.headers } };
  }
  const r = await fetch(BASE + caminho, opcoes);
  const definido = r.headers.getSetCookie().find((c) => c.startsWith('__Host-maju_admin='));
  if (definido) cookieAdmin = definido.split(';')[0];
  const tipo = r.headers.get('content-type') ?? '';
  return { status: r.status, corpo: tipo.includes('json') ? await r.json() : await r.arrayBuffer(), cabecalhos: r.headers };
}

const json = (corpo, token) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(corpo),
});

const foto = readFileSync(new URL('../public/logo.webp', import.meta.url));

async function enviarFoto(token, nome = 'minha foto.webp') {
  return api('/api/uploads', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'image/webp',
      'X-Nome-Arquivo': encodeURIComponent(nome),
      'X-Largura': '512',
      'X-Altura': '512',
    },
    body: foto,
  });
}

console.log('Catálogo');
const cat = await api('/api/catalogo');
verificar(cat.status === 200 && cat.corpo.modelos.length > 0, 'GET /api/catalogo retorna modelos');
const modelo = cat.corpo.modelos.find((m) => m.disponivel);
const esgotado = cat.corpo.modelos.find((m) => !m.disponivel);
const [t1] = cat.corpo.tamanhos;
const [p1] = cat.corpo.papeis;

console.log('Sessão');
const semSessao = await enviarFoto('invalido');
verificar(semSessao.status === 401, 'upload sem sessão é recusado (401)');
const s = await api('/api/sessao', json({ turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' }));
verificar(s.status === 200 && s.corpo.token, 'POST /api/sessao emite token');
const token = s.corpo.token;
const renovada = await api('/api/sessao', json({ turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX', tokenAnterior: token }));
const sid = (t) => JSON.parse(Buffer.from(t.split('.')[0], 'base64url').toString()).sid;
verificar(renovada.status === 200 && sid(renovada.corpo.token) === sid(token), 'renovação mantém o mesmo ID de sessão');

console.log('Uploads');
const tipoErrado = await api('/api/uploads', {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/pdf' },
  body: foto,
});
verificar(tipoErrado.status === 415, 'formato não aceito é recusado (415)');
const u1 = await enviarFoto(token);
const u2 = await enviarFoto(token, 'eu.webp');
const u3 = await enviarFoto(token, 'referencia.webp');
const u4 = await enviarFoto(token, 'desisti.webp');
const u5 = await enviarFoto(token, 'sob-medida.webp');
verificar([u1, u2, u3, u4, u5].every((u) => u.status === 201 && u.corpo.uploadId), 'cinco fotos enviadas (201)');
const del = await api(`/api/uploads/${u4.corpo.uploadId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
verificar(del.status === 200, 'DELETE /api/uploads/:id remove foto');

const outra = await api('/api/sessao', json({ turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' }));

console.log('Pedido');
const cliente = { nome: 'Cliente Teste', telefone: '(91) 91234-5678', endereco: 'Rua de Teste, 1', pagamento: 'pix' };
const itemCatalogo = { tipo: 'catalogo', modeloId: modelo.id, tamanhoId: t1.id, papelId: p1.id, quantidade: 3, uploadId: u1.corpo.uploadId };
const itemPers = {
  tipo: 'personalizado',
  opcaoModelo: 'referencia',
  tamanhoId: t1.id,
  papelId: p1.id,
  quantidade: 1,
  uploadIdCliente: u2.corpo.uploadId,
  uploadIdReferencia: u3.corpo.uploadId,
  descricao: 'fundo rosa',
};
// Personalizado "Apenas minha foto", com tamanho em cm.
const itemSobMedida = {
  tipo: 'personalizado',
  opcaoModelo: 'apenas_foto',
  larguraCm: 15,
  alturaCm: 20.5,
  papelId: p1.id,
  quantidade: 2,
  uploadIdCliente: u5.corpo.uploadId,
};
const medidaInvalida = await api('/api/pedidos', json({ cliente, itens: [{ ...itemSobMedida, larguraCm: -1 }] }, token));
verificar(medidaInvalida.status === 400, 'medida negativa é recusada (400)');
const semMedidas = await api('/api/pedidos', json({ cliente, itens: [{ ...itemSobMedida, alturaCm: undefined }] }, token));
verificar(semMedidas.status === 400, 'tamanho personalizado sem altura é recusado (400)');
for (const [l, a] of [[21.1, 20], [20, 29.8], [29.7, 21]]) {
  const r = await api('/api/pedidos', json({ cliente, itens: [{ ...itemSobMedida, larguraCm: l, alturaCm: a }] }, token));
  verificar(r.status === 400, `${l} × ${a} cm excede 21 × 29,7 cm e é recusado (400)`);
}
const semOpcao = await api('/api/pedidos', json({ cliente, itens: [{ ...itemSobMedida, opcaoModelo: undefined }] }, token));
verificar(semOpcao.status === 400, 'personalizado sem a opção de modelo é recusado (400)');
const refSemImagem = await api('/api/pedidos', json({ cliente, itens: [{ ...itemSobMedida, opcaoModelo: 'referencia' }] }, token));
verificar(refSemImagem.status === 400, '"Enviar modelo de referência" sem a imagem é recusado (400)');
const deOutraSessao = await api('/api/pedidos', json({ cliente, itens: [itemCatalogo] }, outra.corpo.token));
verificar(deOutraSessao.status === 409, 'foto de outra sessão é recusada (409)');
const comEsgotado = await api('/api/pedidos', json({ cliente, itens: [{ ...itemCatalogo, modeloId: esgotado?.id ?? 99999 }] }, token));
verificar(comEsgotado.status === 409, 'modelo esgotado é recusado (409)');
const invalido = await api('/api/pedidos', json({ cliente: { ...cliente, telefone: '12' }, itens: [itemCatalogo] }, token));
verificar(invalido.status === 400, 'telefone inválido é recusado (400)');
for (const [telefone, motivo] of [['(91) 3333-4444', 'fixo/sem o 9'], ['(91) 9918-4188', 'incompleto'], ['(00) 99184-1888', 'DDD inválido']]) {
  const r = await api('/api/pedidos', json({ cliente: { ...cliente, telefone }, itens: [itemCatalogo] }, token));
  verificar(r.status === 400, `telefone ${motivo} é recusado (400)`);
}

const ped = await api('/api/pedidos', json({ cliente, itens: [itemCatalogo, itemPers, itemSobMedida] }, token));
verificar(ped.status === 201 && /^[A-Z0-9]{4}-[A-Z0-9]{3}$/.test(ped.corpo.codigo), 'POST /api/pedidos cria pedido', ped.corpo);
const codigo = ped.corpo.codigo;
const mensagem = decodeURIComponent(ped.corpo.linkWhatsapp.split('?text=')[1] ?? '');
verificar(mensagem.includes(`#${codigo}`), 'link do WhatsApp contém o código do pedido');
verificar(!/https?:\/\//.test(mensagem), 'mensagem do WhatsApp não leva link para o painel/fotos');
verificar(mensagem.includes('a orçar'), 'item personalizado aparece como "a orçar"');
verificar(mensagem.includes('Tamanho personalizado: 15 × 20,5 cm'), 'mensagem do WhatsApp traz as medidas em cm');
const repetido = await api('/api/pedidos', json({ cliente, itens: [itemCatalogo] }, token));
verificar(repetido.status === 409, 'fotos já usadas não podem ser reaproveitadas (409)');

console.log('Admin — login');
const semLogin = await api('/api/admin/pedidos?status=novo');
verificar(semLogin.status === 401, 'painel sem login é recusado (401)');
if (!process.env.ADMIN_USUARIO || !process.env.ADMIN_SENHA) {
  console.log('  ✗ defina ADMIN_USUARIO e ADMIN_SENHA para testar o painel');
  process.exit(1);
}
const login = await api('/api/admin/auth/entrar', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ usuario: process.env.ADMIN_USUARIO, senha: process.env.ADMIN_SENHA }),
});
verificar(login.status === 200 && login.corpo.precisaTrocarSenha === false && cookieAdmin, 'login no painel', login.corpo);

console.log('Admin');
const lista = await api('/api/admin/pedidos?status=novo');
verificar(lista.status === 200 && lista.corpo.pedidos.some((p) => p.codigo === codigo), 'pedido aparece na lista de novos');
const det = await api(`/api/admin/pedidos/${codigo}`);
const precoEsperado = cat.corpo.precos.find((p) => p.modeloId === modelo.id && p.tamanhoId === t1.id && p.papelId === p1.id);
verificar(det.corpo.subtotalCentavos === precoEsperado.valorCentavos * 3, 'subtotal recalculado no servidor');
verificar(det.corpo.itens.length === 3 && det.corpo.itens[1].fotos.length === 2, 'itens e fotos gravados');
const sobMedida = det.corpo.itens[2];
verificar(
  sobMedida?.tamanhoNome === 'Tamanho personalizado: 15 × 20,5 cm' &&
    sobMedida.modeloNome === 'Personalizado — apenas a foto da cliente' &&
    det.corpo.itens[1].modeloNome === 'Personalizado — com modelo de referência' &&
    sobMedida.subtotalCentavos === null &&
    sobMedida.fotos.length === 1,
  'painel mostra a opção de modelo, as medidas em cm e "a orçar"',
  sobMedida,
);
const fotoId = det.corpo.itens[0].fotos[0].id;
const baixada = await api(`/api/admin/fotos/${fotoId}`);
verificar(
  baixada.status === 200 && Buffer.from(baixada.corpo).equals(foto),
  'foto baixada é idêntica ao original (sem compressão)',
);
verificar((baixada.cabecalhos.get('content-disposition') ?? '').includes(codigo), 'Content-Disposition com código do pedido');

const entregue = await api(`/api/admin/pedidos/${codigo}`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ status: 'entregue' }),
});
verificar(entregue.corpo.apagarEm > Date.now() + 23 * 3600e3, 'marcar entregue agenda apagar_em para +24 h');
const voltou = await api(`/api/admin/pedidos/${codigo}`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ status: 'producao' }),
});
verificar(voltou.corpo.apagarEm === null, 'voltar para produção limpa apagar_em');

const cfg = await api('/api/admin/config');
verificar(cfg.status === 200 && 'whatsapp_numero' in cfg.corpo, 'GET /api/admin/config');
const imgPublica = await api('/img/catalogo/nao-existe.webp');
verificar(imgPublica.status === 404, 'imagem inexistente retorna 404');
const pedidoPorImg = await api('/img/pedidos/x.webp');
verificar(pedidoPorImg.status === 404, 'fotos de clientes não são servidas pela rota pública');

console.log('Admin — catálogo');
const enviarJson = (metodo, caminho, corpo) =>
  api(caminho, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
const novo = await enviarJson('POST', '/api/admin/modelos', {
  categoriaId: null, nome: 'Modelo de teste', descricao: null, disponivel: true, ativo: false, ordem: 99,
});
verificar(novo.status === 201 && novo.corpo.id, 'cria modelo');
const enviarFotoModelo = () =>
  api(`/api/admin/modelos/${novo.corpo.id}/imagens`, { method: 'POST', headers: { 'Content-Type': 'image/webp' }, body: foto });
const img = await enviarFotoModelo();
verificar(img.status === 200 && img.corpo.imagemKey?.startsWith('catalogo/'), 'envia imagem do modelo para catalogo/');
const img2 = await enviarFotoModelo();
const img3 = await enviarFotoModelo();
verificar(img3.status === 200 && img3.corpo.imagensExtras?.length === 2, 'aceita até 3 fotos por modelo (capa + 2)');
verificar((await enviarFotoModelo()).status === 409, 'recusa a 4ª foto do modelo');
const [extra1, extra2] = img3.corpo.imagensExtras;
const reordenado = await enviarJson('PUT', `/api/admin/modelos/${novo.corpo.id}/imagens`, { chaves: [extra2, img.corpo.imagemKey] });
verificar(
  reordenado.status === 200 && reordenado.corpo.imagemKey === extra2 && reordenado.corpo.imagensExtras.length === 1,
  'reordena as fotos e define a capa',
);
verificar((await api(`/img/${extra1}`)).status === 404, 'foto retirada do modelo é apagada do R2');
verificar(
  (await enviarJson('PUT', `/api/admin/modelos/${novo.corpo.id}/imagens`, { chaves: ['catalogo/00000000-0000-0000-0000-000000000000.webp'] })).status === 400,
  'recusa chave de foto que não é do modelo',
);
void img2;
const servida = await api(`/img/${img.corpo.imagemKey}`);
verificar(
  servida.status === 200 && (servida.cabecalhos.get('cache-control') ?? '').includes('immutable'),
  'imagem do catálogo servida com cache longo',
);
const adminCat = await api('/api/admin/catalogo');
const precosAtuais = adminCat.corpo.precos;
const [t2] = adminCat.corpo.tamanhos.filter((t) => t.id !== t1.id);
const [p2] = adminCat.corpo.papeis.filter((p) => p.id !== p1.id);
const putPrecos = await enviarJson('PUT', `/api/admin/modelos/${novo.corpo.id}/precos`, {
  tamanhos: [{ tamanhoId: t1.id, valorCentavos: 1234 }, { tamanhoId: t2.id, valorCentavos: 2500 }],
  papelIds: [p1.id, p2.id],
});
const comNovos = (await api('/api/admin/catalogo')).corpo.precos.filter((p) => p.modeloId === novo.corpo.id);
verificar(
  putPrecos.status === 200 &&
    comNovos.length === 4 &&
    comNovos.filter((p) => p.tamanhoId === t1.id).every((p) => p.valorCentavos === 1234),
  'salva tamanhos e valores do modelo para cada papel marcado',
  comNovos,
);
const duplicado = await enviarJson('PUT', `/api/admin/modelos/${novo.corpo.id}/precos`, {
  tamanhos: [{ tamanhoId: t1.id, valorCentavos: 100 }, { tamanhoId: t1.id, valorCentavos: 200 }],
  papelIds: [p1.id],
});
verificar(duplicado.status === 400, 'recusa tamanho repetido');
const semModelo = await enviarJson('PUT', '/api/admin/modelos/999999/precos', {
  tamanhos: [{ tamanhoId: t1.id, valorCentavos: 100 }],
  papelIds: [p1.id],
});
verificar(semModelo.status === 404, 'recusa preços de modelo inexistente');
const novoTamanho = await enviarJson('POST', '/api/admin/tamanhos', { larguraCm: 13, alturaCm: 18.5, ordem: 99, ativo: true });
verificar(novoTamanho.status === 201 && novoTamanho.corpo.nome === '13 × 18,5 cm', 'cria tamanho só com as medidas (nome gerado)', novoTamanho.corpo);
verificar(
  (await enviarJson('POST', '/api/admin/tamanhos', { larguraCm: 13, alturaCm: 18.5, ordem: 99, ativo: true })).status === 409,
  'recusa tamanho com medidas repetidas',
);
verificar(
  (await enviarJson('POST', '/api/admin/tamanhos', { nome: 'Sem medidas', ordem: 99, ativo: true })).status === 400,
  'recusa tamanho sem largura e altura',
);
verificar((await api(`/api/admin/tamanhos/${novoTamanho.corpo.id}`, { method: 'DELETE' })).status === 200, 'apaga tamanho');
const apagado = await api(`/api/admin/modelos/${novo.corpo.id}`, { method: 'DELETE' });
verificar(apagado.status === 200, 'apaga modelo (e seus preços)');
const depois = await api('/api/admin/catalogo');
verificar(depois.corpo.precos.length === precosAtuais.length, 'preços do modelo apagado foram removidos');
const imgApagada = await api(`/img/${img.corpo.imagemKey}`);
const capaApagada = await api(`/img/${extra2}`);
verificar(imgApagada.status === 404 && capaApagada.status === 404, 'fotos do modelo apagado removidas do R2');

console.log('Admin — financeiro');
const semLoginFin = await fetch(`${BASE}/api/admin/financeiro`, { headers: { Origin: ORIGEM } });
verificar(semLoginFin.status === 401, 'financeiro sem login é recusado (401)');
const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const lancar = (corpo) => enviarJson('POST', '/api/admin/financeiro/lancamentos', { data: hoje, ...corpo });
const receb = await lancar({ tipo: 'entrada', valorCentavos: 5000, destino: 'banco', descricao: `Pedido #${codigo}`, pedidoCodigo: codigo });
verificar(receb.status === 201 && receb.corpo.pedidoCodigo === codigo, 'registra o recebimento do pedido', receb.corpo);
const recebDuplo = await lancar({ tipo: 'entrada', valorCentavos: 5000, destino: 'banco', descricao: 'x', pedidoCodigo: codigo });
verificar(recebDuplo.status === 409, 'recusa segundo recebimento do mesmo pedido');
const pedidoInexistente = await lancar({ tipo: 'entrada', valorCentavos: 100, destino: 'banco', descricao: 'x', pedidoCodigo: 'NAO-EXISTE' });
verificar(pedidoInexistente.status === 404, 'recusa recebimento de pedido que não existe');
const comReceb = await api(`/api/admin/pedidos/${codigo}`);
verificar(comReceb.corpo.recebimento?.id === receb.corpo.id, 'o pedido mostra o recebimento registrado');
const despesa = await lancar({ tipo: 'despesa', valorCentavos: 1000, origem: 'banco', descricao: 'Papel' });
const guardar = await lancar({ tipo: 'transferencia', valorCentavos: 2000, origem: 'banco', destino: 'caixinha' });
const reservar = await lancar({ tipo: 'transferencia', valorCentavos: 1500, origem: 'banco', destino: 'pagamentos' });
const pagar = await lancar({ tipo: 'pagamento', valorCentavos: 1200, origem: 'pagamentos', descricao: 'Ana' });
verificar(
  [despesa, guardar, reservar, pagar].every((r) => r.status === 201) && guardar.corpo.descricao === 'Transferência',
  'registra despesa, transferências e pagamento',
);
verificar((await lancar({ tipo: 'transferencia', valorCentavos: 10, origem: 'banco', destino: 'banco' })).status === 400, 'recusa transferência para a mesma conta');
verificar((await lancar({ tipo: 'despesa', valorCentavos: 10, origem: 'banco', descricao: 'x', data: '2026-02-30' })).status === 400, 'recusa data inválida');
const fin = await api(`/api/admin/financeiro?mes=${hoje.slice(0, 7)}`);
const meus = [receb, despesa, guardar, reservar, pagar].map((r) => r.corpo.id);
const saldo = (conta) =>
  fin.corpo.grupos.reduce((s, g) => s + (g.destino === conta ? g.totalCentavos : 0) - (g.origem === conta ? g.totalCentavos : 0), 0);
verificar(
  fin.status === 200 && meus.every((id) => fin.corpo.lancamentos.some((l) => l.id === id)),
  'lista os lançamentos do mês',
);
verificar(
  saldo('caixinha') >= 2000 && saldo('pagamentos') >= 300,
  'grupos somam caixinha e pagamentos',
  { caixinha: saldo('caixinha'), pagamentos: saldo('pagamentos') },
);
for (const id of meus) await api(`/api/admin/financeiro/lancamentos/${id}`, { method: 'DELETE' });
verificar((await api(`/api/admin/pedidos/${codigo}`)).corpo.recebimento === null, 'apagar o lançamento desfaz o recebimento do pedido');
verificar((await api(`/api/admin/financeiro/lancamentos/${receb.corpo.id}`, { method: 'DELETE' })).status === 404, 'lançamento apagado não existe mais');

console.log(falhas === 0 ? '\nTudo certo!' : `\n${falhas} verificação(ões) falharam`);
console.log(`Pedido de teste: ${codigo}`);
process.exit(falhas === 0 ? 0 : 1);
