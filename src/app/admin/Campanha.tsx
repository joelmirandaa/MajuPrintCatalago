// Campanha: personagem, título e texto da faixa no topo do catálogo (Natal, Dia das Mães, etc.).
import { useEffect, useState, type FormEvent } from 'react';
import type { ConfigCompleta } from '../../compartilhado/tipos';
import { admin } from '../api';
import { Alerta } from '../componentes/Alerta';
import { BannerCampanha } from '../componentes/BannerCampanha';
import { Botao } from '../componentes/Botao';
import { AreaTexto, Campo } from '../componentes/Campo';
import { Carregando, EstadoErro } from '../componentes/Estados';
import { MASCOTE_PADRAO, TEXTO_BOAS_VINDAS_PADRAO, TITULO_CAMPANHA_PADRAO } from '../util/marca';
import { useCarregar } from '../util/useCarregar';
import { EditorImagemMarca } from './EditorImagemMarca';
import { atualizarCatalogoAberto, useMarcaAdmin } from './marcaAdmin';

export default function Campanha() {
  const marca = useMarcaAdmin();
  const config = useCarregar(() => admin.config(), []);
  const [form, setForm] = useState<ConfigCompleta | null>(null);
  const [mascotePendente, setMascotePendente] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: 'sucesso' | 'erro'; texto: string } | null>(null);

  useEffect(() => {
    if (config.dados) setForm(config.dados);
  }, [config.dados]);

  if ((marca.carregando && !marca.dados) || (config.carregando && !form)) return <Carregando />;
  const erro = marca.erro ?? config.erro;
  if (erro || !marca.dados || !form) {
    return (
      <EstadoErro
        mensagem={erro ?? 'Erro'}
        aoTentarDeNovo={() => {
          void marca.recarregar();
          void config.recarregar();
        }}
      />
    );
  }

  const textosAlterados =
    !!config.dados &&
    (form.campanha_titulo !== config.dados.campanha_titulo || form.texto_boas_vindas !== config.dados.texto_boas_vindas);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSalvando(true);
    setMensagem(null);
    try {
      const salvo = await admin.salvarConfig(form);
      config.setDados(salvo);
      atualizarCatalogoAberto();
      setMensagem({ tipo: 'sucesso', texto: 'Textos publicados no site!' });
    } catch (erro) {
      setMensagem({ tipo: 'erro', texto: erro instanceof Error ? erro.message : 'Erro ao salvar' });
    } finally {
      setSalvando(false);
    }
  }

  const mascote = mascotePendente ?? marca.dados.mascote.atual ?? MASCOTE_PADRAO;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1>Campanha</h1>
        <p className="text-texto-suave">
          Troque a personagem e a mensagem do topo do catálogo em datas especiais, como Natal, Carnaval ou Dia das Mães.
        </p>
      </div>

      <section className="space-y-1" aria-label="Prévia da campanha">
        <p className="text-sm font-bold text-secundaria">
          {mascotePendente || textosAlterados ? 'Prévia (com alterações ainda não publicadas)' : 'Como está no site'}
        </p>
        <div aria-hidden>
          <BannerCampanha
            mascote={mascote}
            titulo={form.campanha_titulo.trim() || TITULO_CAMPANHA_PADRAO}
            texto={form.texto_boas_vindas.trim() || TEXTO_BOAS_VINDAS_PADRAO}
          />
        </div>
      </section>

      <form onSubmit={salvar} className="cartao space-y-4 p-4 md:p-6">
        <h2 className="text-xl">Mensagem</h2>
        <Campo
          rotulo="Título ao lado da personagem"
          maxLength={80}
          required
          placeholder={TITULO_CAMPANHA_PADRAO}
          value={form.campanha_titulo}
          onChange={(e) => setForm({ ...form, campanha_titulo: e.target.value })}
        />
        <AreaTexto
          rotulo="Texto abaixo do título"
          ajuda="Deixe em branco para usar o texto padrão."
          maxLength={500}
          placeholder={TEXTO_BOAS_VINDAS_PADRAO}
          value={form.texto_boas_vindas}
          onChange={(e) => setForm({ ...form, texto_boas_vindas: e.target.value })}
        />
        {mensagem && <Alerta tipo={mensagem.tipo}>{mensagem.texto}</Alerta>}
        <Botao type="submit" carregando={salvando} textoCarregando="Publicando..." disabled={!textosAlterados}>
          Publicar textos
        </Botao>
      </form>

      <EditorImagemMarca
        item="mascote"
        titulo="Personagem"
        ajuda="Aparece na faixa da campanha e nas telas de carregamento e aviso. Prefira PNG ou WebP com fundo transparente (até 2 MB)."
        padrao={MASCOTE_PADRAO}
        marca={marca.dados}
        aoAtualizar={marca.aoAtualizar}
        aoMudarPendente={setMascotePendente}
      />
    </div>
  );
}
