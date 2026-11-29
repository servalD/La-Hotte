import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { BrandMark } from '@/components/ui/icons';

/**
 * Pied de page commun aux écrans connectés (UX-13). Marque et phrase d'accroche ; `children` reçoit
 * un réglage propre à l'écran. Liens légaux (LEG-04).
 */
export function SiteFooter({ children }: { children?: ReactNode }) {
  const t = useTranslations('app');
  return (
    <footer className="mt-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-border py-6 text-sm text-foreground-muted">
      <div className="flex flex-col gap-1">
        <span className="flex items-center gap-1.5 font-display text-base font-semibold text-primary">
          <BrandMark />
          {t('name')}
        </span>
        <p>{t('tagline')}</p>
      </div>
      <nav aria-label="Informations légales" className="flex flex-wrap gap-x-4 gap-y-1">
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
      {children}
    </footer>
  );
}
