import type { Metadata } from "next";
import ParticleSim from "@/components/ParticleSim";

export const metadata: Metadata = {
  title: "Partículas",
  description: "Pequenas regras criam movimentos surpreendentes.",
};

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-5 py-12 sm:px-8 sm:py-16">
      <h1 className="font-display text-3xl text-primary sm:text-4xl">
        Partículas<span className="cursor-blink">_</span>
      </h1>
      <ParticleSim />
    </main>
  );
}
