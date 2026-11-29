import Link from 'next/link';
import type { ReactNode } from 'react';
import { BrandMark } from '@/components/ui/icons';
import { TERMS_VERSION, legalIdentity } from './legal-config';

const DOCS = [
  { href: '/cgu', label: 'Conditions d’utilisation' },
  { href: '/confidentialite', label: 'Politique de confidentialité' },
  { href: '/mentions-legales', label: 'Mentions légales' },
] as const;

/** Cadre commun des pages juridiques : public, sans connexion, en français (langue qui fait foi). */
export function LegalShell({
  title,
  children,
  versioned = true,
}: {
  title: string;
  children: ReactNode;
  versioned?: boolean;
}) {
  const identity = legalIdentity();
  return (
    <main id="contenu" className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 px-4 py-10">
      <Link
        href="/"
        className="flex items-center gap-1.5 font-display text-xl font-semibold text-primary"
      >
        <BrandMark />
        La Hotte
      </Link>
      <nav aria-label="Documents juridiques" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {DOCS.map((doc) => (
          <Link key={doc.href} href={doc.href} className="underline">
            {doc.label}
          </Link>
        ))}
      </nav>
      {identity.incomplete ? (
        <p role="alert" className="rounded-md border border-danger p-3 text-sm text-danger">
          Les informations de l’éditeur (nom, adresse, contact) ne sont pas encore renseignées : ce
          document ne peut pas être publié en l’état.
        </p>
      ) : null}
      <article className="flex flex-col gap-6 leading-relaxed [&_a]:underline [&_h2]:mt-4 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:max-w-prose [&_table]:w-full [&_table]:text-left [&_table]:text-sm [&_td]:border [&_td]:border-border [&_td]:p-2 [&_td]:align-top [&_th]:border [&_th]:border-border [&_th]:p-2 [&_ul]:list-disc [&_ul]:pl-6">
        <header className="flex flex-col gap-1">
          <h1 className="font-display text-3xl font-semibold">{title}</h1>
          {versioned ? (
            <p className="text-sm text-foreground-muted">Version du {TERMS_VERSION}</p>
          ) : null}
        </header>
        {children}
      </article>
    </main>
  );
}
