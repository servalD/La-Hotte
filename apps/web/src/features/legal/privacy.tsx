import Link from 'next/link';
import { legalIdentity } from './legal-config';
import { LegalShell } from './legal-shell';

/** Politique de confidentialité, RGPD art. 13 (LEG-02, docs/spec/09 RGPD-01 à RGPD-13). */
export function Privacy() {
  const id = legalIdentity();
  return (
    <LegalShell title="Politique de confidentialité">
      <section>
        <p>
          La Hotte n’a pas de publicité, ne revend aucune donnée et n’utilise aucun traceur
          publicitaire ni outil d’analyse d’audience tiers. Cette page explique, simplement, quelles
          données sont traitées, pourquoi, par qui, combien de temps, et comment exercer vos droits.
        </p>
      </section>

      <section>
        <h2>1. Responsable du traitement</h2>
        <p>
          <strong>{id.publisherName}</strong>, personne physique, éditeur de La Hotte ({id.siteUrl}
          ). Adresse : {id.publisherAddress}. Contact pour toute question sur vos données :{' '}
          <a href={`mailto:${id.contactEmail}`}>{id.contactEmail}</a>. Il n’y a pas de délégué à la
          protection des données (non obligatoire pour ce service).
        </p>
      </section>

      <section>
        <h2>2. Les données traitées, pourquoi, sur quel fondement, combien de temps</h2>
        <table>
          <thead>
            <tr>
              <th>Données</th>
              <th>Finalité</th>
              <th>Fondement</th>
              <th>Conservation</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                Adresse e-mail, mot de passe (haché, jamais en clair), second facteur (secret
                chiffré)
              </td>
              <td>
                Créer et sécuriser votre compte, vous connecter, vous écrire (vérification,
                sécurité)
              </td>
              <td>Exécution du contrat (conditions d’utilisation)</td>
              <td>Tant que le compte existe ; suppression sous 30 jours après la demande</td>
            </tr>
            <tr>
              <td>Nom affiché, couleur, langue, fuseau horaire, devise des profils</td>
              <td>Faire fonctionner et personnaliser le service</td>
              <td>Exécution du contrat</td>
              <td>Tant que le profil existe</td>
            </tr>
            <tr>
              <td>
                Contenus : listes, fiches d’articles (titre, description, prix, marchand, lien,
                image), notes, commentaires, événements, participations, invitations
              </td>
              <td>
                Fournir le service (partager ses envies, réserver, organiser, tenir un compte)
              </td>
              <td>Exécution du contrat</td>
              <td>
                Tant que vous les gardez ; corbeille 30 jours ; invitations expirées 30 jours ;
                écritures de compte impliquant des tiers conservées anonymisées après suppression
              </td>
            </tr>
            <tr>
              <td>Photos ajoutées (métadonnées supprimées à l’envoi)</td>
              <td>Illustrer vos articles, remplir une fiche</td>
              <td>Exécution du contrat</td>
              <td>Tant que la fiche existe</td>
            </tr>
            <tr>
              <td>Journal de sécurité : événements de connexion, adresse IP, navigateur</td>
              <td>Sécurité du service, détection des abus et des accès frauduleux, preuve</td>
              <td>Intérêt légitime (sécurité) et obligation légale de conservation</td>
              <td>12 mois</td>
            </tr>
            <tr>
              <td>Journaux techniques (erreurs, accès sans contenu personnel)</td>
              <td>Dépannage et sécurité</td>
              <td>Intérêt légitime</td>
              <td>30 jours</td>
            </tr>
            <tr>
              <td>Version des conditions acceptées et date d’acceptation, déclaration d’âge</td>
              <td>Prouver votre acceptation et le respect des règles d’âge</td>
              <td>Obligation légale / intérêt légitime (preuve)</td>
              <td>Tant que le compte existe, puis le délai de prescription applicable</td>
            </tr>
            <tr>
              <td>Abonnement aux notifications sur votre appareil (si vous l’activez)</td>
              <td>Vous envoyer des notifications</td>
              <td>Consentement (vous pouvez le retirer dans votre appareil ou le service)</td>
              <td>Jusqu’au retrait ou à la suppression du compte</td>
            </tr>
            <tr>
              <td>Signalements et décisions de modération</td>
              <td>Faire respecter les règles, répondre aux autorités</td>
              <td>Intérêt légitime et obligation légale</td>
              <td>Durée nécessaire au traitement, puis prescription applicable</td>
            </tr>
          </tbody>
        </table>
        <p>
          Nous ne demandons ni date de naissance complète, ni adresse postale, ni numéro de
          téléphone, ni coordonnées bancaires. Un compte sans connexion depuis 3 ans reçoit des
          avertissements puis est supprimé.
        </p>
      </section>

      <section>
        <h2>3. Qui voit vos données</h2>
        <p>
          Les autres utilisateurs ne voient que ce que vos réglages de visibilité leur permettent.
          Votre contenu n’est jamais public sans que vous l’ayez publié au catalogue partagé (sans
          votre nom). L’éditeur y a accès pour faire fonctionner et sécuriser le service ; les
          surprises sont masquées à leur destinataire.
        </p>
        <p>Prestataires (sous-traitants) qui interviennent pour le service :</p>
        <table>
          <thead>
            <tr>
              <th>Prestataire</th>
              <th>Rôle</th>
              <th>Données concernées</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Hébergement : {id.hosting}</td>
              <td>Stockage et exécution</td>
              <td>Toutes les données du service</td>
            </tr>
            <tr>
              <td>Cloudflare</td>
              <td>Protection contre les attaques, DNS, acheminement sécurisé du trafic</td>
              <td>
                Le trafic transite par ses serveurs (adresse IP, requêtes) ; il n’est pas utilisé
                pour de la publicité
              </td>
            </tr>
            <tr>
              <td>Resend</td>
              <td>Envoi des e-mails du service (vérification, sécurité, notifications)</td>
              <td>Votre adresse e-mail et le contenu de l’e-mail</td>
            </tr>
            <tr>
              <td>OpenRouter et les fournisseurs de modèles qu’il sollicite</td>
              <td>Pré-remplir une fiche d’article (fonction d’extraction)</td>
              <td>
                Le texte public de la page web ou la photo de l’article, sans votre nom ni aucun
                identifiant ; nous demandons aux fournisseurs de ne pas conserver ni réutiliser ces
                données
              </td>
            </tr>
            <tr>
              <td>Google (facultatif)</td>
              <td>« Se connecter avec Google », si vous choisissez cette option</td>
              <td>Identifiant Google et adresse e-mail confirmée</td>
            </tr>
          </tbody>
        </table>
        <p>
          Nous ne transmettons vos données à aucun autre tiers, sauf obligation légale (réquisition
          d’une autorité judiciaire, par exemple).
        </p>
      </section>

      <section>
        <h2>4. Transferts hors de l’Union européenne</h2>
        <p>
          Le service est hébergé en France. Certains prestataires listés ci-dessus (Cloudflare,
          Resend, OpenRouter et ses fournisseurs, Google) peuvent traiter des données hors de
          l’Union européenne, notamment aux États-Unis. Ces transferts reposent sur les garanties
          prévues par le RGPD (décision d’adéquation de la Commission européenne ou clauses
          contractuelles types). Vous pouvez demander des informations sur ces garanties à l’adresse
          de contact.
        </p>
      </section>

      <section>
        <h2>5. Cookies, stockage local et traceurs</h2>
        <ul>
          <li>
            <strong>Un cookie de session</strong>, strictement nécessaire (HttpOnly, Secure,
            SameSite) : il vous garde connecté, 30 jours glissants (12 heures pour un compte
            d’administration). Il ne demande pas de consentement.
          </li>
          <li>
            <strong>Stockage sur votre appareil</strong> (cache de l’application et base locale) :
            pour que l’application fonctionne hors connexion. Il reste sur votre appareil ; il se
            vide en vous déconnectant ou en effaçant les données du site.
          </li>
          <li>
            <strong>Aucun traceur publicitaire, aucune analyse d’audience tierce</strong> : il n’y a
            donc pas de bandeau de consentement. Les polices sont hébergées par le service lui-même.
          </li>
        </ul>
      </section>

      <section>
        <h2>6. Vos droits</h2>
        <p>
          Vous disposez des droits d’accès, de rectification, d’effacement, de limitation,
          d’opposition et de portabilité, et du droit de retirer un consentement à tout moment, de
          définir des directives sur le sort de vos données après votre décès.
        </p>
        <ul>
          <li>
            <strong>Exporter vos données</strong> : depuis le service (profil actif, après
            ré-authentification) ; vous obtenez un fichier JSON.
          </li>
          <li>
            <strong>Supprimer votre compte</strong> : depuis le service ; suppression effective sous
            30 jours, sauvegardes purgées sous 90 jours. Les écritures de compte qui impliquent
            d’autres personnes sont conservées sous forme anonyme.
          </li>
          <li>
            <strong>Rectifier</strong> : directement dans le service (profil, contenus).
          </li>
          <li>
            <strong>Autres demandes</strong> : par e-mail à{' '}
            <a href={`mailto:${id.contactEmail}`}>{id.contactEmail}</a>. Réponse sous un mois (deux
            mois si la demande est complexe, avec information préalable). Une pièce d’identité peut
            être demandée en cas de doute raisonnable.
          </li>
          <li>
            <strong>Réclamation</strong> : vous pouvez saisir la CNIL, Commission nationale de
            l’informatique et des libertés, 3 place de Fontenoy, TSA 80715, 75334 Paris Cedex 07
            (www.cnil.fr), sans préjudice de tout autre recours.
          </li>
        </ul>
      </section>

      <section>
        <h2>7. Sécurité</h2>
        <p>
          Mots de passe hachés (argon2), second facteur TOTP chiffré, connexions chiffrées (HTTPS),
          cloisonnement des services, règles de visibilité testées, sauvegardes chiffrées,
          limitation des tentatives, journal de sécurité. Aucun système n’est infaillible : en cas
          de violation de données susceptible d’engendrer un risque pour vous, l’éditeur notifie la
          CNIL dans les 72 heures et vous informe directement si le risque est élevé, en précisant
          si des surprises ont pu être révélées.
        </p>
      </section>

      <section>
        <h2>8. Mineurs</h2>
        <p>
          Un compte autonome suppose 15 ans révolus. Un profil d’enfant est créé et géré par un
          parent ou représentant légal, qui déclare en avoir l’autorité et exerce les droits de
          l’enfant sur ses données. Les photos d’enfants ne sont jamais publiées au catalogue
          partagé.
        </p>
      </section>

      <section>
        <h2>9. Décisions automatisées</h2>
        <p>
          Aucune décision produisant des effets juridiques à votre égard n’est prise par un
          traitement automatisé. La suggestion de fiche par intelligence artificielle est une aide
          que vous validez ; elle n’influe sur aucun droit.
        </p>
      </section>

      <section>
        <h2>10. Modifications</h2>
        <p>
          Cette politique peut évoluer. La version en vigueur est celle de cette page, datée en
          haut. Toute modification de fond vous est annoncée au moins 15 jours à l’avance. Voir
          aussi les <Link href="/cgu">conditions d’utilisation</Link> et les{' '}
          <Link href="/mentions-legales">mentions légales</Link>.
        </p>
      </section>
    </LegalShell>
  );
}
