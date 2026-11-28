import Link from "next/link";

type SimulationPlaceholderProps = {
  title: string;
};

export default function SimulationPlaceholder({ title }: SimulationPlaceholderProps) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-6 py-16 text-center">
      <h1 className="font-display text-3xl text-primary sm:text-4xl">{title}</h1>
      <p className="mt-6 max-w-xl text-base leading-relaxed text-foreground/80 sm:text-lg">
        Em breve você terá uma simulação de Física aqui
      </p>
      <Link
        href="/"
        className="mt-8 font-mono text-sm text-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        &gt;_ Voltar para o início
      </Link>
    </main>
  );
}
