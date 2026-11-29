// Moldura das telas de login e troca de senha do painel (fora do LayoutAdmin, sem menu).
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function TelaAcesso({ titulo, subtitulo, children }: { titulo: string; subtitulo?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-fundo-secao">
      <header className="bg-secundaria">
        <div className="mx-auto flex h-16 max-w-conteudo items-center justify-between px-4 md:px-8">
          <span className="flex items-center gap-3">
            <img src="/logo-recortada.webp" alt="Maju Print" width={96} height={96} className="h-12 w-auto" />
            <span className="font-pincel text-2xl text-fundo-secao">painel</span>
          </span>
          <Link to="/" className="text-sm font-bold text-fundo-secao underline">
            Ver catálogo
          </Link>
        </div>
      </header>
      <main id="conteudo" className="flex flex-1 items-start justify-center px-4 py-8 md:py-14">
        <div className="cartao w-full max-w-md space-y-5 p-5 md:p-7">
          <div className="space-y-1">
            <h1 className="text-[26px] md:text-[30px]">{titulo}</h1>
            {subtitulo && <div className="text-texto-suave">{subtitulo}</div>}
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
