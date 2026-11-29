// Login do painel (/admin/entrar). Quem já tem sessão válida segue direto.
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { SignIn } from '@phosphor-icons/react';
import { admin, authAdmin } from '../api';
import { Alerta } from '../componentes/Alerta';
import { Botao } from '../componentes/Botao';
import { Campo } from '../componentes/Campo';
import { Carregando } from '../componentes/Estados';
import { TelaAcesso } from './TelaAcesso';

/** Só aceita voltar para dentro do painel (evita redirecionamento para outro site). */
function destinoSeguro(volta: string | null): string {
  if (!volta || !volta.startsWith('/admin') || volta.startsWith('//') || volta.startsWith('/admin/entrar')) return '/admin';
  return volta;
}

export default function Entrar() {
  const navegar = useNavigate();
  const [parametros] = useSearchParams();
  const destino = destinoSeguro(parametros.get('volta'));
  const [verificando, setVerificando] = useState(true);
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Já conectado? Vai direto para o painel (ou para a troca obrigatória de senha).
  useEffect(() => {
    let ativo = true;
    admin
      .eu()
      .then((eu) => {
        if (ativo) navegar(eu.precisaTrocarSenha ? '/admin/trocar-senha' : destino, { replace: true });
      })
      .catch(() => {
        if (ativo) setVerificando(false);
      });
    return () => {
      ativo = false;
    };
  }, [destino, navegar]);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!usuario.trim() || !senha) {
      setErro('Informe o usuário e a senha.');
      return;
    }
    setEnviando(true);
    try {
      const sessao = await authAdmin.entrar({ usuario: usuario.trim(), senha });
      setSenha('');
      navegar(sessao.precisaTrocarSenha ? '/admin/trocar-senha' : destino, { replace: true });
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível entrar');
      setSenha('');
    } finally {
      setEnviando(false);
    }
  }

  if (verificando) return <Carregando texto="Verificando acesso..." />;

  return (
    <TelaAcesso titulo="Entrar no painel" subtitulo="Área exclusiva da equipe da Maju Print.">
      <form onSubmit={entrar} className="space-y-4" noValidate>
        <Campo
          rotulo="Usuário"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={40}
          value={usuario}
          onChange={(e) => setUsuario(e.target.value)}
          autoFocus
        />
        <Campo
          rotulo="Senha"
          name="password"
          type="password"
          autoComplete="current-password"
          maxLength={128}
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        {erro && <Alerta tipo="erro">{erro}</Alerta>}
        <Botao
          type="submit"
          larguraTotal
          carregando={enviando}
          textoCarregando="Entrando..."
          icone={<SignIn size={20} weight="bold" aria-hidden />}
        >
          Entrar
        </Botao>
      </form>
    </TelaAcesso>
  );
}
