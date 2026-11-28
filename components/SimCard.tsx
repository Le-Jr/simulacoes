import Link from "next/link";

type SimCardProps = {
  title: string;
  description: string;
  href: string;
  badge?: string;
};

export default function SimCard({ title, description, href, badge }: SimCardProps) {
  return (
    <Link
      href={href}
      className="card-glow flex min-h-44 flex-col rounded-xl border border-primary/40 bg-surface/60 p-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-xl font-semibold text-primary">{title}</h3>
        {badge ? (
          <span className="shrink-0 rounded-full border border-accent/60 px-2.5 py-1 font-mono text-[0.65rem] tracking-widest text-accent uppercase">
            {badge}
          </span>
        ) : null}
      </div>
      <p className="mt-4 text-sm leading-relaxed text-foreground/80 sm:text-base">
        {description}
      </p>
    </Link>
  );
}
