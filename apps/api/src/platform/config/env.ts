import { z } from 'zod';
import { telemetryEnvShape } from '../telemetry/telemetry-env';

/** Variables d'environnement validées au démarrage. Aucune valeur n'est journalisée (SEC-21). */
const envSchema = z.object({
  // Obligatoire, sans valeur par défaut : un déploiement qui l'oublie doit échouer au démarrage
  // plutôt que de s'exécuter en mode développement.
  NODE_ENV: z.enum(['development', 'test', 'production']),
  // Documentation interactive de l'API : développement seulement ET réglage explicite.
  ENABLE_API_DOCS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  WEB_ORIGIN: z.url(),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  // ADR 0013. Secrets de 32 caractères au moins ; des clés distinctes, jamais réutilisées.
  CSRF_SECRET: z.string().min(32),
  KEY_HMAC_SECRET: z.string().min(32),
  // OFF-26, ADR 0020 : dérivation des clés de cache des profils à PIN. Exigée en production ;
  // ailleurs, sans elle, la clé se dérive de KEY_HMAC_SECRET sous une étiquette distincte.
  CACHE_KEY_SECRET: z.string().min(32).optional(),
  // SEC-22, AUTH-11 : trousseau de chiffrement applicatif (secrets TOTP), hors base. Forme
  // `id:clé[,id:clé…]`, `id` entier de 0 à 255, clé de 32 octets en base64 ; la première chiffre,
  // toutes déchiffrent (rotation). L'identifiant 0 est réservé au développement, aux tests et à
  // la CI : la production le refuse.
  SECRET_ENCRYPTION_KEYS: z
    .string()
    .min(1)
    .transform((raw, ctx) => {
      const keys = parseKeyring(raw);
      if (!keys) ctx.addIssue({ code: 'custom', message: 'trousseau invalide' });
      return keys ?? [];
    }),
  // Nombre de mandataires de confiance devant l'API (`trust proxy` d'Express) : 1 en production
  // (Caddy), 0 en développement. Seule source de l'adresse du client (SEC-30).
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  // AUTH-09 : sans valeur par défaut, le choix doit être explicite.
  REGISTRATION_MODE: z.enum(['OPEN', 'INVITE_ONLY']),
  // Envoi d'e-mails (Mailpit en local : smtp://localhost:1025).
  SMTP_URL: z.url().refine((url) => /^smtps?:\/\//.test(url), 'smtp:// ou smtps://'),
  MAIL_FROM: z.email(),
  // AUTH-01, AUTH-03 : connexion avec Google. Facultative : sans identifiant de client, les
  // routes Google répondent `503 GOOGLE_UNAVAILABLE`. L'émetteur ne change qu'en test (fournisseur
  // local) ; la production exige `https:`.
  GOOGLE_CLIENT_ID: z.string().min(1).max(255).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).max(255).optional(),
  GOOGLE_OIDC_ISSUER: z.url().default('https://accounts.google.com'),
  // EXT-47, ADR 0016 : dossier des images réencodées (hors du dépôt, sauvegardé en production).
  IMAGE_STORAGE_DIR: z.string().min(1).default('var/images'),
  // EXT-44, EXT-46 : service de récupération isolé, joint par un jeton partagé. Facultatif : sans
  // lui, l'ajout par lien ne lit pas la page et l'ajout par photo répond `503`.
  FETCHER_URL: z.url().optional(),
  FETCHER_TOKEN: z.string().min(32).optional(),
  // EXT-30 : extraction par modèle. Facultative : sans clé, seules les données structurées servent.
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  EXTRACTION_MODEL: z.string().min(1).max(64).default('claude-haiku-5-5'),
  // EXT-30 : extraction via OpenRouter (modèles gratuits possibles). Si la clé est présente, elle
  // remplace Anthropic. `openrouter/free` laisse OpenRouter choisir un modèle gratuit disponible.
  OPENROUTER_API_KEY: z.string().min(1).optional(),
  OPENROUTER_MODEL: z.string().min(1).max(64).default('openrouter/free'),
  // `deny` : n'utiliser que des fournisseurs qui ne conservent ni n'exploitent les requêtes ;
  // `allow` : tous (nécessaire pour la plupart des modèles gratuits), à déclarer dans les CGU.
  OPENROUTER_DATA_COLLECTION: z.enum(['allow', 'deny']).default('deny'),
  // NOT-15, ADR 0018 : Web Push (VAPID). Facultatif : sans clés, aucune push ne part et la clé
  // publique rendue au client est absente. Les trois vont ensemble.
  VAPID_PUBLIC_KEY: z
    .string()
    .regex(/^[A-Za-z0-9_-]{80,100}$/)
    .optional(),
  VAPID_PRIVATE_KEY: z
    .string()
    .regex(/^[A-Za-z0-9_-]{40,50}$/)
    .optional(),
  VAPID_SUBJECT: z
    .string()
    .regex(/^(mailto:|https:\/\/)/)
    .optional(),
  ...telemetryEnvShape,
});

export type Env = z.infer<typeof envSchema>;

/** Clé du trousseau de chiffrement applicatif (SEC-22). */
export interface EncryptionKey {
  readonly id: number;
  readonly key: Buffer;
}

