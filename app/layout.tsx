import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Silkscreen } from "next/font/google";
import SiteNav from "@/components/SiteNav";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

const silkscreen = Silkscreen({
  variable: "--font-silkscreen",
  subsets: ["latin"],
  weight: ["400", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Simulações | Tupinicode",
    template: "%s | Tupinicode",
  },
  description: "Física e química que surgem das regras.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${inter.variable} ${jetbrainsMono.variable} ${silkscreen.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-background font-sans text-foreground">
        <SiteNav />
        <div className="flex-1">{children}</div>
        <footer className="border-t border-primary/25 bg-surface/40 px-6 py-5 text-center font-mono text-xs text-foreground/70 sm:text-sm">
          Feito no Tupinicode · Uma iniciativa Granjeando Talentos Signature
        </footer>
      </body>
    </html>
  );
}
