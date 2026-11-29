import type { Metadata } from "next";
import FallScene from "@/components/FallScene";

export const metadata: Metadata = {
  title: "Queda livre",
  description:
    "Escolha o ângulo e a velocidade, lance a bola e veja o alcance mudar.",
};

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 py-10 sm:px-8 sm:py-12">
      <h1 className="font-display text-3xl text-primary sm:text-4xl">
        Queda livre<span className="cursor-blink">_</span>
      </h1>
      <p className="mt-2 max-w-2xl text-sm text-foreground/70 sm:text-base">
        Escolha o ângulo e a velocidade, lance a bola e veja o alcance mudar.
      </p>
      <FallScene />
    </main>
  );
}
