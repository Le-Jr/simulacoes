import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: { absolute: "Erro 404 | Tupinicode" },
  description: "A página que você procura não existe ou foi movida.",
};

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-5 py-20 sm:px-8">
      <section className="card-glow w-full rounded-2xl border border-primary/40 bg-surface/50 p-8 sm:p-12">
        <p className="mb-5 font-mono text-sm tracking-widest text-secondary sm:text-base">
          <span className="text-primary">&gt;_</span> rota inexistente
        </p>
        <h1 className="font-display text-3xl leading-relaxed text-primary sm:text-5xl">
          erro 404: página não encontrada
          <span className="cursor-blink">_</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-foreground/80 sm:text-base">
          O endereço acessado não existe ou foi movido.
        </p>
        <Link
          href="/"
          className="mt-8 inline-flex min-h-11 items-center gap-2 rounded-lg border border-primary/60 bg-primary/10 px-5 font-mono text-sm font-semibold text-primary transition-colors hover:bg-primary/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span>&gt;_</span> Voltar ao início
        </Link>
      </section>
    </main>
  );
}
