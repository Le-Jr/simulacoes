import type { Metadata } from "next";
import SimCard from "@/components/SimCard";

export const metadata: Metadata = {
  title: "Simulações",
  description: "Física e química que surgem das regras.",
};

type Simulation = {
  title: string;
  description: string;
  href: string;
  badge?: string;
};

const simulations: Simulation[] = [
  {
    title: "Partículas",
    description: "Pequenas regras criam movimentos surpreendentes.",
    href: "/particles",
  },
  {
    title: "O ar empurra",
    description: "Descubra como o ar exerce pressão em todas as direções.",
    href: "/gas-pressure",
  },
  {
    title: "Queda e lançamento",
    description: "Explore o que acontece quando a gravidade entra em cena.",
    href: "/free-fall",
  },
  {
    title: "Ondas e som",
    description: "Acompanhe ondas e entenda como o som se propaga.",
    href: "/sound-waves",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col px-5 py-12 sm:px-8 sm:py-16">
      <section className="mb-10 flex flex-col gap-4 sm:mb-14">
        <h1 className="font-display text-4xl leading-tight tracking-tight text-primary sm:text-6xl">
          SIMULAÇÕES<span className="cursor-blink">_</span>
        </h1>
        <p className="max-w-xl text-base leading-relaxed text-foreground/80 sm:text-xl">
          Física e química que surgem das regras
        </p>
      </section>

      <section>
        <h2 className="mb-5 font-mono text-sm tracking-widest text-secondary sm:text-base">
          <span className="text-primary">&gt;_</span> Escolha uma simulação
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6">
          {simulations.map((simulation) => (
            <SimCard key={simulation.href} {...simulation} />
          ))}
        </div>
      </section>
    </main>
  );
}
