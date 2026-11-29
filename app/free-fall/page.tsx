import FallScene from "@/components/FallScene";

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 py-10 sm:px-8 sm:py-12">
      <h1 className="font-display text-3xl text-primary sm:text-4xl">
        Queda livre<span className="cursor-blink">_</span>
      </h1>
      <p className="mt-2 max-w-2xl text-sm text-foreground/70 sm:text-base">
        Solte a bola de 20 m e observe como a velocidade cresce a cada segundo.
      </p>
      <FallScene />
    </main>
  );
}
