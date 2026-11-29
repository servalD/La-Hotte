import Link from 'next/link';
import type { ReactNode } from 'react';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { BrandMark } from '@/components/ui/icons';

/** Cadre commun des écrans d'accès : titre, phrase « qui voit » (UX-04), contenu. */
export function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main
      id="contenu"
      className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4 py-10"
    >
      <p className="flex items-center justify-center gap-1.5 font-display text-2xl font-semibold text-primary">
        <BrandMark />
        La Hotte
      </p>
      <Card className="flex flex-col gap-4 rounded-xl p-8 shadow-md">
        <header className="flex flex-col gap-1">
          <CardTitle className="text-2xl" id="auth-title">
            {title}
          </CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </header>
        {children}
      </Card>
      {footer ? <nav className="flex flex-col gap-2 text-center text-sm">{footer}</nav> : null}
      <nav
        aria-label="Informations légales"
        className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-foreground-muted"
      >
        <Link href="/cgu" className="underline">
          Conditions d’utilisation
        </Link>
        <Link href="/confidentialite" className="underline">
          Confidentialité
        </Link>
        <Link href="/mentions-legales" className="underline">
          Mentions légales
        </Link>
      </nav>
    </main>
  );
}
