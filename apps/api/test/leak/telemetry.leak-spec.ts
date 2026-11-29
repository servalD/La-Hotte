// Premier import : télémétrie démarrée avant l'application, comme `instrument.ts` (OBS-12).
import { leakTelemetryEnv } from './start-telemetry';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as Sentry from '@sentry/nestjs';
import request from 'supertest';
import { generate } from 'otplib';
import { inject, vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/bootstrap';
import { LogDestination } from '../../src/platform/logging/logging.module';
import { RedisService } from '../../src/platform/redis/redis.service';
import { PrismaService } from '../../src/platform/prisma/prisma.service';
import { shutdownTelemetry } from '../../src/platform/telemetry/telemetry';
import {
  BackgroundTasks,
  InMemoryBackgroundTasks,
  InMemoryBreachChecker,
  InMemoryMailSender,
  MailSender,
  PasswordBreachChecker,
} from '../../src/modules/identity/testing';
import { type FakeOidcProvider, startFakeOidcProvider } from '../support/fake-oidc-provider';
import { SessionLifecycle } from '../../src/modules/identity/application/session-lifecycle';
import { PRESESSION_COOKIE } from '../../src/modules/identity/presentation/cookies';
import { DeliverPushes, SendDigests } from '../../src/modules/notifications/testing';
import { InProcessAppEvents } from '../../src/platform/events/in-process-app-events';
import {
  CompleteGoogleFlow,
  RunDueTransfers,
} from '../../src/modules/identity/application/contract';
import { createAccountWithProfile, session as sessionHeaders, signIn } from '../support/sign-in';
import { CAPTURE_PROBE, captureOutput, type OutputCapture } from './capture-output';
import { describeHandedError } from './describe-handed-error.mjs';
import { LeakRoutesController } from './leak-routes.controller';
import { RunSettlementTasks } from '../../src/modules/accounting/application/contract';
import { ALLOWED_EVENT_KEYS, AMOUNT_MARKER, envelopeEvents, findMarker, MARKER } from './markers';
import { type Channel, fetchRecords, type ReceivedRecord, resetRecords } from './receivers';

/**
 * OBS-26, volet A : des marqueurs entrent par toutes les portes d'une requête (corps, chemin,
 * chaîne de requête, en-têtes, erreurs, paramètres SQL) ; on vérifie qu'ils ne sortent par
 * aucun canal d'observation, tel que les exporteurs l'envoient réellement. Chaque canal doit
 * aussi être non vide : une instrumentation qui ne s'applique pas ne donne pas un faux vert.
 */

const receiverUrl = inject('receiverUrl');
const logLines: string[] = [];
const handedToSdk: string[] = [];
let records: ReceivedRecord[] = [];
let output: OutputCapture = { text: () => '', restore: () => undefined };
/**
 * Secrets de session (ADR 0013, « Télémétrie ») : jeton, hash, jeton CSRF de session et de
 * pré-session, identifiant de pré-session. Aucun ne doit sortir par un canal d'observation.
 */
const sessionSecrets: Record<string, string> = {};
/**
 * Secrets d'authentification (ADR 0013, « Télémétrie » ; SEC-31) : e-mail normalisé (en
 * minuscules, donc hors d'atteinte du marqueur), mots de passe, jetons envoyés par e-mail, jeton
 * de session ouvert par la connexion.
 */
const authSecrets: Record<string, string> = {};
/**
 * Secrets du second facteur (AUTH-10 à AUTH-12, SEC-22) : secret TOTP, codes de secours (forme
 * affichée et forme normalisée), jetons de pré-authentification et d'appareil de confiance. Les
 * codes TOTP (6 chiffres) ne se cherchent pas : un horodatage peut les contenir par hasard.
 */
const secondFactorSecrets: Record<string, string> = {};
/**
 * Secrets du parcours Google (AUTH-03, ADR 0013 « Retour OIDC ») : `state`, `nonce`, défi et
 * vérificateur PKCE, code d'autorisation, secret du client, identifiant et adresse Google, nom
 * saisi à l'inscription, session ouverte par le retour.
 */
const googleSecrets: Record<string, string> = {};
/**
 * Secrets des profils (PIN-01 à PIN-07) : PIN de 8 chiffres tirés au hasard (juste, faux, de
 * réinitialisation), cherchés isolés comme un montant (un horodatage peut contenir 8 chiffres),
 * hash argon2 du PIN, nonce de déverrouillage (`__Host-lh_unlock`), jeton de la session
 * ré-authentifiée.
 */
const pinSecrets: Record<string, string> = {};
const randomPin = (): string => String(randomInt(10_000_000, 99_999_999));
/**
 * Secrets des liens (LNK-01 à LNK-09) : jetons d'invitation et leur hash, adresse invitée (en
 * minuscules, donc hors d'atteinte du marqueur). Les noms de profils porteurs du marqueur sont
 * cherchés par `findMarker`.
 */
const linkSecrets: Record<string, string> = {};
/** Secrets de la tutelle (PRO-15, PRO-16) : adresse et nom du profil, lien d'installation, mot de passe. */
const wardSecrets: Record<string, string> = {};
/** Secrets de l'adresse d'un profil et de l'invitation à créer un profil (PRO-10, PRO-11). */
const profileInvitationSecrets: Record<string, string> = {};
/** Secrets des passages et détachements (PRO-12, PRO-13). */
const transferSecrets: Record<string, string> = {};
/** Fournisseur OpenID Connect local, à la place de Google. */
let provider: FakeOidcProvider | undefined;
/** E-mails et tâches de fond observables ; aucun appel au service des fuites (réseau). */
const mail = new InMemoryMailSender();
const background = new InMemoryBackgroundTasks();

const capturingDestination: LogDestination = {
  write: (line: string) => {
    logLines.push(line);
  },
};

const CLIENT_TRACE_ID = randomBytes(16).toString('hex');

/** En-têtes porteurs de marqueur sur chaque requête. */
const markedHeaders = {
  Authorization: `Bearer ${MARKER}`,
  Cookie: `session=${MARKER}`,
  'Idempotency-Key': MARKER,
  'User-Agent': `navigateur ${MARKER}`,
  'X-Request-Id': MARKER,
  // Contexte de trace venu du client : `tracestate` et `baggage` sont du texte libre ; les clés
  // `sentry-*` du `baggage` et `sentry-trace` iraient dans l'enveloppe si le propagateur de
  // Sentry était un jour actif.
  traceparent: `00-${CLIENT_TRACE_ID}-${randomBytes(8).toString('hex')}-01`,
  tracestate: `client=${MARKER}`,
  baggage: `panier=${MARKER},sentry-transaction=${MARKER},sentry-release=${MARKER},sentry-environment=${MARKER}`,
  'sentry-trace': `${randomBytes(16).toString('hex')}-${randomBytes(8).toString('hex')}-1`,
};

function bodies(channel: Channel): string {
  return records
    .filter((record) => record.channel === channel)
    .map((record) => record.body)
    .join('\n');
}

type SentEvent = Record<string, unknown> & {
  exception?: { values?: Array<{ type?: string }> };
  contexts?: { trace?: { trace_id?: string } };
};

function errorEvents(): SentEvent[] {
  return records
    .filter((record) => record.channel === 'errors')
    .flatMap((record) => envelopeEvents(record.body) as SentEvent[]);
}

beforeAll(async () => {
  // Récepteurs partagés entre fichiers : on ne garde que ce que ce fichier produit.
  await resetRecords(receiverUrl);

  // Objet exact transmis à `captureException` : `trustedStack` et `beforeSend` rattrapent
  // derrière, l'export seul ne verrait pas `sanitizeError` disparaître.
  const client = Sentry.getClient();
  if (!client) throw new Error('Sentry non démarré');
  client.on('beforeSendEvent', (_event, hint) => {
    handedToSdk.push(describeHandedError(hint?.originalException));
  });

  // Depuis la compilation du module : les journaux de Nest émis avant `useLogger` comptent aussi.
  output = captureOutput();

  let app: INestApplication | undefined;
  try {
    provider = await startFakeOidcProvider();
    Object.assign(process.env, {
      GOOGLE_CLIENT_ID: provider.clientId,
      GOOGLE_CLIENT_SECRET: provider.clientSecret,
      GOOGLE_OIDC_ISSUER: provider.issuer,
    });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [LeakRoutesController],
    })
      .overrideProvider(LogDestination)
      .useValue(capturingDestination)
      .overrideProvider(MailSender)
      .useValue(mail)
      .overrideProvider(BackgroundTasks)
      .useValue(background)
      .overrideProvider(PasswordBreachChecker)
      .useValue(new InMemoryBreachChecker())
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    await playScenario(app);
  } finally {
    // Même en cas d'échec, compilation comprise : sinon Prisma, Redis et les exporteurs
    // retiennent le processus et le job de CI attend son délai au lieu d'échouer.
    // `close` appelle `shutdownTelemetry` (TelemetryShutdown) : spans, métriques et Sentry vidés.
    await app?.close();
    await provider?.close();
    await shutdownTelemetry();
    output.restore();
  }
  records = await fetchRecords(receiverUrl);
}, 60_000);

