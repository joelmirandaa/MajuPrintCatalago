// Troca de senha (/admin/trocar-senha). No primeiro acesso é obrigatória: o servidor bloqueia todo o
// painel até a senha inicial ser trocada, e esta tela não oferece como pular a etapa.
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Key, SignOut } from '@phosphor-icons/react';
import { SENHA_MINIMO, validarNovaSenha } from '../../compartilhado/senha';
import { admin, authAdmin } from '../api';
import { Alerta } from '../componentes/Alerta';
import { Botao } from '../componentes/Botao';
import { Campo } from '../componentes/Campo';
import { Carregando, EstadoErro } from '../componentes/Estados';
import { useCarregar } from '../util/useCarregar';
import { sairDoPainel } from './sairDoPainel';
import { TelaAcesso } from './TelaAcesso';

export default function TrocarSenha() {
  const navegar = useNavigate();
  // Sem sessão, o cliente da API já leva para o login.
  const { dados: eu, erro, carregando, recarregar } = useCarregar(() => admin.eu(), []);
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [repetida, setRepetida] = useState('');
  const [erros, setErros] = useState<{ nova?: string; repetida?: string }>({});
  const [falha, setFalha] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (carregando && !eu) return <Carregando texto="Verificando acesso..." />;
  if (!eu) return <EstadoErro mensagem={erro ?? 'Não foi possível verificar o acesso.'} aoTentarDeNovo={() => void recarregar()} />;

  const obrigatoria = eu.precisaTrocarSenha;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!eu) return;
    setFalha(null);
    const problema = validarNovaSenha(nova, eu.usuario) ?? (nova === atual ? 'A nova senha precisa ser diferente da atual' : null);
    const novosErros = {
      nova: problema ?? undefined,
      repetida: !problema && nova !== repetida ? 'As senhas não conferem' : undefined,
    };
    setErros(novosErros);
    if (!atual) {
      setFalha('Informe a senha atual.');
      return;
    }
    if (novosErros.nova || novosErros.repetida) return;
    setEnviando(true);
    try {
      await authAdmin.trocarSenha({ senhaAtual: atual, novaSenha: nova });
      navegar('/admin', { replace: true });
    } catch (falhaApi) {
      setFalha(falhaApi instanceof Error ? falhaApi.message : 'Não foi possível trocar a senha');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <TelaAcesso
      titulo={obrigatoria ? 'Crie sua senha' : 'Alterar senha'}
      subtitulo={
        obrigatoria ? (
          <p>
            Primeiro acesso de <strong>{eu.usuario}</strong>: cadastre uma senha nova para liberar o painel. A senha inicial
            deixa de funcionar assim que você salvar.
          </p>
        ) : (
          <p>
            Conectado como <strong>{eu.usuario}</strong>. Ao salvar, os outros aparelhos conectados serão desconectados.
          </p>
        )
      }
    >
      <form onSubmit={salvar} className="space-y-4" noValidate>
        {/* Ajuda os gerenciadores de senha a associar a nova senha ao usuário certo. */}
        <input type="text" name="username" autoComplete="username" value={eu.usuario} readOnly hidden />
        <Campo
          rotulo={obrigatoria ? 'Senha inicial' : 'Senha atual'}
          type="password"
          autoComplete="current-password"
          maxLength={128}
          value={atual}
          onChange={(e) => setAtual(e.target.value)}
          autoFocus
        />
        <Campo
          rotulo="Nova senha"
          type="password"
          autoComplete="new-password"
          maxLength={128}
          ajuda={`Pelo menos ${SENHA_MINIMO} caracteres. Uma frase fácil de lembrar funciona bem.`}
          erro={erros.nova}
          value={nova}
          onChange={(e) => {
            setNova(e.target.value);
            setErros({});
          }}
        />
        <Campo
          rotulo="Repita a nova senha"
          type="password"
          autoComplete="new-password"
          maxLength={128}
          erro={erros.repetida}
          value={repetida}
          onChange={(e) => {
            setRepetida(e.target.value);
            setErros({});
          }}
        />
        {falha && <Alerta tipo="erro">{falha}</Alerta>}
        <Botao
          type="submit"
          larguraTotal
          carregando={enviando}
          textoCarregando="Salvando..."
          icone={<Key size={20} weight="bold" aria-hidden />}
        >
          Salvar nova senha
        </Botao>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {!obrigatoria && (
          <Link to="/admin" className="font-bold text-primaria-escura underline">
            Voltar ao painel
          </Link>
        )}
        <button
          type="button"
          onClick={() => void sairDoPainel()}
          className="ml-auto flex h-11 items-center gap-1 font-bold text-texto-suave hover:text-secundaria"
        >
          <SignOut size={18} weight="bold" aria-hidden />
          Sair
        </button>
      </div>
    </TelaAcesso>
  );
}
