"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export const LINKS = [
  { href: "/particles", label: "Partículas" },
  { href: "/gas-pressure", label: "O ar empurra" },
  { href: "/free-fall", label: "Queda livre" },
  { href: "/sound-waves", label: "Ondas e som" },
] as const;

export default function SiteNav() {
  const pathname = usePathname();
  return <SiteNavContent key={pathname} pathname={pathname} />;
}

function SiteNavContent({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  function linkClass(href: string, block = false) {
    const active = pathname === href;

    return [
      "rounded-lg border px-3 py-2.5 font-mono text-sm tracking-wide transition-colors",
      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
      block ? "block" : "whitespace-nowrap",
      active
        ? "border-primary/60 bg-primary/10 text-primary"
        : "border-transparent text-foreground/70 hover:border-primary/40 hover:bg-surface/60 hover:text-primary",
    ].join(" ");
  }

  return (
    <header className="sticky top-0 z-40 border-b border-primary/20 bg-background/90 backdrop-blur">
      <nav aria-label="Navegação principal" className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        <div className="flex h-16 items-center justify-between gap-4">
          <Link
            href="/"
            onClick={() => setOpen(false)}
            className={`flex min-h-11 items-center rounded-lg font-mono text-sm tracking-widest transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-base ${
              pathname === "/" ? "text-primary" : "text-foreground hover:text-primary"
            }`}
          >
            <span className="mr-2 text-primary">&gt;_</span>
            <span className="lowercase">simulações</span>
          </Link>

          <div className="hidden items-center gap-1 md:flex">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={pathname === link.href ? "page" : undefined}
                className={linkClass(link.href)}
              >
                {link.label}
              </Link>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOpen((current) => !current)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Fechar menu" : "Abrir menu"}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-primary/40 px-3 font-mono text-xs tracking-widest text-primary transition-colors hover:bg-surface/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:hidden"
          >
            <span className="flex h-4 w-4 flex-col justify-center gap-1" aria-hidden="true">
              <span className="h-0.5 w-full bg-current" />
              <span className="h-0.5 w-full bg-current" />
              <span className="h-0.5 w-full bg-current" />
            </span>
            {open ? "FECHAR" : "MENU"}
          </button>
        </div>

        {open ? (
          <div
            id="mobile-nav"
            className="flex flex-col gap-1 border-t border-primary/15 pb-4 pt-2 md:hidden"
          >
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                aria-current={pathname === link.href ? "page" : undefined}
                className={linkClass(link.href, true)}
              >
                {link.label}
              </Link>
            ))}
          </div>
        ) : null}
      </nav>
    </header>
  );
}
