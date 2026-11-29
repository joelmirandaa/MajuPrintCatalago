// Faixa da campanha no topo do catálogo: personagem + título + texto. Também usada na prévia do painel.
export function BannerCampanha({ mascote, titulo, texto }: { mascote: string; titulo: string; texto: string }) {
  return (
    <section className="flex items-center gap-4 rounded-xl bg-white p-4 shadow-cartao md:p-6">
      <img src={mascote} alt="" width={88} height={78} className="h-auto w-[72px] shrink-0 object-contain md:w-[88px]" />
      <div className="min-w-0">
        <h1 className="break-words text-[26px] md:text-[34px]">{titulo}</h1>
        <p className="mt-1 break-words text-texto-suave">{texto}</p>
      </div>
    </section>
  );
}
