import { Link, Navigate, NavLink, Outlet } from 'react-router-dom';
import { Confetti, Gear, Key, Package, Palette, SignOut, SquaresFour, Tag, Wallet } from '@phosphor-icons/react';
import { admin, ErroApi } from '../api';
import { Carregando, EstadoErro } from '../componentes/Estados';
import { useCarregar } from '../util/useCarregar';
import { sairDoPainel } from './sairDoPainel';

const LINKS = [
  { para: '/admin', rotulo: 'Pedidos', icone: Package, fim: true },
  { para: '/admin/modelos', rotulo: 'Produtos', icone: SquaresFour, fim: false },
  { para: '/admin/detalhes', rotulo: 'Detalhes', icone: Tag, fim: false },
  { para: '/admin/financeiro', rotulo: 'Financeiro', icone: Wallet, fim: false },
  { para: '/admin/identidade', rotulo: 'Identidade visual', icone: Palette, fim: false },
  { para: '/admin/campanha', rotulo: 'Campanha', icone: Confetti, fim: false },
  { para: '/admin/config', rotulo: 'Configurações', icone: Gear, fim: false },
];

/**
 * Confirma a sessão (GET /api/admin/eu) antes de mostrar o painel. Sem sessão, o cliente da API leva
 * para /admin/entrar; com a senha inicial ainda ativa, para a troca obrigatória de senha.
 * A proteção de verdade está no servidor: toda rota /api/admin exige sessão válida.
 */
export default function LayoutAdmin() {
  const { dados: eu, erro, falha, carregando, recarregar } = useCarregar(() => admin.eu(), []);

  if (eu?.precisaTrocarSenha) return <Navigate to="/admin/trocar-senha" replace />;
  const semSessao = falha instanceof ErroApi && falha.status === 401;

  return (
    <div className="min-h-dvh bg-fundo-secao">
      <header className="bg-secundaria">
        <div className="mx-auto flex h-16 max-w-conteudo items-center justify-between gap-3 px-4 md:px-8">
          <a href="/admin" className="flex shrink-0 items-center gap-3">
            <img src="/logo-recortada.webp" alt="Maju Print" width={96} height={96} className="h-12 w-auto" />
            <span className="font-pincel text-2xl text-fundo-secao">painel</span>
          </a>
          <div className="flex min-w-0 items-center gap-4 text-sm text-fundo-secao">
            {eu && (
              <span className="hidden truncate md:inline" title="Conectado como">
                {eu.usuario}
              </span>
            )}
            <a href="/" className="shrink-0 font-bold underline">
              Ver catálogo
            </a>
            {eu && (
              <>
                <Link to="/admin/trocar-senha" className="flex shrink-0 items-center gap-1 font-bold underline" title="Alterar senha">
                  <Key size={18} weight="bold" aria-hidden />
                  <span className="hidden sm:inline">Senha</span>
                </Link>
                <button type="button" onClick={() => void sairDoPainel()} className="flex h-11 shrink-0 items-center gap-1 font-bold underline">
                  <SignOut size={18} weight="bold" aria-hidden />
                  Sair
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      {eu && (
        <nav aria-label="Painel" className="sticky top-0 z-30 border-b border-borda bg-white">
          <div className="mx-auto flex max-w-conteudo overflow-x-auto px-2 md:px-6">
            {LINKS.map(({ para, rotulo, icone: Icone, fim }) => (
              <NavLink
                key={para}
                to={para}
                end={fim}
                className={({ isActive }) =>
                  `flex h-12 shrink-0 items-center gap-2 border-b-[3px] px-4 font-bold ${
                    isActive ? 'border-primaria text-secundaria' : 'border-transparent text-texto-suave hover:text-secundaria'
                  }`
                }
              >
                <Icone size={20} weight="bold" aria-hidden />
                {rotulo}
              </NavLink>
            ))}
          </div>
        </nav>
      )}
      <main id="conteudo" className="mx-auto max-w-conteudo px-4 py-6 md:px-8">
        {eu ? (
          <Outlet />
        ) : carregando || semSessao ? (
          <Carregando texto={semSessao ? 'Abrindo o login...' : 'Verificando acesso...'} />
        ) : (
          <EstadoErro
            mensagem={erro ?? 'Não foi possível verificar o acesso.'}
            aoTentarDeNovo={() => void recarregar()}
          />
        )}
      </main>
    </div>
  );
}