const KEYRING_ENTRY = /^(\d{1,3}):([A-Za-z0-9+/]{43}=)$/;

/** `null` si une entrée est mal formée, une clé n'a pas 32 octets ou un identifiant est répété. */
export function parseKeyring(raw: string): EncryptionKey[] | null {
  const keys: EncryptionKey[] = [];
  for (const entry of raw.split(',')) {
    const match = KEYRING_ENTRY.exec(entry.trim());
    if (!match?.[1] || !match[2]) return null;
    const id = Number(match[1]);
    const key = Buffer.from(match[2], 'base64');
    if (id > 255 || key.length !== 32 || keys.some((k) => k.id === id)) return null;
    keys.push({ id, key });
  }
  return keys.length > 0 ? keys : null;
}

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    // On nomme les variables fautives, jamais leur valeur.
    const names = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Configuration invalide : ${names}`);
  }
  // Une clé par usage (ADR 0013) : la même valeur pour les deux secrets est refusée.
  if (result.data.CSRF_SECRET === result.data.KEY_HMAC_SECRET) {
    throw new Error('Configuration invalide : CSRF_SECRET, KEY_HMAC_SECRET');
  }
  const cacheSecret = result.data.CACHE_KEY_SECRET;
  if (
    cacheSecret !== undefined &&
    (cacheSecret === result.data.CSRF_SECRET || cacheSecret === result.data.KEY_HMAC_SECRET)
  ) {
    throw new Error('Configuration invalide : CACHE_KEY_SECRET');
  }
  // Google : l'identifiant et le secret vont ensemble.
  if (
    (result.data.GOOGLE_CLIENT_ID === undefined) !==
    (result.data.GOOGLE_CLIENT_SECRET === undefined)
  ) {
    throw new Error('Configuration invalide : GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET');
  }
  // EXT-46 : l'adresse du fetcher et son jeton vont ensemble.
  if ((result.data.FETCHER_URL === undefined) !== (result.data.FETCHER_TOKEN === undefined)) {
    throw new Error('Configuration invalide : FETCHER_URL, FETCHER_TOKEN');
  }
  // NOT-15 : les trois réglages VAPID vont ensemble.
  const vapid = [
    result.data.VAPID_PUBLIC_KEY,
    result.data.VAPID_PRIVATE_KEY,
    result.data.VAPID_SUBJECT,
  ];
  if (vapid.some((v) => v === undefined) && vapid.some((v) => v !== undefined)) {
    throw new Error('Configuration invalide : VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT');
  }
  if (result.data.NODE_ENV === 'production') {
    const invalid = productionProblems(source, result.data);
    if (invalid.length > 0) throw new Error(`Configuration invalide : ${invalid.join(', ')}`);
  }
  return result.data;
}

/** Valeurs de développement, de test ou de CI : jamais en production. */
const NON_PRODUCTION_SECRET = /^(dev|test|ci)-only-|^test-/;

/**
 * Production : `TRUSTED_PROXY_HOPS` explicite (sinon l'adresse de Caddy serait celle de tous les
 * clients, et le compteur par IP deviendrait global) ; secrets qui ne sont pas ceux des fichiers
 * d'exemple ; SMTP chiffré (`smtps://`, ou `smtp://` avec `requireTLS=true`).
 */
function productionProblems(source: NodeJS.ProcessEnv, env: Env): string[] {
  const problems: string[] = [];
  if (source.TRUSTED_PROXY_HOPS === undefined || source.TRUSTED_PROXY_HOPS === '') {
    problems.push('TRUSTED_PROXY_HOPS');
  }
  if (NON_PRODUCTION_SECRET.test(env.CSRF_SECRET)) problems.push('CSRF_SECRET');
  if (NON_PRODUCTION_SECRET.test(env.KEY_HMAC_SECRET)) problems.push('KEY_HMAC_SECRET');
  // Le jeton partagé avec le fetcher (EXT-44) n'est pas celui du docker-compose local.
  if (env.FETCHER_TOKEN !== undefined && NON_PRODUCTION_SECRET.test(env.FETCHER_TOKEN)) {
    problems.push('FETCHER_TOKEN');
  }
  if (env.CACHE_KEY_SECRET === undefined || NON_PRODUCTION_SECRET.test(env.CACHE_KEY_SECRET)) {
    problems.push('CACHE_KEY_SECRET');
  }
  if (
    env.SECRET_ENCRYPTION_KEYS.some(
      (k) => k.id === 0 || NON_PRODUCTION_SECRET.test(k.key.toString('latin1')),
    )
  ) {
    problems.push('SECRET_ENCRYPTION_KEYS');
  }
  // `email_verified` n'engage que Google : en production, l'émetteur est Google, et nul autre.
  if (env.GOOGLE_OIDC_ISSUER !== 'https://accounts.google.com') {
    problems.push('GOOGLE_OIDC_ISSUER');
  }
  const smtp = new URL(env.SMTP_URL);
  if (smtp.protocol !== 'smtps:' && smtp.searchParams.get('requireTLS') !== 'true') {
    problems.push('SMTP_URL');
  }
  return problems;
}

/** Jeton d'injection de la configuration. */
export abstract class AppConfig {
  abstract readonly env: Env;
}
