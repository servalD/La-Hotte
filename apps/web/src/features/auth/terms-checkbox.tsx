'use client';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Label } from '@/components/ui/label';

/**
 * LEG-05 : case « J’ai lu et j’accepte les conditions d’utilisation et la politique de
 * confidentialité », non précochée, avec liens vers les deux documents (ouverts à part pour ne pas
 * perdre le formulaire). La valeur est `termsAccepted` ; l’API enregistre la date et la version.
 */
export function TermsCheckbox({ id, error }: { id: string; error?: string | undefined }) {
  const t = useTranslations('auth');
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-start gap-3">
        <input
          id={id}
          name="termsAccepted"
          type="checkbox"
          className="size-5 shrink-0 self-center"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <Label htmlFor={id} className="flex min-h-touch flex-1 items-center font-normal">
          <span>
            {t.rich('register.termsAttestation', {
              terms: (chunks) => (
                <Link href="/cgu" target="_blank" rel="noopener" className="underline">
                  {chunks}
                </Link>
              ),
              privacy: (chunks) => (
                <Link href="/confidentialite" target="_blank" rel="noopener" className="underline">
                  {chunks}
                </Link>
              ),
            })}
          </span>
        </Label>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
