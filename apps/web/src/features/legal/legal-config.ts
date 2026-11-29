/**
 * Documents juridiques (LEG-01 à LEG-06, docs/spec/16-juridique.md).
 *
 * `TERMS_VERSION` est la version courante des conditions d’utilisation ET de la politique de
 * confidentialité : elle est enregistrée à l’inscription (voir `apps/api` : CURRENT_TERMS_VERSION,
 * un test vérifie que les deux valeurs sont identiques). Elle change à chaque modification de fond.
 */
export const TERMS_VERSION = '2026-11-29';

export interface LegalIdentity {
  readonly publisherName: string;
  readonly publisherAddress: string;
  readonly contactEmail: string;
  readonly hosting: string;
  readonly siteUrl: string;
  /** Vrai tant qu’une des informations obligatoires n’est pas renseignée (affiché en rouge). */
  readonly incomplete: boolean;
}

const MISSING = '[à renseigner]';

/**
 * Identité de l’éditeur, lue à l’exécution (variables d’environnement du service web, jamais dans le
 * code) : LEGAL_PUBLISHER_NAME, LEGAL_PUBLISHER_ADDRESS, LEGAL_CONTACT_EMAIL, LEGAL_HOSTING,
 * LEGAL_SITE_URL. L’éditeur est une personne physique : la loi (LCEN, art. 6-III) exige son nom et
 * un moyen de le joindre ; une adresse postale est exigée sauf si un hébergeur tiers détient et
 * peut transmettre l’identité de l’éditeur.
 */
export function legalIdentity(env: NodeJS.ProcessEnv = process.env): LegalIdentity {
  const publisherName = env.LEGAL_PUBLISHER_NAME?.trim() || MISSING;
  const publisherAddress = env.LEGAL_PUBLISHER_ADDRESS?.trim() || MISSING;
  const contactEmail = env.LEGAL_CONTACT_EMAIL?.trim() || MISSING;
  const hosting =
    env.LEGAL_HOSTING?.trim() ||
    'Le service est auto-hébergé par l’éditeur, en France, sur un serveur personnel (Raspberry Pi).';
  const siteUrl = env.LEGAL_SITE_URL?.trim() || 'https://lahotte.servald.com';
  const incomplete = [publisherName, publisherAddress, contactEmail].includes(MISSING);
  return { publisherName, publisherAddress, contactEmail, hosting, siteUrl, incomplete };
}
