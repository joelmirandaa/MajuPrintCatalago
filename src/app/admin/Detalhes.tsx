import { useState } from 'react';
import { Plus, Trash } from '@phosphor-icons/react';
import { lerMedidaCm, rotuloTamanho } from '../../compartilhado/personalizado';
import type { Papel, Tamanho } from '../../compartilhado/tipos';
import { admin } from '../api';
import { Alerta } from '../componentes/Alerta';
import { Botao } from '../componentes/Botao';
import { Carregando, EstadoErro } from '../componentes/Estados';
import { useCarregar } from '../util/useCarregar';

// ---------- Tamanhos e papéis ----------

function ListaTamanhos({ tamanhos, aoMudar }: { tamanhos: Tamanho[]; aoMudar: () => void }) {
  const [novo, setNovo] = useState({ larguraCm: '', alturaCm: '' });
  const [erro, setErro] = useState<string | null>(null);

  async function executar(acao: () => Promise<unknown>) {
    setErro(null);
    try {
      await acao();
      aoMudar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro');
    }
  }
  const largura = lerMedidaCm(novo.larguraCm);
  const altura = lerMedidaCm(novo.alturaCm);

  return (
    <section className="cartao space-y-3 p-4 md:p-6" aria-labelledby="t-tamanhos">
      <h2 id="t-tamanhos" className="text-xl md:text-2xl">
        Tamanhos
      </h2>
      <ul className="divide-y divide-borda">
        {tamanhos.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className={`flex-1 font-bold ${t.ativo ? '' : 'text-texto-suave line-through'}`}>
              {rotuloTamanho(t)}
            </span>
            <Botao tamanho="pequeno" variante="fantasma" onClick={() => void executar(() => admin.salvarTamanho({ larguraCm: t.larguraCm, alturaCm: t.alturaCm, ordem: t.ordem, ativo: !t.ativo }, t.id))}>
              {t.ativo ? 'Desativar' : 'Ativar'}
            </Botao>
            <button
              type="button"
              aria-label={`Apagar tamanho ${rotuloTamanho(t)}`}
              onClick={() => window.confirm(`Apagar o tamanho ${rotuloTamanho(t)}? Ele sai de todos os modelos que o usam.`) && void executar(() => admin.apagarTamanho(t.id))}
              className="grid h-11 w-11 place-items-center rounded-full text-erro hover:bg-erro/10"
            >
              <Trash size={20} weight="bold" />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:grid-cols-[1fr_auto_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          if (largura === null || altura === null) return;
          void executar(async () => {
            await admin.salvarTamanho({ larguraCm: largura, alturaCm: altura, ordem: tamanhos.length + 1, ativo: true });
            setNovo({ larguraCm: '', alturaCm: '' });
          });
        }}
      >
        <input aria-label="Largura em cm" className="campo" inputMode="decimal" placeholder="Larg. (cm)" value={novo.larguraCm} onChange={(e) => setNovo({ ...novo, larguraCm: e.target.value })} />
        <span aria-hidden className="font-bold text-texto-suave">×</span>
        <input aria-label="Altura em cm" className="campo" inputMode="decimal" placeholder="Alt. (cm)" value={novo.alturaCm} onChange={(e) => setNovo({ ...novo, alturaCm: e.target.value })} />
        <Botao type="submit" className="col-span-3 sm:col-span-1" disabled={largura === null || altura === null} icone={<Plus size={20} weight="bold" aria-hidden />}>
          Adicionar
        </Botao>
      </form>
      <p className="text-sm text-texto-suave">
        Informe só a largura e a altura em cm (ex.: 10 × 15). A cliente vê o tamanho assim, em destaque. As medidas também são usadas no aviso de qualidade da foto.
      </p>
      {erro && <Alerta tipo="erro">{erro}</Alerta>}
    </section>
  );
}

function ListaPapeis({ papeis, aoMudar }: { papeis: Papel[]; aoMudar: () => void }) {
  const [novo, setNovo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  async function executar(acao: () => Promise<unknown>) {
    setErro(null);
    try {
      await acao();
      aoMudar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro');
    }
  }
  return (
    <section className="cartao space-y-3 p-4 md:p-6" aria-labelledby="t-papeis">
      <h2 id="t-papeis" className="text-xl md:text-2xl">
        Tipos de papel <span className="text-base font-normal text-texto-suave">(acabamento)</span>
      </h2>
      <ul className="divide-y divide-borda">
        {papeis.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className={`flex-1 font-bold ${p.ativo ? '' : 'text-texto-suave line-through'}`}>{p.nome}</span>
            <Botao tamanho="pequeno" variante="fantasma" onClick={() => void executar(() => admin.salvarPapel({ ...p, ativo: !p.ativo }, p.id))}>
              {p.ativo ? 'Desativar' : 'Ativar'}
            </Botao>
            <button
              type="button"
              aria-label={`Apagar papel ${p.nome}`}
              onClick={() => window.confirm(`Apagar o papel ${p.nome}? Ele sai de todos os modelos que o usam.`) && void executar(() => admin.apagarPapel(p.id))}
              className="grid h-11 w-11 place-items-center rounded-full text-erro hover:bg-erro/10"
            >
              <Trash size={20} weight="bold" />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!novo.trim()) return;
          void executar(async () => {
            await admin.salvarPapel({ nome: novo.trim(), ordem: papeis.length + 1, ativo: true });
            setNovo('');
          });
        }}
      >
        <input aria-label="Nome do papel" className="campo" placeholder="Nome (ex.: Fotográfico)" value={novo} onChange={(e) => setNovo(e.target.value)} maxLength={60} />
        <Botao type="submit" disabled={!novo.trim()} icone={<Plus size={20} weight="bold" aria-hidden />}>
          Adicionar
        </Botao>
      </form>
      {erro && <Alerta tipo="erro">{erro}</Alerta>}
    </section>
  );
}

/** Cadastro dos tamanhos e tipos de papel. O valor de cada tamanho é definido no próprio modelo, em Produtos. */
export default function Detalhes() {
  const { dados, erro, carregando, recarregar } = useCarregar(() => admin.catalogo(), []);
  if (carregando && !dados) return <Carregando />;
  if (erro || !dados) return <EstadoErro mensagem={erro ?? 'Erro'} aoTentarDeNovo={() => void recarregar()} />;
  return (
    <div className="space-y-6">
      <div>
        <h1>Detalhes</h1>
        <p className="text-texto-suave">
          Cadastre aqui os tamanhos e os tipos de papel. Depois, em Produtos, marque em cada modelo os que ele tem e o
          valor de cada tamanho.
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <ListaTamanhos tamanhos={dados.tamanhos} aoMudar={() => void recarregar()} />
        <ListaPapeis papeis={dados.papeis} aoMudar={() => void recarregar()} />
      </div>
    </div>
  );
}