async function playScenario(app: INestApplication): Promise<void> {
  const http = request(app.getHttpServer());
  const marker = { marker: MARKER };

  // Session réelle (PostgreSQL et Redis) : chaque requête porte jeton, cookie et jeton CSRF.
  const user = await signIn(app, await createAccountWithProfile(app.get(PrismaService)));
  sessionSecrets.token = user.token;
  sessionSecrets.tokenHash = user.tokenHash;
  sessionSecrets.csrf = user.csrf;
  const authenticated = {
    ...markedHeaders,
    Cookie: `${user.cookie}; session=${MARKER}`,
    'X-CSRF-Token': user.csrf,
    Origin: 'http://localhost:3000',
    // API-16 : une clé neuve à chaque requête.
    get 'Idempotency-Key'() {
      return randomUUID();
    },
  };

  // Pré-session (GET /session public) : identifiant et jeton CSRF de pré-session.
  const pre = await http.get('/api/v1/session').set(markedHeaders).expect(200);
  sessionSecrets.presessionCsrf = pre.body.csrfToken as string;
  const presessionCookie = ([] as string[])
    .concat((pre.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
    .find((cookie) => cookie.startsWith('__Host-lh_presession='));
  sessionSecrets.presessionId = decodeURIComponent(
    presessionCookie?.split(';')[0]?.split('=')[1] ?? '',
  );

  // Session lue, puis cache perdu : réhydratation par script Lua (arguments jamais exportés).
  await http.get('/api/v1/session').set(authenticated).expect(200);
  await app.get(RedisService).client.del(`sess:${user.tokenHash}`);
  await http.get('/api/v1/session').set(authenticated).expect(200);

  // CSRF refusé (jeton forgé porteur du marqueur) : écrit au journal de sécurité (SQL paramétré).
  await http
    .post('/api/v1/_leak/query-ok')
    .set({ ...authenticated, 'X-CSRF-Token': MARKER })
    .send(marker)
    .expect(403);

  // Contenu métier : titre, commentaire, URL d'article, montant (champs inconnus refusés, 400).
  await http
    .post(`/api/v1/blocks?url=${MARKER}`)
    .set(authenticated)
    .send({
      title: `Vélo ${MARKER}`,
      comment: `Pour ${MARKER}`,
      url: `https://boutique.example/velo?ref=${MARKER}`,
      amount: AMOUNT_MARKER,
    })
    .expect(400);

  // Écriture réussie : le nom passe par Prisma (paramètre SQL), puis relecture.
  const own = await http.get('/api/v1/profiles/me').set(authenticated).expect(200);
  await http
    .patch('/api/v1/profiles/me')
    .set(authenticated)
    .set('If-Match', `"${own.body.version as number}"`)
    .send({ displayName: `Vélo ${MARKER}` })
    .expect(200);
  await http.get('/api/v1/profiles/me').set(authenticated).expect(200);

  // Chemin résolu porteur de marqueur, route trouvée (OBS-21) puis route inconnue.
  await http.delete(`/api/v1/links/${MARKER}?url=${MARKER}`).set(authenticated).expect(400);
  await http.get(`/api/v1/${MARKER}/${AMOUNT_MARKER}`).set(authenticated).expect(404);

  // Erreur métier, comptée par code (OBS-25).
  await http.delete(`/api/v1/links/${randomUUID()}`).set(authenticated).expect(404);

  // JSON invalide : le message de l'analyseur cite le corps reçu.
  await http
    .post('/api/v1/blocks')
    .set(authenticated)
    .set('Content-Type', 'application/json')
    .send(`{"title": "${MARKER}`)
    .expect(400);

  // Erreurs inattendues (OBS-25, OBS-45), SQL (OBS-23), métrique (OBS-20).
  await http.post('/api/v1/_leak/boom').set(authenticated).send(marker).expect(500);
  await http.post('/api/v1/_leak/query').set(authenticated).send(marker).expect(500);
  await http.post('/api/v1/_leak/query-ok').set(authenticated).send(marker).expect(200);
  await http.post('/api/v1/_leak/metric').set(authenticated).send(marker).expect(204);

  // `traceState` posé hors extraction, sur le parent et un lien (seconde barrière).
  await http.post('/api/v1/_leak/span-context').set(authenticated).send(marker).expect(204);

  // Commandes Redis porteuses du marqueur (clés, arguments de script).
  await http.post('/api/v1/_leak/redis').set(authenticated).send(marker).expect(204);

  // Appel sortant vers un tiers, dans le contexte de trace venu du client.
  await http.post('/api/v1/_leak/outbound').set(authenticated).expect(204);

  await playAuthScenario(app, pre.body.csrfToken as string, presessionCookie?.split(';')[0] ?? '');
  await playGoogleScenario(app);
  await playProfileScenario(app);
  await playLinkScenario(app);
  await playWardScenario(app);
  await playProfileInvitationScenario(app);
  await playTransferScenario(app);
  await playCatalogScenario(app);
  await playEventsScenario(app);
  await playExchangesScenario(app);
  await playAccountingScenario(app);
  await playAdministrationScenario(app);
}

/**
 * Phase 7 (tranche 9) : recherche de compte par une adresse marquée, réglage et motifs marqués,
 * suspension, catalogue global, signalement et décision, contestation, export et effacement du
 * compte. Ni adresse, ni motif, ni note, ni titre, ni contenu d'export n'en sortent (OBS-20,
 * AUD-06, RGPD-11).
 */
async function playAdministrationScenario(app: INestApplication): Promise<void> {
  const http = request(app.getHttpServer());
  const prisma = app.get(PrismaService);
  const reauthenticated = async (account: { accountId: string; profileId: string | null }) => {
    const signed = await signIn(app, account);
    const rotated = await app.get(SessionLifecycle).rotate({
      id: signed.sessionId,
      accountId: account.accountId,
      tokenHash: signed.tokenHash,
    });
    const s = sessionHeaders(
      app,
      rotated.token,
      rotated.record.tokenHash,
      signed.sessionId,
      account.accountId,
      account.profileId,
    );
    return {
      ...markedHeaders,
      Cookie: `${s.cookie}; session=${MARKER}`,
      'X-CSRF-Token': s.csrf,
      Origin: 'http://localhost:3000',
      get 'Idempotency-Key'() {
        return randomUUID();
      },
    };
  };
  const adminAccount = await createAccountWithProfile(prisma);
  const moderatorAccount = await createAccountWithProfile(prisma);
  for (const [id, role] of [
    [adminAccount.accountId, 'ADMIN'],
    [moderatorAccount.accountId, 'MODERATOR'],
  ] as const) {
    await prisma.account.update({
      where: { id },
      data: { role, totpEnabledAt: new Date(), totpSecretEnc: Buffer.from('secret') },
    });
  }
  const author = await createAccountWithProfile(prisma);
  const reporter = await createAccountWithProfile(prisma);
  const target = await createAccountWithProfile(prisma);
  const admin = await reauthenticated({ accountId: adminAccount.accountId, profileId: null });
  const moderator = await reauthenticated({
    accountId: moderatorAccount.accountId,
    profileId: null,
  });
  const writer = await reauthenticated(author);
  const reader = await reauthenticated(reporter);

  await http
    .get(`/api/v1/admin/accounts?email=${encodeURIComponent(`${MARKER}@lahotte.test`)}`)
    .set(admin)
    .expect(200);
  await http
    .put('/api/v1/admin/settings/forbidden_terms')
    .set(admin)
    .send({ value: [`terme ${MARKER}`], reason: `motif ${MARKER}` })
    .expect(200);
  await http
    .post(`/api/v1/admin/accounts/${target.accountId}/suspend`)
    .set(admin)
    .send({ reason: `motif ${MARKER}` })
    .expect(204);
  await http.get('/api/v1/admin/audit?limit=5').set(admin).expect(200);
  await http.get('/api/v1/admin/stats').set(moderator).expect(200);

  // Catalogue global, signalement, décision et contestation.
  const product = await http
    .post('/api/v1/products')
    .set(writer)
    .send({ title: `Montre ${MARKER}`, description: `Note ${MARKER}` })
    .expect(201);
  const productId = product.body.id as string;
  await prisma.product.update({
    where: { id: productId },
    data: {
      source: 'LINK',
      extractionStatus: 'DONE',
      sourceUrl: `https://boutique.example/${MARKER}`,
    },
  });
  await http
    .put(`/api/v1/products/${productId}/share`)
    .set(writer)
    .send({ level: 'GLOBAL' })
    .expect(200);
  await prisma.product.update({ where: { id: productId }, data: { moderationStatus: 'APPROVED' } });
  await http.get(`/api/v1/directory/global?q=${MARKER}`).set(reader).expect(200);
  await http
    .post('/api/v1/reports')
    .set(reader)
    .send({ targetKind: 'PRODUCT', targetId: productId, reason: 'OTHER', note: `note ${MARKER}` })
    .expect(204);
  await http.get('/api/v1/admin/moderation/queue').set(moderator).expect(200);
  await http
    .post(`/api/v1/admin/moderation/products/${productId}/decide`)
    .set(moderator)
    .send({ decision: 'REMOVE', reason: `motif ${MARKER}` })
    .expect(204);
  await app.get(InProcessAppEvents).drain();
  const decisions = await http.get('/api/v1/moderation-decisions').set(writer).expect(200);
  const decisionId = (decisions.body.items as { id: string }[])[0]?.id ?? randomUUID();
  await http
    .post(`/api/v1/moderation-decisions/${decisionId}/contest`)
    .set(writer)
    .send({ text: `contestation ${MARKER}` })
    .expect(204);

  // RGPD-11, RGPD-12 : export et effacement.
  const created = await http.post('/api/v1/profiles/me/export').set(writer).expect(201);
  await http
    .get(`/api/v1/profiles/me/export/${created.body.id as string}`)
    .set(writer)
    .expect(200);
  await http.get(`/api/v1/profiles/me/export/${MARKER}`).set(writer).expect(400);
  await http.delete('/api/v1/account').set(reader).expect(202);
}

/**
 * Phase 5 (tranche 9) : participations, reste refusé (409 avec le reste), clé d'idempotence
 * marquée et réutilisée (409), achat au prix marqueur, refus d'une hausse, avis de reste,
 * règlements, compensation, budgets, vue latérale, tâches planifiées. Ni montant, ni titre, ni
 * nom n'en sortent (CPT-70, OBS-20).
 */
async function playAccountingScenario(app: INestApplication): Promise<void> {
  const http = request(app.getHttpServer());
  const prisma = app.get(PrismaService);
  const owner = await createAccountWithProfile(prisma);
  const givers = [await createAccountWithProfile(prisma), await createAccountWithProfile(prisma)];
  for (const giver of givers) {
    const [a, b] = [owner.profileId, giver.profileId].sort();
    await prisma.profileLink.create({
      data: {
        id: randomUUID(),
        profileAId: a!,
        profileBId: b!,
        status: 'ACCEPTED',
        requestedBy: a!,
        aGuardianRequired: false,
        bGuardianRequired: false,
      },
    });
  }
  const headersOf = async (account: { accountId: string; profileId: string }) => {
    const signed = await signIn(app, account);
    return {
      ...markedHeaders,
      Cookie: `${signed.cookie}; session=${MARKER}`,
      'X-CSRF-Token': signed.csrf,
      Origin: 'http://localhost:3000',
      // API-16 : une clé neuve à chaque requête.
      get 'Idempotency-Key'() {
        return randomUUID();
      },
    };
  };
  const me = await headersOf(owner);
  const papa = await headersOf(givers[0]!);
  const tonton = await headersOf(givers[1]!);
  const key = () => ({ 'Idempotency-Key': randomUUID() });
  const list = await http
    .post('/api/v1/lists')
    .set(me)
    .send({ type: 'WISHLIST', title: `Compta ${MARKER}`, recipientIds: [owner.profileId] })
    .expect(201);
  const product = await http
    .post('/api/v1/products')
    .set(me)
    .send({ title: `Robot ${MARKER}`, unitPriceMinor: AMOUNT_MARKER })
    .expect(201);
  const itemId = (
    await http
      .post(`/api/v1/lists/${list.body.id as string}/items`)
      .set(me)
      .send({ productId: product.body.id as string })
      .expect(201)
  ).body.id as string;
  const half = Math.floor(AMOUNT_MARKER / 2);
  await http
    .put(`/api/v1/items/${itemId}/contribution`)
    .set({ ...papa, ...key() })
    .send({ mode: 'FIXED', amountMinor: half })
    .expect(200);
  // CPT-03 : le refus porte le reste marqueur dans la réponse, jamais dans la télémétrie.
  await http
    .put(`/api/v1/items/${itemId}/contribution`)
    .set({ ...tonton, ...key() })
    .send({ mode: 'FIXED', amountMinor: AMOUNT_MARKER })
    .expect(409);
  // CPT-71 : clé marquée, puis réutilisée pour une autre requête.
  await http
    .put(`/api/v1/items/${itemId}/contribution`)
    .set({ ...tonton, 'Idempotency-Key': `k-${MARKER}` })
    .send({ mode: 'FULL' })
    .expect(200);
  await http
    .put(`/api/v1/items/${itemId}/contribution`)
    .set({ ...tonton, 'Idempotency-Key': `k-${MARKER}` })
    .send({ mode: 'FIXED', amountMinor: 1 })
    .expect(409);
  await http.get(`/api/v1/items/${itemId}/accounting`).set(tonton).expect(200);
  await http.get(`/api/v1/items/${itemId}/accounting`).set(me).expect(404);
  await http
    .put(`/api/v1/items/${itemId}/purchase`)
    .set({ ...papa, ...key() })
    .send({ actualTotalMinor: AMOUNT_MARKER + 1_000 })
    .expect(200);
  const lowered = await http
    .post(`/api/v1/items/${itemId}/contribution/lower`)
    .set({ ...tonton, ...key() })
    .send({ amountMinor: AMOUNT_MARKER - half });
  if (lowered.status === 200) {
    await http
      .post(`/api/v1/items/${itemId}/shortfall-notice`)
      .set({ ...tonton, ...key() })
      .send({ profileIds: [givers[0]!.profileId] })
      .expect(200);
  }
  const contributions = await prisma.contribution.findMany({ where: { accounting: { itemId } } });
  const tontonPart = contributions.find((c) => c.profileId === givers[1]!.profileId)!;
  await http
    .post(`/api/v1/contributions/${tontonPart.id}/claim`)
    .set({ ...tonton, ...key() })
    .expect(200);
  await http
    .put(`/api/v1/contributions/${tontonPart.id}/settlement`)
    .set({ ...papa, ...key() })
    .send({ settled: true, note: `virement ${MARKER}`.slice(0, 60) })
    .expect(200);
  await http.get('/api/v1/cart').set(papa).expect(200);
  await http.get('/api/v1/balances').set(tonton).expect(200);
  await http.get('/api/v1/accounting/overview').set(tonton).expect(200);
  await http
    .post('/api/v1/offset-proposals')
    .set(papa)
    .send({ counterpartId: givers[1]!.profileId, currency: 'EUR' })
    .expect(422);
  await app.get(RunSettlementTasks).execute();
  await app.get(InProcessAppEvents).drain();
}

/**
 * Phase 4 (tranche 8) : fils, mentions, activité de prix, notifications, préférences, abonnement
 * push, résumé. Textes, prix et point de terminaison portent les marqueurs ; les tâches de push et
 * de résumé tournent. Rien ne doit en sortir (OBS-20, NOT-16).
 */
async function playExchangesScenario(app: INestApplication): Promise<void> {
  const http = request(app.getHttpServer());
  const prisma = app.get(PrismaService);
  const owner = await createAccountWithProfile(prisma);
  const friend = await createAccountWithProfile(prisma);
  const [a, b] = [owner.profileId, friend.profileId].sort();
  await prisma.profileLink.create({
    data: {
      id: randomUUID(),
      profileAId: a!,
      profileBId: b!,
      status: 'ACCEPTED',
      requestedBy: a!,
      aGuardianRequired: false,
      bGuardianRequired: false,
    },
  });
  const headersOf = async (account: { accountId: string; profileId: string }) => {
    const signed = await signIn(app, account);
    return {
      ...markedHeaders,
      Cookie: `${signed.cookie}; session=${MARKER}`,
      'X-CSRF-Token': signed.csrf,
      Origin: 'http://localhost:3000',
      // API-16 : une clé neuve à chaque requête.
      get 'Idempotency-Key'() {
        return randomUUID();
      },
    };
  };
  const me = await headersOf(owner);
  const them = await headersOf(friend);
  const list = await http
    .post('/api/v1/lists')
    .set(me)
    .send({ type: 'WISHLIST', title: `Envies ${MARKER}`, recipientIds: [owner.profileId] })
    .expect(201);
  const product = await http
    .post('/api/v1/products')
    .set(me)
    .send({ title: `Montre ${MARKER}`, unitPriceMinor: 1000 })
    .expect(201);
  const item = await http
    .post(`/api/v1/lists/${list.body.id as string}/items`)
    .set(me)
    .send({ productId: product.body.id as string })
    .expect(201);
  const itemId = item.body.id as string;
  const events = app.get(InProcessAppEvents);
  // COM-14 : activité de prix, au montant marqueur.
  await http
    .patch(`/api/v1/items/${itemId}`)
    .set({ ...me, 'If-Match': String(item.body.version) })
    .send({ unitPriceMinor: AMOUNT_MARKER })
    .expect(200);
  const secret = await http
    .post(`/api/v1/items/${itemId}/comments`)
    .set(them)
    .send({ thread: 'GIVERS', body: `Je prends ${MARKER}`, mentionIds: [owner.profileId] })
    .expect(201);
  const pub = await http
    .post(`/api/v1/items/${itemId}/comments`)
    .set(them)
    .send({ thread: 'PUBLIC', body: `Taille ${MARKER} ?`, mentionIds: [owner.profileId] })
    .expect(201);
  await http
    .patch(`/api/v1/comments/${pub.body.id as string}`)
    .set(them)
    .send({ body: `Pointure ${MARKER} ?` })
    .expect(200);
  await http
    .put(`/api/v1/comments/${secret.body.id as string}/reactions/HEART`)
    .set(them)
    .expect(204);
  await http
    .get(`/api/v1/items/${itemId}/comments?thread=GIVERS&cursor=${MARKER}`)
    .set(them)
    .expect(422);
  await http.get(`/api/v1/items/${itemId}/comments?thread=PUBLIC`).set(me).expect(200);
  await http
    .delete(`/api/v1/comments/${secret.body.id as string}`)
    .set(them)
    .expect(204);
  await events.drain();
  await http.get('/api/v1/notifications').set(me).expect(200);
  await http.get('/api/v1/notifications/unread-count').set(me).expect(200);
  await http.get('/api/v1/sync?since=0').set(me).expect(200);
  await http.post('/api/v1/notifications/read').set(me).send({ upToSeq: 1 }).expect(204);
  // NOT-16 : point de terminaison marqué, accepté puis retiré ; un autre refusé.
  const endpoint = `https://fcm.googleapis.com/fcm/send/${MARKER}`;
  await http
    .post('/api/v1/push-subscriptions')
    .set(me)
    .send({ endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } })
    .expect(204);
  await http
    .post('/api/v1/push-subscriptions')
    .set(me)
    .send({
      endpoint: `https://${MARKER}.example/push`,
      keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
    })
    .expect(422);
  await app.get(DeliverPushes).execute();
  await http.post('/api/v1/push-subscriptions/remove').set(me).send({ endpoint }).expect(204);
  await app.get(SendDigests).execute();
}

/**
 * Passage et détachement (tranche 6 bis, lot c) : jeton de passage dans les corps, nouveau PIN
 * saisi à l'accord, adresse du détachement porteuse du marqueur, exécution par la tâche planifiée
 * (SQL brut, sessions, liens). Rien ne doit en sortir.
 */
async function playTransferScenario(app: INestApplication): Promise<void> {
  const http = request(app.getHttpServer());
  const prisma = app.get(PrismaService);
  const lifecycle = app.get(SessionLifecycle);
  const fresh = async (account: { accountId: string; profileId: string }) => {
    const signed = await signIn(app, account);
    const rotated = await lifecycle.rotate({
      id: signed.sessionId,
      accountId: account.accountId,
      tokenHash: signed.tokenHash,
    });
    const s = sessionHeaders(
      app,
      rotated.token,
      rotated.record.tokenHash,
      signed.sessionId,
      account.accountId,
      account.profileId,
    );
    return {
      ...markedHeaders,
      Cookie: `${s.cookie}; session=${MARKER}`,
      'X-CSRF-Token': s.csrf,
      Origin: 'http://localhost:3000',
      // API-16 : une clé neuve à chaque requête.
      get 'Idempotency-Key'() {
        return randomUUID();
      },
    };
  };

  const origin = await createAccountWithProfile(prisma);
  const host = await createAccountWithProfile(prisma);
  const moverId = randomUUID();
  await prisma.profile.create({
    data: {
      id: moverId,
      accountId: origin.accountId,
      displayName: `Part ${MARKER}`,
      accentColor: '#336699',
      locale: 'fr',
      currency: 'EUR',
      timezone: 'Europe/Paris',
    },
  });
  const [a, b] = moverId < host.profileId ? [moverId, host.profileId] : [host.profileId, moverId];
  await prisma.profileLink.create({
    data: {
      id: randomUUID(),
      profileAId: a,
      profileBId: b,
      status: 'ACCEPTED',
      requestedBy: a,
      aGuardianRequired: false,
      bGuardianRequired: false,
    },
  });

  const originAs = await fresh(origin);
  const requested = await http
    .post(`/api/v1/account/profiles/${moverId}/transfer`)
    .set(originAs)
    .send({ kind: 'MOVE' })
    .expect(201);
  transferSecrets.transferToken = requested.body.token as string;
  const moverAs = await fresh({ accountId: origin.accountId, profileId: moverId });
  pinSecrets.transferPin = String(randomInt(10_000_000, 100_000_000));
  await http
    .post('/api/v1/profiles/me/transfer/consent')
    .set(moverAs)
    .send({ pinChoice: 'NEW', newPin: pinSecrets.transferPin })
    .expect(204);
  const hostAs = await fresh(host);
  await http
    .post('/api/v1/account/transfers/inspect')
    .set(hostAs)
    .send({ token: transferSecrets.transferToken })
    .expect(200);
  await http
    .post('/api/v1/account/transfers/accept')
    .set(hostAs)
    .send({ token: transferSecrets.transferToken })
    .expect(204);
  await prisma.profileTransfer.updateMany({
    where: { profileId: moverId, completedAt: null },
    data: { executesAt: new Date(Date.now() - 1) },
  });
  await app.get(RunDueTransfers).execute();

  // Détachement vers une adresse porteuse du marqueur.
  const leaverId = randomUUID();
  await prisma.profile.create({
    data: {
      id: leaverId,
      accountId: origin.accountId,
      displayName: `Majeur ${MARKER}`,
      accentColor: '#336699',
      locale: 'fr',
      currency: 'EUR',
      timezone: 'Europe/Paris',
    },
  });
  transferSecrets.detachEmail = `majeur_${MARKER}@example.test`.toLowerCase();
  await http
    .post(`/api/v1/account/profiles/${leaverId}/transfer`)
    .set(await fresh(origin))
    .send({ kind: 'DETACH', email: transferSecrets.detachEmail })
    .expect(201);
  await http
    .post('/api/v1/profiles/me/transfer/consent')
    .set(await fresh({ accountId: origin.accountId, profileId: leaverId }))
    .send({ pinChoice: 'NONE' })
    .expect(204);
  await prisma.profileTransfer.updateMany({
    where: { profileId: leaverId, completedAt: null },
    data: { executesAt: new Date(Date.now() - 1) },
  });
  await app.get(RunDueTransfers).execute();
  await background.flush();
  transferSecrets.setupToken = mail.lastToken(transferSecrets.detachEmail) ?? '';
}

/**
 * Adresse d'un profil et invitation à créer un profil (tranche 6 bis, lot b) : adresse porteuse
 * du marqueur, lien de vérification, jeton `PROFILE` dans les corps, nom et PIN saisis à
 * l'ouverture sans session. Rien ne doit en sortir.
 */
async function playProfileInvitationScenario(app: INestApplication): Promise<void> {
  const http = request(app.getHttpServer());
  const prisma = app.get(PrismaService);
  const inviter = await createAccountWithProfile(prisma);
  const signed = await signIn(app, inviter);
  const as = {
    ...markedHeaders,
    Cookie: `${signed.cookie}; session=${MARKER}`,
    'X-CSRF-Token': signed.csrf,
    Origin: 'http://localhost:3000',
    // API-16 : une clé neuve à chaque requête.
    get 'Idempotency-Key'() {
      return randomUUID();
    },
  };
  const pre = await http.get('/api/v1/session').set(markedHeaders).expect(200);
  const anonymous = {
    ...markedHeaders,
    Cookie:
      (pre.headers['set-cookie'] as unknown as string[] | undefined)
        ?.find((c) => c.startsWith(`${PRESESSION_COOKIE}=`))
        ?.split(';')[0] ?? '',
    'X-CSRF-Token': pre.body.csrfToken as string,
    Origin: 'http://localhost:3000',
    // API-16 : une clé neuve à chaque requête.
    get 'Idempotency-Key'() {
      return randomUUID();
    },
  };

  profileInvitationSecrets.profileEmail = `profil_${MARKER}@example.test`.toLowerCase();
  await http
    .put('/api/v1/profiles/me/email')
    .set(as)
    .send({ email: profileInvitationSecrets.profileEmail })
    .expect(204);
  await background.flush();
  profileInvitationSecrets.verifyToken =
    mail.lastToken(profileInvitationSecrets.profileEmail) ?? '';
  await http
    .post('/api/v1/profiles/email/verify')
    .set(anonymous)
    .send({ token: profileInvitationSecrets.verifyToken })
    .expect(204);
  await http.get('/api/v1/profiles/me').set(as).expect(200);

  const created = await http
    .post('/api/v1/invitations')
    .set(as)
    .send({ kind: 'PROFILE' })
    .expect(201);
  profileInvitationSecrets.token = created.body.token as string;
  profileInvitationSecrets.displayName = `Mamie ${MARKER}`;
  pinSecrets.invitationPin = String(randomInt(10_000_000, 100_000_000));
  await http
    .post('/api/v1/invitations/profile/inspect')
    .set(anonymous)
    .send({ token: profileInvitationSecrets.token })
    .expect(200);
  await http
    .post('/api/v1/invitations/profile/accept')
    .set(anonymous)
    .send({
      token: profileInvitationSecrets.token,
      displayName: profileInvitationSecrets.displayName,
      pin: pinSecrets.invitationPin,
    })
    .expect(204);
  // Rejeu : refus commun.
  await http
    .post('/api/v1/invitations/profile/accept')
    .set(anonymous)
    .send({ token: profileInvitationSecrets.token, displayName: 'Autre' })
    .expect(404);
}

/**
 * Compte sous tutelle (tranche 6 bis, lot d) : adresse et nom du profil enfant porteurs du
 * marqueur, lien d'installation dans l'e-mail puis dans le corps, mot de passe choisi, jeton
 * forgé (refus commun), réinitialisation par le tuteur, levée. Rien ne doit en sortir.
 */
async function playWardScenario(app: INestApplication): Promise<void> {
  const http = request(app.getHttpServer());
  const prisma = app.get(PrismaService);
  const lifecycle = app.get(SessionLifecycle);

  const tutor = await createAccountWithProfile(prisma);
  const signed = await signIn(app, tutor);
  const rotated = await lifecycle.rotate({
    id: signed.sessionId,
    accountId: tutor.accountId,
    tokenHash: signed.tokenHash,
  });
  const tutorSession = sessionHeaders(
    app,
    rotated.token,
    rotated.record.tokenHash,
    signed.sessionId,
    tutor.accountId,
    tutor.profileId,
  );
  const as = (session: { cookie: string; csrf: string }) => ({
    ...markedHeaders,
    Cookie: `${session.cookie}; session=${MARKER}`,
    'X-CSRF-Token': session.csrf,
    Origin: 'http://localhost:3000',
    // API-16 : une clé neuve à chaque requête.
    get 'Idempotency-Key'() {
      return randomUUID();
    },
  });

  wardSecrets.wardEmail = `pupille_${MARKER}@example.test`.toLowerCase();
  wardSecrets.profileName = `Pupille ${MARKER}`;
  await http
    .post('/api/v1/account/wards')
    .set(as(tutorSession))
    .send({
      email: wardSecrets.wardEmail,
      profileName: wardSecrets.profileName,
      guardianAttested: true,
    })
    .expect(204);
  await background.flush();
  wardSecrets.setupToken = mail.lastToken(wardSecrets.wardEmail) ?? '';
  wardSecrets.setupTokenHash = createHash('sha256')
    .update(wardSecrets.setupToken, 'utf8')
    .digest('hex');
  wardSecrets.password = `mot de passe ${MARKER}`;

  const pre = await http.get('/api/v1/session').set(markedHeaders).expect(200);
  const presession =
    (pre.headers['set-cookie'] as unknown as string[] | undefined)
      ?.find((c) => c.startsWith(`${PRESESSION_COOKIE}=`))
      ?.split(';')[0] ?? '';
  const anonymous = {
    ...markedHeaders,
    Cookie: presession,
    'X-CSRF-Token': pre.body.csrfToken as string,
    Origin: 'http://localhost:3000',
    // API-16 : une clé neuve à chaque requête.
    get 'Idempotency-Key'() {
      return randomUUID();
    },
  };
  // Jeton forgé, puis installation légitime, puis rejeu : refus commun.
  await http
    .post('/api/v1/accounts/setup')
    .set(anonymous)
    .send({ token: randomBytes(32).toString('base64url'), password: wardSecrets.password })
    .expect(404);
  await http
    .post('/api/v1/accounts/setup')
    .set(anonymous)
    .send({ token: wardSecrets.setupToken, password: wardSecrets.password })
    .expect(204);
  await http
    .post('/api/v1/accounts/setup')
    .set(anonymous)
    .send({ token: wardSecrets.setupToken, password: wardSecrets.password })
    .expect(404);

  const ward = await prisma.account.findUniqueOrThrow({
    where: { email: wardSecrets.wardEmail },
    select: { id: true },
  });
  await http.get('/api/v1/account/wards').set(as(tutorSession)).expect(200);
  await http.get(`/api/v1/account/wards/${ward.id}`).set(as(tutorSession)).expect(200);
  await http
    .post(`/api/v1/account/wards/${ward.id}/password-reset`)
    .set(as(tutorSession))
    .expect(204);
  await http.post(`/api/v1/account/wards/${ward.id}/release`).set(as(tutorSession)).expect(204);
  await background.flush();
}

/**
 * Liens, cercle, invitations, blocage (tranche 6) : jeton d'invitation dans les corps, les
 * chemins et l'e-mail, adresse invitée, noms de profils porteurs du marqueur dans le cercle, les
 * liens et les blocages, jeton forgé (refus commun), marqueur enfant, validation parentale.
 */
async function playLinkScenario(app: INestApplication): Promise<void> {
  const http = request(app.getHttpServer());
  const prisma = app.get(PrismaService);
  const lifecycle = app.get(SessionLifecycle);

  const inviter = await createAccountWithProfile(prisma);
  const guest = await createAccountWithProfile(prisma);
  const kid = await createAccountWithProfile(prisma);
  await prisma.profile.update({
    where: { id: inviter.profileId },
    data: { displayName: `Invitant ${MARKER}` },
  });
  await prisma.profile.update({
    where: { id: guest.profileId },
    data: { displayName: `Invité ${MARKER}` },
  });
  await prisma.profile.update({
    where: { id: kid.profileId },
    data: { displayName: `Enfant ${MARKER}` },
  });
  let inviterSession = await signIn(app, inviter);
  const guestSession = await signIn(app, guest);
  const kidSession = await signIn(app, kid);
  const as = (signed: { cookie: string; csrf: string }) => ({
    ...markedHeaders,
    Cookie: `${signed.cookie}; session=${MARKER}`,
    'X-CSRF-Token': signed.csrf,
    Origin: 'http://localhost:3000',
    // API-16 : une clé neuve à chaque requête.
    get 'Idempotency-Key'() {
      return randomUUID();
    },
  });

  // LNK-01 : invitation avec adresse ; jeton rendu une fois, hash en base.
  linkSecrets.invitedEmail = `invite_${MARKER}@example.test`.toLowerCase();
  const created = await http
    .post('/api/v1/invitations')
    .set(as(inviterSession))
    .send({ email: linkSecrets.invitedEmail })
    .expect(201);
  linkSecrets.token = created.body.token as string;
  linkSecrets.tokenHash = createHash('sha256').update(linkSecrets.token, 'utf8').digest('hex');
  await http.get('/api/v1/invitations').set(as(inviterSession)).expect(200);

  // LNK-07 : jeton forgé porteur du marqueur, refus commun ; jeton légitime lu puis ouvert.
  await http
    .post('/api/v1/invitations/inspect')
    .set(as(guestSession))
    .send({ token: MARKER })
    .expect(400);
  await http
    .post('/api/v1/invitations/redeem')
    .set(as(guestSession))
    .send({ token: randomBytes(16).toString('base64url') })
    .expect(404);
  await http
    .post('/api/v1/invitations/inspect')
    .set(as(guestSession))
    .send({ token: linkSecrets.token })
    .expect(200);
  const linked = await http
    .post('/api/v1/invitations/redeem')
    .set(as(guestSession))
    .send({ token: linkSecrets.token })
    .expect(201);
  // Rejeu : refus commun, rien n'est consommé.
  await http
    .post('/api/v1/invitations/redeem')
    .set(as(guestSession))
    .send({ token: linkSecrets.token })
    .expect(404);

  // LNK-09 : cercle et liens, noms porteurs du marqueur.
  await http.get('/api/v1/circle').set(as(guestSession)).expect(200);
  await http.get('/api/v1/links').set(as(inviterSession)).expect(200);

  // LNK-05 : blocage (supprime le lien), liste, levée.
  await http
    .post('/api/v1/blocks')
    .set(as(guestSession))
    .send({ profileId: inviter.profileId })
    .expect(204);
  await http.get('/api/v1/blocks').set(as(guestSession)).expect(200);
  await http.delete(`/api/v1/blocks/${inviter.profileId}`).set(as(guestSession)).expect(204);
  expect(linked.body.linkId).toBeTruthy();

  // PRO-09 : marqueur enfant, après une ré-authentification (rotation réelle).
  const rotated = await lifecycle.rotate({
    id: inviterSession.sessionId,
    accountId: inviter.accountId,
    tokenHash: inviterSession.tokenHash,
  });
  inviterSession = sessionHeaders(
    app,
    rotated.token,
    rotated.record.tokenHash,
    inviterSession.sessionId,
    inviter.accountId,
    inviter.profileId,
  );
  // PRO-12 : le compte garde un adulte, sinon le marquage serait refusé (`GUARDIAN_REQUIRED`).
  const guardian = await http
    .post('/api/v1/account/profiles')
    .set(as(inviterSession))
    .send({ displayName: `Parent ${MARKER}` })
    .expect(201);
  await http
    .put(`/api/v1/account/profiles/${inviter.profileId}/child`)
    .set(as(inviterSession))
    .send({ isChild: true })
    .expect(204);
  // PRO-05 : un enfant n'invite pas par e-mail.
  await http
    .post('/api/v1/invitations')
    .set(as(inviterSession))
    .send({ email: linkSecrets.invitedEmail })
    .expect(403);

  // LNK-06 : lien d'un enfant en attente de validation par un profil non enfant du compte.
  const childInvitation = await http
    .post('/api/v1/invitations')
    .set(as(inviterSession))
    .send({})
    .expect(201);
  linkSecrets.childToken = childInvitation.body.token as string;
  const pending = await http
    .post('/api/v1/invitations/redeem')
    .set(as(kidSession))
    .send({ token: linkSecrets.childToken })
    .expect(201);
  await http
    .post('/api/v1/session/profile')
    .set(as(inviterSession))
    .send({ profileId: guardian.body.id as string })
    .expect(200);
  await http.get('/api/v1/links').set(as(inviterSession)).expect(200);
  await http
    .post(`/api/v1/links/${pending.body.linkId as string}/approve`)
    .set(as(inviterSession))
    .expect(204);
  await http
    .delete(`/api/v1/links/${pending.body.linkId as string}`)
    .set(as(inviterSession))
    .expect(204);
}

/**
 * Profils et PIN (tranche 5) : PIN dans les corps (juste, faux, réinitialisé), hash en base,
 * compteur de PIN-03 en SQL brut, nonce de déverrouillage en cookie, nom de profil porteur du
 * marqueur. Rien ne doit en sortir.
 */
async function playProfileScenario(app: INestApplication): Promise<void> {
  const http = request(app.getHttpServer());
  const prisma = app.get(PrismaService);
  const { accountId, profileId } = await createAccountWithProfile(prisma);
  let user = await signIn(app, { accountId, profileId });
  const headers = () => ({
    ...markedHeaders,
    Cookie: `${user.cookie}; session=${MARKER}`,
    'X-CSRF-Token': user.csrf,
    Origin: 'http://localhost:3000',
    // API-16 : une clé neuve à chaque requête.
    get 'Idempotency-Key'() {
      return randomUUID();
    },
  });
  pinSecrets.pin = randomPin();
  pinSecrets.wrongPin = randomPin();
  pinSecrets.resetPin = randomPin();

  // Espace Compte : profil créé avec un nom porteur du marqueur, liste des métadonnées.
  await http
    .post('/api/v1/account/profiles')
    .set(headers())
    .send({ displayName: `Profil ${MARKER}` })
    .expect(201);
  await http.get('/api/v1/account/profiles').set(headers()).expect(200);

  // PIN-04 : création du PIN, puis `EVERY_OPEN` (PATCH avec If-Match) et nom modifié.
  await http
    .put('/api/v1/profiles/me/pin')
    .set(headers())
    .send({ newPin: pinSecrets.pin })
    .expect(204);
  pinSecrets.pinHash =
    (await prisma.profile.findUniqueOrThrow({ where: { id: profileId } })).pinHash ?? '';
  // Revue SEC-40, C2-M3 : empreinte du PIN portée par le déverrouillage, écrite dans Redis.
  pinSecrets.pinStamp = createHash('sha256').update(pinSecrets.pinHash, 'utf8').digest('hex');
  await http
    .patch('/api/v1/profiles/me')
    .set(headers())
    .set('If-Match', '"1"')
    .send({ pinRelock: 'EVERY_OPEN', displayName: `Nom ${MARKER}` })
    .expect(200);

  // PRO-07 : PIN faux (compté en SQL brut), puis juste ; nonce de déverrouillage posé en cookie.
  await http
    .post('/api/v1/session/profile')
    .set(headers())
    .send({ profileId, pin: pinSecrets.wrongPin })
    .expect(422);
  const selected = await http
    .post('/api/v1/session/profile')
    .set(headers())
    .send({ profileId, pin: pinSecrets.pin })
    .expect(200);
  const unlockCookie = ([] as string[])
    .concat((selected.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
    .filter((cookie) => cookie.startsWith('__Host-lh_unlock='))
    .at(-1);
  pinSecrets.unlockNonce = decodeURIComponent(unlockCookie?.split(';')[0]?.split('=')[1] ?? '');
  await http
    .get('/api/v1/profiles/me')
    .set({ ...headers(), Cookie: `${user.cookie}; __Host-lh_unlock=${pinSecrets.unlockNonce}` })
    .expect(200);
  // OFF-26 (phase 6) : la clé de cache d'un profil à PIN ne sort que dans le corps de la réponse.
  const cacheKey = await http
    .get('/api/v1/profiles/me/cache-key')
    .set({ ...headers(), Cookie: `${user.cookie}; __Host-lh_unlock=${pinSecrets.unlockNonce}` })
    .expect(200);
  if (cacheKey.body.encrypted !== true) throw new Error('clé de cache attendue');
  pinSecrets.cacheKey = cacheKey.body.key as string;

  // PIN-04 : changement par l'ancien PIN, faux (compté) ; revue SEC-40, M1 : affaiblissement
  // du reverrouillage avec un PIN faux.
  const unlocked = () => ({
    ...headers(),
    Cookie: `${user.cookie}; __Host-lh_unlock=${pinSecrets.unlockNonce}`,
  });
  await http
    .put('/api/v1/profiles/me/pin')
    .set(unlocked())
    .send({ currentPin: pinSecrets.wrongPin, newPin: pinSecrets.resetPin })
    .expect(422);
  await http
    .patch('/api/v1/profiles/me')
    .set(unlocked())
    .set('If-Match', '"2"')
    .send({ pinRelock: 'NEVER', currentPin: pinSecrets.wrongPin })
    .expect(422);

  // PIN-03 (revue SEC-40, I4) : jusqu'au seuil, puis attente (429), ligne `pin.locked` et
  // e-mail au compte en tâche de fond.
  for (let i = 0; i < 3; i += 1) {
    await http
      .post('/api/v1/session/profile')
      .set(headers())
      .send({ profileId, pin: pinSecrets.wrongPin })
      .expect(422);
  }
  await http
    .post('/api/v1/session/profile')
    .set(headers())
    .send({ profileId, pin: pinSecrets.pin })
    .expect(429);
  await background.flush();
  if (background.failures.length > 0) throw new Error('tâche de fond en échec');
  if (!mail.sent.some((sent) => sent.subject.startsWith('Codes PIN'))) {
    throw new Error('avertissement PIN-03 absent');
  }

  // PIN-05 : ré-authentification (rotation réelle), réinitialisation (remet le compteur à zéro),
  // puis désactivation (nouvelle ré-authentification : la réinitialisation a verrouillé la
  // session, ce qui l'efface), verrouillage.
  const reauthenticate = async (): Promise<void> => {
    const rotated = await app.get(SessionLifecycle).rotate({
      id: user.sessionId,
      accountId,
      tokenHash: user.tokenHash,
    });
    user = sessionHeaders(
      app,
      rotated.token,
      rotated.record.tokenHash,
      user.sessionId,
      accountId,
      profileId,
    );
  };
  await reauthenticate();
  pinSecrets.reauthToken = user.token;
  await http
    .put(`/api/v1/account/profiles/${profileId}/pin/reset`)
    .set(headers())
    .send({ newPin: pinSecrets.resetPin })
    .expect(204);
  await http
    .post('/api/v1/session/profile')
    .set(headers())
    .send({ profileId, pin: pinSecrets.resetPin })
    .expect(200);
  await reauthenticate();
  await http.delete(`/api/v1/account/profiles/${profileId}/pin`).set(headers()).expect(204);
  await http.post('/api/v1/session/lock').set(headers()).expect(204);
}

/**
 * Google (tranche 4) : `code` et `state` dans la chaîne de requête d'un `GET`, affirmations de
 * Google en base, état du parcours dans Redis, ré-authentification. Rien ne doit en sortir.
 */
async function playGoogleScenario(app: INestApplication): Promise<void> {
  if (!provider) throw new Error('Fournisseur absent');
  const http = request(app.getHttpServer());
  const setCookies = (res: request.Response): string[] =>
    ([] as string[]).concat((res.headers['set-cookie'] as unknown as string[] | undefined) ?? []);
  const cookieOf = (res: request.Response, name: string): string =>
    setCookies(res)
      .find((cookie) => cookie.startsWith(`${name}=`))
      ?.split(';')[0] ?? '';

  const pre = await http.get('/api/v1/session').set(markedHeaders).expect(200);
  const presession = cookieOf(pre, '__Host-lh_presession');
  const before = {
    ...markedHeaders,
    Cookie: `${presession}; session=${MARKER}`,
    'X-CSRF-Token': pre.body.csrfToken as string,
    Origin: 'http://localhost:3000',
    // API-16 : une clé neuve à chaque requête.
    get 'Idempotency-Key'() {
      return randomUUID();
    },
  };
  googleSecrets.displayName = `Prénom ${MARKER} Google`;
  const started = await http
    .post('/api/v1/auth/google/start')
    .set(before)
    .send({
      registration: {
        displayName: googleSecrets.displayName,
        ageAttested: true,
        termsAccepted: true,
      },
    })
    .expect(200);
  // ADR 0015 : le départ tire une pré-session neuve, à laquelle le retour est lié.
  const startPresession = cookieOf(started, '__Host-lh_presession');
  googleSecrets.startPresession = decodeURIComponent(startPresession.split('=')[1] ?? '');
  before.Cookie = `${startPresession}; session=${MARKER}`;
  const url = new URL(started.body.authorizationUrl as string);
  googleSecrets.state = url.searchParams.get('state') ?? '';
  googleSecrets.nonce = url.searchParams.get('nonce') ?? '';
  googleSecrets.codeChallenge = url.searchParams.get('code_challenge') ?? '';
  googleSecrets.subject = `sub${randomBytes(12).toString('hex')}`;
  const email = `google_${MARKER}@gmail.test`;
  googleSecrets.googleEmail = email.toLowerCase();
  googleSecrets.clientSecret = provider.clientSecret;
  googleSecrets.code = provider.issueCode(url.href, { sub: googleSecrets.subject, email });

  // Retour forgé, porteur du marqueur partout : refusé, sans rien en dire.
  await http
    .get(
      `/api/v1/auth/google/callback?state=${MARKER}&code=${MARKER}&error=${MARKER}&error_description=${MARKER}`,
    )
    .set(before)
    .expect(303);
  // Revue SEC-40 de la tranche 4 (M7) : erreur inattendue sur le retour (500, rapport d'erreur),
  // dont le message reprend la chaîne de requête, comme le ferait une bibliothèque qui cite l'URL.
  const complete = vi
    .spyOn(app.get(CompleteGoogleFlow), 'execute')
    .mockImplementationOnce((input) =>
      Promise.reject(new Error(`Retour illisible : ${input.callbackQuery}`)),
    );
  await http
    .get(`/api/v1/auth/google/callback?state=${MARKER}&code=${MARKER}&iss=${MARKER}`)
    .set(before)
    .expect(500);
  complete.mockRestore();
  // Retour légitime, avec des paramètres que Google ajoute.
  const signedIn = await http
    .get(
      `/api/v1/auth/google/callback?state=${googleSecrets.state}&code=${googleSecrets.code}&scope=openid%20email&authuser=0&prompt=none`,
    )
    .set(before)
    .expect(303);
  expect(new URL(signedIn.headers.location as string).searchParams.get('status')).toBe('signed_in');
  googleSecrets.codeVerifier = provider.tokenRequests.at(-1)?.code_verifier ?? '';
  const sessionCookie = cookieOf(signedIn, '__Host-lh_session');
  googleSecrets.googleSession = decodeURIComponent(sessionCookie.split('=')[1] ?? '');

  // Ré-authentification par Google, puis association refusée (déjà associé).
  const status = await http.get('/api/v1/session').set({ Cookie: sessionCookie }).expect(200);
  const session = {
    ...markedHeaders,
    Cookie: `${sessionCookie}; session=${MARKER}`,
    'X-CSRF-Token': status.body.csrfToken as string,
    Origin: 'http://localhost:3000',
    // API-16 : une clé neuve à chaque requête.
    get 'Idempotency-Key'() {
      return randomUUID();
    },
  };
  const reauth = await http.post('/api/v1/auth/google/reauth').set(session).expect(200);
  const reauthUrl = new URL(reauth.body.authorizationUrl as string);
  googleSecrets.reauthState = reauthUrl.searchParams.get('state') ?? '';
  const reauthCode = provider.issueCode(reauthUrl.href, {
    sub: googleSecrets.subject,
    email,
    auth_time: Math.floor(Date.now() / 1000),
  });
  const reauthed = await http
    .get(`/api/v1/auth/google/callback?state=${googleSecrets.reauthState}&code=${reauthCode}`)
    .set(session)
    .expect(303);
  expect(new URL(reauthed.headers.location as string).searchParams.get('status')).toBe(
    'reauthenticated',
  );
  await http
    .get('/api/v1/account')
    .set({ Cookie: cookieOf(reauthed, '__Host-lh_session') })
    .expect(200);
}

/**
 * Comptes par mot de passe (tranche 2) : e-mail, mot de passe, nom et jetons passent par le corps,
 * la base (paramètres SQL), Redis (clés de limitation) et les e-mails ; rien ne doit en sortir.
 */
async function playAuthScenario(
  app: INestApplication,
  presessionCsrf: string,
  presessionCookie: string,
): Promise<void> {
  const http = request(app.getHttpServer());
  // Compteurs de limitation des exécutions précédentes (même adresse de test).
  const redis = await app.get(RedisService).ready();
  const stale = await redis.keys('rl*');
  if (stale.length > 0) await redis.del(...stale);

  const email = `${MARKER}@lahotte.test`;
  const password = `phrase ${MARKER} secrète`;
  const newPassword = `nouvelle ${MARKER} phrase`;
  authSecrets.email = email.toLowerCase();
  authSecrets.password = password;
  authSecrets.newPassword = newPassword;
  const before = {
    ...markedHeaders,
    Cookie: `${presessionCookie}; session=${MARKER}`,
    'X-CSRF-Token': presessionCsrf,
    Origin: 'http://localhost:3000',
    // API-16 : une clé neuve à chaque requête.
    get 'Idempotency-Key'() {
      return randomUUID();
    },
  };

  await http
    .post('/api/v1/auth/register')
    .set(before)
    .send({ email, password, displayName: `Nom ${MARKER}`, ageAttested: true, termsAccepted: true })
    .expect(202);
  await background.flush();
  authSecrets.verifyToken = mail.lastToken(email.toLowerCase()) ?? '';
  await http
    .post('/api/v1/auth/email/verify')
    .set(before)
    .send({ token: authSecrets.verifyToken })
    .expect(204);

  // Échec (journal de sécurité, compteurs), puis succès.
  await http
    .post('/api/v1/auth/login')
    .set(before)
    .send({ email, password: `faux ${MARKER} mot` })
    .expect(401);
  const login = await http
    .post('/api/v1/auth/login')
    .set(before)
    .send({ email, password })
    .expect(200);
  const sessionCookie = ([] as string[])
    .concat((login.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
    .find((cookie) => cookie.startsWith('__Host-lh_session='));
  authSecrets.loginSession = decodeURIComponent(sessionCookie?.split(';')[0]?.split('=')[1] ?? '');

  // Réinitialisation : jeton par e-mail, puis confirmation ; jeton forgé refusé (400).
  await http.post('/api/v1/auth/password/reset').set(before).send({ email }).expect(202);
  await background.flush();
  authSecrets.resetToken = mail.lastToken(email.toLowerCase()) ?? '';
  await http
    .post('/api/v1/auth/password/reset/confirm')
    .set(before)
    .send({ token: authSecrets.resetToken, newPassword })
    .expect(204);
  await http
    .post('/api/v1/auth/password/reset/confirm')
    .set(before)
    .send({ token: MARKER, newPassword })
    .expect(400);

  // Espace Compte : ré-authentification, changement d'e-mail (nouvelle adresse en tâche de fond),
  // changement de mot de passe, révocation d'une session inconnue, confirmation puis annulation.
  const sessionOf = (res: request.Response): Record<string, string> => {
    const token = ([] as string[])
      .concat((res.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
      .find((cookie) => cookie.startsWith('__Host-lh_session='))
      ?.split(';')[0];
    return {
      ...markedHeaders,
      Cookie: `${token ?? ''}; session=${MARKER}`,
      'X-CSRF-Token': res.body.csrfToken as string,
      Origin: 'http://localhost:3000',
      // API-16 : une clé neuve à chaque requête.
      get 'Idempotency-Key'() {
        return randomUUID();
      },
    };
  };
  const relogged = await http
    .post('/api/v1/auth/login')
    .set(before)
    .send({ email, password: newPassword })
    .expect(200);
  const reauthed = await http
    .post('/api/v1/auth/reauth')
    .set(sessionOf(relogged))
    .send({ password: newPassword })
    .expect(200);
  const account = sessionOf(reauthed);
  const otherEmail = `autre_${MARKER}@lahotte.test`;
  authSecrets.otherEmail = otherEmail.toLowerCase();
  await http.put('/api/v1/auth/email').set(account).send({ email: otherEmail }).expect(202);
  await background.flush();
  authSecrets.cancelToken = mail.lastToken(email.toLowerCase()) ?? '';
  authSecrets.changeToken = mail.lastToken(otherEmail.toLowerCase()) ?? '';
  const thirdPassword = `troisième ${MARKER} phrase`;
  authSecrets.thirdPassword = thirdPassword;
  const changed = await http
    .put('/api/v1/auth/password')
    .set(account)
    .send({ newPassword: thirdPassword })
    .expect(200);
  await http.delete(`/api/v1/sessions/${randomUUID()}`).set(sessionOf(changed)).expect(404);

  // Second facteur (tranche 3) : secret, codes de secours, pré-authentification et appareil de
  // confiance passent par le corps, la base, Redis et les cookies ; rien ne doit en sortir.
  const totpSession = sessionOf(
    await http
      .post('/api/v1/auth/reauth')
      .set(sessionOf(changed))
      .send({ password: thirdPassword })
      .expect(200),
  );
  const enrolled = await http.post('/api/v1/auth/totp/enroll').set(totpSession).expect(200);
  secondFactorSecrets.totpSecret = enrolled.body.secret as string;
  const activated = await http
    .post('/api/v1/auth/totp/activate')
    .set(totpSession)
    .send({ code: await generate({ secret: secondFactorSecrets.totpSecret }) })
    .expect(200);
  const recoveryCodes = activated.body.recoveryCodes as string[];
  secondFactorSecrets.recoveryCode = recoveryCodes[0] ?? '';
  secondFactorSecrets.recoveryCodeRaw = secondFactorSecrets.recoveryCode.replace(/-/g, '');
  secondFactorSecrets.unusedRecoveryCode = (recoveryCodes[1] ?? '').replace(/-/g, '');
  const pendingLogin = await http
    .post('/api/v1/auth/login')
    .set(before)
    .send({ email, password: thirdPassword })
    .expect(200);
  const pendingCookie = ([] as string[])
    .concat((pendingLogin.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
    .find((cookie) => cookie.startsWith('__Host-lh_pending='))
    ?.split(';')[0];
  secondFactorSecrets.pendingToken = decodeURIComponent(pendingCookie?.split('=')[1] ?? '');
  const pending = { ...before, Cookie: `${before.Cookie}; ${pendingCookie ?? ''}` };
  // Code porteur du marqueur (refusé par la validation), puis code faux (compté), puis juste.
  await http.post('/api/v1/auth/totp/verify').set(pending).send({ code: MARKER }).expect(400);
  await http.post('/api/v1/auth/totp/verify').set(pending).send({ code: '000000' }).expect(401);
  const trusted = await http
    .post('/api/v1/auth/totp/verify')
    .set(pending)
    .send({ code: secondFactorSecrets.recoveryCode, trustDevice: true })
    .expect(200);
  const deviceCookie = ([] as string[])
    .concat((trusted.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
    .find((cookie) => cookie.startsWith('__Host-lh_device='))
    ?.split(';')[0];
  secondFactorSecrets.deviceToken = decodeURIComponent(deviceCookie?.split('=')[1] ?? '');
  const trustedSession = sessionOf(trusted);
  const devices = await http
    .get('/api/v1/trusted-devices')
    .set({ ...trustedSession, Cookie: `${trustedSession.Cookie ?? ''}; ${deviceCookie ?? ''}` })
    .expect(200);
  await http.get('/api/v1/account').set(trustedSession).expect(200);
  await http
    .delete(`/api/v1/trusted-devices/${(devices.body.items as { id: string }[])[0]?.id ?? ''}`)
    .set(trustedSession)
    .expect(204);

  await http
    .post('/api/v1/auth/email/verify')
    .set(before)
    .send({ token: authSecrets.changeToken })
    .expect(204);
  await http
    .post('/api/v1/auth/email/cancel')
    .set(before)
    .send({ token: authSecrets.cancelToken })
    .expect(204);
  await background.flush();
  expect(background.failures).toEqual([]);
}

describe('OBS-26 non-fuite de la télémétrie, application montée', () => {
  it('le test parle bien aux faux récepteurs', () => {
    expect(leakTelemetryEnv.OTEL_EXPORTER_OTLP_ENDPOINT).toBe(receiverUrl);
  });

  it('journaux (OBS-01, OBS-21, OBS-45) : gabarit de route, erreur sans message', () => {
    const lines = logLines.map((line) => JSON.parse(line) as Record<string, unknown>);
    const routes = lines.map((line) => line.route);
    expect(routes).toContain('/api/v1/links/:id');
    expect(routes).toContain('/api/v1/_leak/boom');
    const errTypes = lines.map((line) => (line.err as { type?: string } | undefined)?.type);
    expect(errTypes).toContain('TypeError');
    expect(lines.some((line) => typeof line.trace_id === 'string')).toBe(true);

    expect(findMarker(logLines.join(''))).toBeUndefined();
  });

  it('sortie du processus hors pino (console, stdout, stderr) : rien du marqueur', () => {
    const text = output.text();
    for (const channel of ['stdout', 'stderr', 'console']) {
      expect(text).toContain(`${CAPTURE_PROBE}:${channel}`);
    }
    expect(findMarker(text)).toBeUndefined();
  });

  it('spans (OBS-22, OBS-23, OBS-29) : requêtes HTTP et Prisma tracées, sans contenu', () => {
    const traces = bodies('traces');
    expect(traces).toContain('/api/v1/_leak/boom');
    expect(traces).toContain('/api/v1/links/:id');
    expect(traces).toMatch(/prisma:engine:db_query/);
    expect(traces).toContain('leak-span-context');

    expect(findMarker(traces)).toBeUndefined();
  });

  it('métriques (OBS-20) : compteurs présents, étiquettes interdites retirées', () => {
    const metrics = bodies('metrics');
    expect(metrics).toContain('wishlist.domain_errors');
    expect(metrics).toContain('LEAK_TEST');
    expect(metrics).toContain('"conflict"');
    // La liste blanche laisse passer les étiquettes de l'instrumentation HTTP (gabarit de route).
    expect(metrics).toContain('http.server.request.duration');
    expect(metrics).toContain('/api/v1/links/:id');
    // Ni clé libre, ni nom hors liste, ni hôte d'un appel sortant (`server.address`, posé par la
    // métrique client de l'instrumentation HTTP).
    expect(metrics).not.toContain('"liste"');
    expect(metrics).not.toContain('wishlist.part');
    expect(metrics).not.toContain('wishlist.liste_');
    expect(metrics).not.toContain('server.address');

    expect(findMarker(metrics)).toBeUndefined();
  });

  it('SentryErrorReporter (OBS-45) : le SDK ne reçoit qu’une copie nettoyée', () => {
    expect(handedToSdk).toHaveLength(3);
    expect(findMarker(handedToSdk.join('\n'))).toBeUndefined();
  });

  it('événements d’erreur (OBS-25, OBS-28, OBS-45) : un par 5xx, rien de la requête', () => {
    const events = errorEvents();
    // Une par 5xx, et ce sont bien elles : la route `boom`, la requête SQL refusée et le retour
    // Google en échec (M7). L'exception principale est la dernière de `values` (les causes la
    // précèdent).
    const mainTypes = events.map((event) => event.exception?.values?.at(-1)?.type).sort();
    expect(mainTypes).toEqual(['Error', 'PrismaClientKnownRequestError', 'TypeError']);
    // `beforeSend` reconstruit l'événement en liste blanche : ni requête, ni utilisateur, ni
    // `extra`, ni nom de machine, ni transaction.
    const keys = new Set(events.flatMap((event) => Object.keys(event)));
    expect([...keys].filter((key) => !ALLOWED_EVENT_KEYS.has(key))).toEqual([]);

    expect(findMarker(bodies('errors'))).toBeUndefined();
  });

  it('OBS-12 : l’événement d’erreur porte le trace_id d’une trace exportée', () => {
    const traces = bodies('traces');
    const traceIds = errorEvents().map((event) => event.contexts?.trace?.trace_id);
    expect(traceIds.length).toBeGreaterThan(0);
    for (const traceId of traceIds) {
      expect(traceId).toMatch(/^[0-9a-f]{32}$/);
      expect(traces).toContain(traceId);
    }
  });

  it('appel sortant (OBS-29) : traceparent propagé, rien du client (tracestate, baggage)', () => {
    const outbound = records.filter((record) => record.channel === 'outbound');
    expect(outbound).toHaveLength(1);
    const headers = JSON.parse(outbound[0]?.body ?? '{}') as Record<string, string>;
    // Même trace que le client (corrélation), nouveau span parent.
    expect(headers.traceparent).toMatch(new RegExp(`^00-${CLIENT_TRACE_ID}-[0-9a-f]{16}-01$`));
    expect(headers).not.toHaveProperty('tracestate');
    expect(headers).not.toHaveProperty('baggage');
    expect(headers).not.toHaveProperty('sentry-trace');
    expect(findMarker(outbound[0]?.body ?? '')).toBeUndefined();
  });

  it('ADR 0013 : jeton, hash, cookies, X-CSRF-Token et pré-session absents de toute sortie', () => {
    expect(Object.keys(sessionSecrets).sort()).toEqual(
      ['csrf', 'presessionCsrf', 'presessionId', 'token', 'tokenHash'].sort(),
    );
    const everything = [
      logLines.join(''),
      output.text(),
      handedToSdk.join('\n'),
      records.map((record) => record.body).join('\n'),
    ].join('\n');
    for (const [name, secret] of Object.entries(sessionSecrets)) {
      expect(secret.length).toBeGreaterThan(20);
      expect({ name, leaked: everything.includes(secret) }).toEqual({ name, leaked: false });
    }
  });

  it('SEC-31, ADR 0013 : e-mail, mots de passe et jetons d’authentification absents de toute sortie', () => {
    expect(Object.keys(authSecrets).sort()).toEqual(
      [
        'cancelToken',
        'changeToken',
        'email',
        'loginSession',
        'newPassword',
        'otherEmail',
        'password',
        'resetToken',
        'thirdPassword',
        'verifyToken',
      ].sort(),
    );
    const everything = [
      logLines.join(''),
      output.text(),
      handedToSdk.join('\n'),
      records.map((record) => record.body).join('\n'),
    ].join('\n');
    // Les routes d'authentification ont bien été tracées (pas de faux vert).
    for (const route of ['/api/v1/auth/login', '/api/v1/auth/email', '/api/v1/sessions/:id']) {
      expect(bodies('traces')).toContain(route);
    }
    for (const [name, secret] of Object.entries(authSecrets)) {
      expect(secret.length).toBeGreaterThan(20);
      expect({ name, leaked: everything.includes(secret) }).toEqual({ name, leaked: false });
    }
  });

  it('AUTH-10 à AUTH-12, SEC-22 : secret TOTP, codes de secours et jetons du second facteur absents de toute sortie', () => {
    expect(Object.keys(secondFactorSecrets).sort()).toEqual(
      [
        'deviceToken',
        'pendingToken',
        'recoveryCode',
        'recoveryCodeRaw',
        'totpSecret',
        'unusedRecoveryCode',
      ].sort(),
    );
    const everything = [
      logLines.join(''),
      output.text(),
      handedToSdk.join('\n'),
      records.map((record) => record.body).join('\n'),
    ].join('\n');
    // Les routes du second facteur ont bien été tracées (pas de faux vert).
    for (const route of [
      '/api/v1/auth/totp/verify',
      '/api/v1/auth/totp/activate',
      '/api/v1/trusted-devices/:id',
    ]) {
      expect(bodies('traces')).toContain(route);
    }
    for (const [name, secret] of Object.entries(secondFactorSecrets)) {
      expect(secret.length).toBeGreaterThanOrEqual(16);
      expect({ name, leaked: everything.includes(secret) }).toEqual({ name, leaked: false });
    }
  });

  it('AUTH-03, ADR 0013 : code, state, nonce, PKCE, secret du client et affirmations de Google absents de toute sortie', () => {
    expect(Object.keys(googleSecrets).sort()).toEqual(
      [
        'clientSecret',
        'code',
        'codeChallenge',
        'codeVerifier',
        'displayName',
        'googleEmail',
        'googleSession',
        'nonce',
        'reauthState',
        'startPresession',
        'state',
        'subject',
      ].sort(),
    );
    const everything = [
      logLines.join(''),
      output.text(),
      handedToSdk.join('\n'),
      records.map((record) => record.body).join('\n'),
    ].join('\n');
    // Les routes Google ont bien été tracées (pas de faux vert).
    for (const route of [
      '/api/v1/auth/google/start',
      '/api/v1/auth/google/callback',
      '/api/v1/auth/google/reauth',
    ]) {
      expect(bodies('traces')).toContain(route);
    }
    for (const [name, secret] of Object.entries(googleSecrets)) {
      expect(secret.length).toBeGreaterThanOrEqual(16);
      expect({ name, leaked: everything.includes(secret) }).toEqual({ name, leaked: false });
    }
  });

  it('PIN-01 à PIN-07, OFF-26 : PIN, hash, nonce de déverrouillage, clé de cache absents de toute sortie', () => {
    expect(Object.keys(pinSecrets).sort()).toEqual(
      [
        'cacheKey',
        'invitationPin',
        'pin',
        'transferPin',
        'pinHash',
        'pinStamp',
        'reauthToken',
        'resetPin',
        'unlockNonce',
        'wrongPin',
      ].sort(),
    );
    const everything = [
      logLines.join(''),
      output.text(),
      handedToSdk.join('\n'),
      records.map((record) => record.body).join('\n'),
    ].join('\n');
    // Les routes des profils ont bien été tracées (pas de faux vert).
    for (const route of [
      '/api/v1/session/profile',
      '/api/v1/profiles/me/pin',
      '/api/v1/profiles/me/cache-key',
      '/api/v1/account/profiles/:id/pin/reset',
      '/api/v1/account/profiles/:id/pin',
    ]) {
      expect(bodies('traces')).toContain(route);
    }
    for (const name of ['pin', 'wrongPin', 'resetPin', 'invitationPin', 'transferPin']) {
      const pin = pinSecrets[name] ?? '';
      expect(pin).toMatch(/^[0-9]{8}$/);
      const leaked = new RegExp(`(?<!\\d)${pin}(?!\\d)`).test(everything);
      expect({ name, leaked }).toEqual({ name, leaked: false });
    }
    for (const name of ['pinHash', 'pinStamp', 'unlockNonce', 'reauthToken', 'cacheKey']) {
      const secret = pinSecrets[name] ?? '';
      expect(secret.length).toBeGreaterThan(20);
      expect({ name, leaked: everything.includes(secret) }).toEqual({ name, leaked: false });
    }
    // OBS-02 : les refus d'autorisation (PIN faux, profil verrouillé) sont comptés.
    expect(bodies('metrics')).toContain('wishlist.authorization_denied');
    expect(bodies('metrics')).toContain('PIN_RATE_LIMITED');
  });

  it('LNK-01 à LNK-09 : jeton d’invitation, hash, adresse invitée absents de toute sortie', () => {
    expect(Object.keys(linkSecrets).sort()).toEqual(
      ['childToken', 'invitedEmail', 'token', 'tokenHash'].sort(),
    );
    const everything = [
      logLines.join(''),
      output.text(),
      handedToSdk.join('\n'),
      records.map((record) => record.body).join('\n'),
    ].join('\n');
    // Les routes des liens ont bien été tracées (pas de faux vert).
    for (const route of [
      '/api/v1/invitations',
      '/api/v1/invitations/redeem',
      '/api/v1/circle',
      '/api/v1/links/:id/approve',
      '/api/v1/blocks',
      '/api/v1/account/profiles/:id/child',
    ]) {
      expect(bodies('traces')).toContain(route);
    }
    for (const [name, secret] of Object.entries(linkSecrets)) {
      expect(secret.length).toBeGreaterThanOrEqual(16);
      expect({ name, leaked: everything.includes(secret) }).toEqual({ name, leaked: false });
    }
  });

  it('PRO-15, PRO-16 : adresse, nom, lien d’installation, mot de passe absents de toute sortie', () => {
    expect(Object.keys(wardSecrets).sort()).toEqual(
      ['password', 'profileName', 'setupToken', 'setupTokenHash', 'wardEmail'].sort(),
    );
    const everything = [
      logLines.join(''),
      output.text(),
      handedToSdk.join('\n'),
      records.map((record) => record.body).join('\n'),
    ].join('\n');
    // Les routes de la tutelle ont bien été tracées (pas de faux vert).
    for (const route of [
      '/api/v1/account/wards',
      '/api/v1/accounts/setup',
      '/api/v1/account/wards/:id/password-reset',
      '/api/v1/account/wards/:id/release',
    ]) {
      expect(bodies('traces')).toContain(route);
    }
    for (const [name, secret] of Object.entries(wardSecrets)) {
      expect(secret.length).toBeGreaterThanOrEqual(16);
      expect({ name, leaked: everything.includes(secret) }).toEqual({ name, leaked: false });
    }
  });

  it('PRO-10, PRO-11 : adresse du profil, jetons, nom saisi absents de toute sortie', () => {
    expect(Object.keys(profileInvitationSecrets).sort()).toEqual(
      ['displayName', 'profileEmail', 'token', 'verifyToken'].sort(),
    );
    const everything = [
      logLines.join(''),
      output.text(),
      handedToSdk.join('\n'),
      records.map((record) => record.body).join('\n'),
    ].join('\n');
    for (const route of [
      '/api/v1/profiles/me/email',
      '/api/v1/profiles/email/verify',
      '/api/v1/invitations/profile/inspect',
      '/api/v1/invitations/profile/accept',
    ]) {
      expect(bodies('traces')).toContain(route);
    }
    for (const [name, secret] of Object.entries(profileInvitationSecrets)) {
      expect(secret.length).toBeGreaterThanOrEqual(16);
      expect({ name, leaked: everything.includes(secret) }).toEqual({ name, leaked: false });
    }
  });

  it('PRO-12, PRO-13 : jeton de passage, adresse du détachement, lien d’installation absents', () => {
    expect(Object.keys(transferSecrets).sort()).toEqual(
      ['detachEmail', 'setupToken', 'transferToken'].sort(),
    );
    const everything = [
      logLines.join(''),
      output.text(),
      handedToSdk.join('\n'),
      records.map((record) => record.body).join('\n'),
    ].join('\n');
    for (const route of [
      '/api/v1/account/profiles/:id/transfer',
      '/api/v1/profiles/me/transfer/consent',
      '/api/v1/account/transfers/accept',
    ]) {
      expect(bodies('traces')).toContain(route);
    }
    for (const [name, secret] of Object.entries(transferSecrets)) {
      expect(secret.length).toBeGreaterThanOrEqual(16);
      expect({ name, leaked: everything.includes(secret) }).toEqual({ name, leaked: false });
    }
  });

  it('ADR 0013, OBS-23 : commandes Redis tracées sans clé ni argument (sérialiseur de telemetry.ts, puis scrub)', () => {
    const traces = bodies('traces');
    // Spans `mget`, `eval` et `set` présents : l'instrumentation s'applique (pas de faux vert).
    for (const command of ['mget', 'eval', 'set']) {
      expect(traces).toContain(`"stringValue":"${command}"`);
    }
    expect(traces).not.toContain('sess:');
    expect(traces).not.toContain('sess-revoked:');
  });

  it('aucun autre canal, et aucun marqueur nulle part', () => {
    expect(
      records.filter(
        (record) => !['traces', 'metrics', 'errors', 'outbound'].includes(record.channel),
      ),
    ).toEqual([]);
    expect(findMarker(records.map((record) => record.body).join('\n'))).toBeUndefined();
  });
});

/**
 * Phase 2 (tranche 11) : fiches, listes, éléments, règles, répertoire, extraction. Titres, notes,
 * descriptions, URL d'article et montants portent le marqueur ; l'extraction par lien s'exécute dans
 * la file du processus (fetcher absent : `UNAVAILABLE`, compté par code seulement).
 */
async function playCatalogScenario(app: INestApplication): Promise<void> {
  const http = request(app.getHttpServer());
  const prisma = app.get(PrismaService);
  const owner = await createAccountWithProfile(prisma);
  const friend = await createAccountWithProfile(prisma);
  const [a, b] = [owner.profileId, friend.profileId].sort();
  await prisma.profileLink.create({
    data: {
      id: randomUUID(),
      profileAId: a!,
      profileBId: b!,
      status: 'ACCEPTED',
      requestedBy: a!,
      aGuardianRequired: false,
      bGuardianRequired: false,
    },
  });
  const headersOf = async (account: { accountId: string; profileId: string }) => {
    const signed = await signIn(app, account);
    return {
      ...markedHeaders,
      Cookie: `${signed.cookie}; session=${MARKER}`,
      'X-CSRF-Token': signed.csrf,
      Origin: 'http://localhost:3000',
      // API-16 : une clé neuve à chaque requête.
      get 'Idempotency-Key'() {
        return randomUUID();
      },
    };
  };
  const me = await headersOf(owner);
  const them = await headersOf(friend);

  const product = await http
    .post('/api/v1/products')
    .set(me)
    .send({
      title: `Vélo ${MARKER}`,
      description: `Pour ${MARKER}`,
      merchant: `Boutique ${MARKER}`,
      sourceUrl: `https://boutique.example/velo?ref=${MARKER}`,
      unitPriceMinor: AMOUNT_MARKER,
    })
    .expect(201);
  const productId = product.body.id as string;
  await http
    .post('/api/v1/products')
    .set(me)
    .send({ url: `https://boutique.example/${MARKER}?utm_source=${MARKER}` })
    .expect(201);

  const list = await http
    .post('/api/v1/lists')
    .set(me)
    .send({ type: 'WISHLIST', title: `Liste ${MARKER}`, description: `Noël ${MARKER}` })
    .expect(201);
  const listId = list.body.id as string;
  const item = await http
    .post(`/api/v1/lists/${listId}/items`)
    .set(me)
    .send({ productId, note: `Taille ${MARKER}`, unitPriceMinor: AMOUNT_MARKER })
    .expect(201);
  const itemId = item.body.id as string;
  await http
    .put(`/api/v1/items/${itemId}/visibility`)
    .set({ ...me, 'If-Match': '1' })
    .send({ mode: 'EXCEPT', profileIds: [friend.profileId] })
    .expect(200);
  await http.get(`/api/v1/lists/${listId}/items`).set(me).expect(200);
  await http.get(`/api/v1/lists/${listId}/visibility-log`).set(me).expect(200);
  // Refus : élément caché à l'ami (404), liste inconnue, règle par un autre (403).
  await http.get(`/api/v1/items/${itemId}`).set(them).expect(404);
  await http.get(`/api/v1/lists/${randomUUID()}?q=${MARKER}`).set(them).expect(404);
  await http
    .put(`/api/v1/products/${productId}/share`)
    .set(me)
    .send({ level: 'CIRCLE' })
    .expect(422);
  await http
    .put(`/api/v1/products/${productId}/share`)
    .set(me)
    .send({ level: 'CIRCLE', hiddenItemChoice: 'MAKE_VISIBLE_TO_ALL' })
    .expect(200);
  await http.get(`/api/v1/directory?q=${MARKER}`).set(them).expect(200);
  await http.post(`/api/v1/directory/${productId}/copy`).set(them).expect(201);
}

/**
 * Phase 3 (tranche 3) : événements, invitations, liens. Titre, lieu et description portent le
 * marqueur ; le jeton d'un lien aussi, refusé (temps plancher) puis accepté ; l'e-mail neutre part
 * en tâche de fond (EVT-15).
 */
async function playEventsScenario(app: INestApplication): Promise<void> {
  const http = request(app.getHttpServer());
  const prisma = app.get(PrismaService);
  const owner = await createAccountWithProfile(prisma);
  const friend = await createAccountWithProfile(prisma);
  const guest = await createAccountWithProfile(prisma);
  const [a, b] = [owner.profileId, friend.profileId].sort();
  await prisma.profileLink.create({
    data: {
      id: randomUUID(),
      profileAId: a!,
      profileBId: b!,
      status: 'ACCEPTED',
      requestedBy: a!,
      aGuardianRequired: false,
      bGuardianRequired: false,
    },
  });
  const headersOf = async (account: { accountId: string; profileId: string }) => {
    const signed = await signIn(app, account);
    return {
      ...markedHeaders,
      Cookie: `${signed.cookie}; session=${MARKER}`,
      'X-CSRF-Token': signed.csrf,
      Origin: 'http://localhost:3000',
      // API-16 : une clé neuve à chaque requête.
      get 'Idempotency-Key'() {
        return randomUUID();
      },
    };
  };
  const me = await headersOf(owner);
  const them = await headersOf(friend);
  const outsider = await headersOf(guest);

  const event = await http
    .post('/api/v1/events')
    .set(me)
    .send({
      title: `Noël ${MARKER}`,
      date: '2027-12-24',
      type: 'CHRISTMAS',
      place: `Chez ${MARKER}`,
      description: `Apporter ${MARKER}`,
      suggestedBudgetMinor: AMOUNT_MARKER,
    })
    .expect(201);
  const eventId = event.body.id as string;
  await http
    .post(`/api/v1/events/${eventId}/participants`)
    .set(me)
    .send({ profileIds: [friend.profileId] })
    .expect(200);
  await http.put(`/api/v1/events/${eventId}/rsvp`).set(them).send({ rsvp: 'YES' }).expect(200);
  const link = await http.post(`/api/v1/events/${eventId}/links`).set(me).send({}).expect(201);
  const token = link.body.token as string;
  // Refus au temps plancher (jeton bien formé mais inconnu), puis aperçu et inscription.
  await http
    .post('/api/v1/events/links/redeem')
    .set(outsider)
    .send({ token: `${token.slice(0, 21)}${token.endsWith('A') ? 'B' : 'A'}` })
    .expect(404);
  await http.post('/api/v1/events/links/inspect').set(outsider).send({ token }).expect(200);
  await http.post('/api/v1/events/links/redeem').set(outsider).send({ token }).expect(200);
  await http
    .patch(`/api/v1/events/${eventId}`)
    .set({ ...me, 'If-Match': String(event.body.version) })
    .send({ title: `Réveillon ${MARKER}` })
    .expect(200);
  await http.get(`/api/v1/events/${randomUUID()}?q=${MARKER}`).set(them).expect(404);
  await http.get('/api/v1/events').set(them).expect(200);

  // Tranche 5 : reprise (EVT-22, EVT-27) et pioche (EVT-20), notes et recherche marquées.
  const mine = await http.get(`/api/v1/lists?eventId=${eventId}`).set(me).expect(200);
  const ownList = (mine.body.items as { id: string; view: string }[]).find(
    (l) => l.view === 'recipient',
  )!;
  const productRes = await http
    .post('/api/v1/products')
    .set(me)
    .send({ title: `Lampe ${MARKER}`, unitPriceMinor: AMOUNT_MARKER })
    .expect(201);
  const oldItem = await http
    .post(`/api/v1/lists/${ownList.id}/items`)
    .set(me)
    .send({ productId: productRes.body.id as string, note: `Note ${MARKER}` })
    .expect(201);
  await prisma.event.update({ where: { id: eventId }, data: { date: new Date('2025-12-24') } });
  const next = await http
    .post('/api/v1/events')
    .set(me)
    .send({ title: `Suivant ${MARKER}`, date: '2027-12-24', type: 'CHRISTMAS' })
    .expect(201);
  const nextId = next.body.id as string;
  const nextLists = await http.get(`/api/v1/lists?eventId=${nextId}`).set(me).expect(200);
  const nextList = (nextLists.body.items as { id: string }[])[0]!;
  await http.get(`/api/v1/events/${nextId}/carry-over`).set(me).expect(200);
  await http
    .post(`/api/v1/events/${nextId}/carry-over`)
    .set(me)
    .send({ listId: nextList.id, itemIds: [oldItem.body.id as string] })
    .expect(201);
  await http.get(`/api/v1/events/${nextId}/ideas?q=${MARKER}`).set(me).expect(200);
}
