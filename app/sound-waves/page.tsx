import type { Metadata } from "next";
import WaveSim from "@/components/WaveSim";

export const metadata: Metadata = {
  title: "Ondas e som",
  description: "Acompanhe ondas e entenda como o som se propaga.",
};

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-5 py-12 sm:px-8 sm:py-16">
      <h1 className="font-display text-3xl text-primary sm:text-4xl">
        Ondas e som<span className="cursor-blink">_</span>
      </h1>
      <WaveSim />
    </main>
  );
}
