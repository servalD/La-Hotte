import Link from 'next/link';
import { legalIdentity } from './legal-config';
import { LegalShell } from './legal-shell';

/** Conditions générales d’utilisation (LEG-01). Français : langue qui fait foi. */
export function Terms() {
  const id = legalIdentity();
  return (
    <LegalShell title="Conditions générales d’utilisation">
      <section>
        <h2>1. Qui sommes-nous, et à quoi sert La Hotte</h2>
        <p>
          La Hotte est un service en ligne gratuit de listes de souhaits et de cadeaux : on y crée
          des profils et des listes, on y partage ses envies avec ses proches, on y réserve des
          cadeaux sans gâcher la surprise, on organise des événements et on y tient un compte des
          participations de chacun. Le service est édité par <strong>{id.publisherName}</strong>,
          personne physique agissant à titre non professionnel et sans but lucratif (« l’éditeur »).
          Coordonnées complètes : <Link href="/mentions-legales">mentions légales</Link>.
        </p>
        <p>
          La Hotte est un projet personnel, proposé gratuitement et sans engagement de résultat. Ces
          conditions expliquent ce que vous pouvez en attendre, et ce que nous attendons de vous.
        </p>
      </section>

      <section>
        <h2>2. Acceptation et modifications</h2>
        <p>
          En créant un compte, vous déclarez avoir lu et accepté les présentes conditions et la{' '}
          <Link href="/confidentialite">politique de confidentialité</Link>. La date et la version
          acceptées sont conservées. Si vous ne les acceptez pas, n’utilisez pas le service.
        </p>
        <p>
          Elles peuvent évoluer (nouvelle fonction, évolution de la loi, retour d’expérience). Toute
          modification de fond est annoncée dans le service ou par e-mail au moins 15 jours avant
          son entrée en vigueur, sauf obligation légale ou impératif de sécurité plus pressant. Si
          vous ne l’acceptez pas, vous pouvez fermer votre compte et exporter vos données avant
          cette date ; continuer à utiliser le service après cette date vaut acceptation de la
          nouvelle version. La version en vigueur est toujours celle de cette page.
        </p>
      </section>

      <section>
        <h2>3. Définitions</h2>
        <ul>
          <li>
            <strong>Compte</strong> : l’accès personnel identifié par une adresse e-mail.
          </li>
          <li>
            <strong>Profil</strong> : une identité au sein d’un compte (vous, un enfant, un proche
            dont vous gérez les envies). Un compte peut en avoir plusieurs.
          </li>
          <li>
            <strong>Contenu</strong> : tout ce que vous ajoutez au service : noms, listes, fiches
            d’articles, photos, notes, commentaires, événements, écritures de compte.
          </li>
          <li>
            <strong>Surprise</strong> : une information qui doit rester cachée à son destinataire
            (par exemple un cadeau déjà réservé pour lui).
          </li>
        </ul>
      </section>

      <section>
        <h2>4. Accès au service et compte</h2>
        <ol>
          <li>
            <strong>Sur invitation.</strong> L’inscription n’est possible que sur invitation d’un
            utilisateur existant ou de l’éditeur. L’éditeur peut refuser ou retirer une invitation
            sans avoir à se justifier.
          </li>
          <li>
            <strong>Âge.</strong> Il faut avoir 15 ans révolus pour créer un compte. Un enfant plus
            jeune peut avoir un profil, créé et géré par un parent ou un représentant légal qui
            déclare en avoir l’autorité et qui répond de son usage. Un jeune de moins de 15 ans ne
            doit pas s’inscrire seul.
          </li>
          <li>
            <strong>Exactitude.</strong> Vous fournissez une adresse e-mail valide, que vous
            contrôlez, et vous la vérifiez. Un compte est personnel : un seul compte par personne,
            non cessible.
          </li>
          <li>
            <strong>Identifiants.</strong> Vous choisissez un mot de passe d’au moins 12 caractères
            et vous êtes invité à activer la double authentification. Vous gardez vos identifiants
            secrets et vous prévenez l’éditeur sans délai en cas de perte ou de suspicion d’accès
            par un tiers. Toute action faite avec votre compte est présumée faite par vous.
          </li>
          <li>
            <strong>Matériel et connexion.</strong> L’accès suppose un navigateur récent et une
            connexion internet, à votre charge. Le service peut fonctionner partiellement hors
            connexion ; les données hors connexion sont stockées sur votre appareil, que vous devez
            protéger.
          </li>
        </ol>
      </section>

      <section>
        <h2>5. Ce que le service est, et n’est pas</h2>
        <ul>
          <li>
            La Hotte n’est <strong>pas une boutique</strong> et ne vend rien. Les liens et fiches
            renvoient vers des sites marchands tiers, sur lesquels l’éditeur n’a aucun contrôle et
            dont il n’est pas responsable (produits, prix, disponibilité, livraison, sécurité du
            paiement, politique de retour).
          </li>
          <li>
            La Hotte ne traite <strong>aucun paiement</strong>. La fonction de « compte » est un
            simple aide-mémoire des participations entre personnes : elle n’a aucune valeur
            comptable, bancaire ou juridique et ne constitue ni une reconnaissance de dette ni la
            preuve d’un paiement.
          </li>
          <li>
            Les <strong>prix, images et descriptions</strong> des articles proviennent des sites
            marchands ou de vos saisies, et peuvent être inexacts ou périmés. Vérifiez-les avant
            d’acheter.
          </li>
          <li>
            Le service ne propose <strong>aucun conseil</strong> (juridique, financier, médical) et
            n’est pas destiné à un usage professionnel ou commercial.
          </li>
        </ul>
      </section>

      <section>
        <h2>6. Les surprises : ce que nous faisons, ce que nous ne pouvons pas garantir</h2>
        <p>
          Le service est conçu pour que les surprises restent cachées à leur destinataire : règles
          de visibilité strictes, séparation des profils, aucune fuite volontaire. Mais{' '}
          <strong>aucun système n’est infaillible</strong> : une erreur de configuration de votre
          part, un partage d’écran, un appareil partagé, un anniversaire deviné, un défaut du
          service ou une défaillance technique peuvent révéler une surprise. L’éditeur s’engage à
          corriger les failles qu’il constate ; il ne garantit pas que le secret sera toujours
          préservé et n’est pas responsable d’une surprise révélée dans ces circonstances.
        </p>
      </section>

      <section>
        <h2>7. Vos contenus</h2>
        <ol>
          <li>
            <strong>Vous restez propriétaire</strong> de vos contenus. Vous accordez à l’éditeur,
            pour la durée de votre usage du service et gratuitement, le droit limité de les
            héberger, les copier techniquement, les adapter (réencodage des images, mise en forme)
            et les afficher aux seules personnes que vous avez autorisées, pour faire fonctionner le
            service. Il ne les vend pas, ne les loue pas et ne les utilise pas pour entraîner des
            modèles d’intelligence artificielle.
          </li>
          <li>
            <strong>Catalogue partagé.</strong> Si vous publiez une fiche d’article au catalogue
            partagé, elle devient visible des autres utilisateurs du service, sans votre nom. Vous
            pouvez la retirer à tout moment ; les copies déjà ajoutées à d’autres listes restent
            leur propriété.
          </li>
          <li>
            <strong>Vous êtes responsable</strong> de ce que vous ajoutez. Vous garantissez avoir le
            droit de l’ajouter. En particulier, ne mettez pas en ligne la photo d’une personne sans
            son accord (ou celui de son représentant légal pour un enfant), ni une image dont vous
            ne détenez pas les droits en dehors de ce que permet le droit de citation ou de copie
            privée.
          </li>
          <li>
            <strong>Images tirées de sites marchands.</strong> Quand vous ajoutez un article par un
            lien, le service peut copier l’image principale du site marchand pour l’afficher à vos
            proches. Vous reconnaissez le faire pour un usage privé, dans votre cercle ; si un ayant
            droit demande le retrait d’une image, l’éditeur la retire.
          </li>
        </ol>
      </section>

      <section>
        <h2>8. Règles de bonne conduite</h2>
        <p>Il est interdit, sans que cette liste soit limitative, de :</p>
        <ul>
          <li>
            publier un contenu illégal, haineux, discriminatoire, violent, harcelant, diffamatoire,
            pornographique, ou portant atteinte à la vie privée, à l’image ou aux droits d’autrui ;
          </li>
          <li>
            publier un contenu impliquant des mineurs de manière inappropriée, ou la vente de
            produits ou services illicites (armes, drogues, contrefaçons, etc.) ;
          </li>
          <li>
            se faire passer pour quelqu’un d’autre, créer de faux comptes, envoyer des invitations
            ou des messages non sollicités (spam) ;
          </li>
          <li>utiliser le service à des fins commerciales, de prospection ou d’affiliation ;</li>
          <li>
            chercher à contourner la sécurité du service, accéder aux données d’autrui, le
            surcharger ou l’explorer de façon automatisée (robots, extraction en masse), diffuser un
            logiciel malveillant ;
          </li>
          <li>
            utiliser la fonction d’extraction automatique pour viser un site que vous n’avez pas le
            droit de consulter ou pour contourner une protection.
          </li>
        </ul>
      </section>

      <section>
        <h2>9. Signalement et modération</h2>
        <p>
          Vous pouvez signaler une fiche ou un commentaire depuis le service (spam, contenu
          inapproprié, atteinte à la vie privée, contenu illicite, autre). Vous pouvez aussi écrire
          à <a href={`mailto:${id.contactEmail}`}>{id.contactEmail}</a> en indiquant : qui vous
          êtes, le contenu visé et où le trouver, ce qui le rend illicite ou contraire aux présentes
          conditions, et, pour une atteinte à vos droits, la justification de ceux-ci.
        </p>
        <p>
          L’éditeur examine les signalements dans un délai raisonnable, retire promptement un
          contenu manifestement illicite dont il a connaissance, et peut, selon la gravité, avertir,
          suspendre la publication au catalogue partagé, suspendre ou supprimer un compte. Vous êtes
          informé de la décision et de ses motifs, sauf si la loi ou une enquête l’interdit, et vous
          pouvez la contester en écrivant au même contact. Le contenu retiré est conservé le temps
          légalement requis pour répondre à une autorité. Un signalement abusif ou de mauvaise foi
          peut lui-même entraîner une sanction.
        </p>
      </section>

      <section>
        <h2>10. Fonctions d’intelligence artificielle</h2>
        <p>
          Pour remplir une fiche à partir d’un lien ou d’une photo, le service peut faire analyser
          le texte public de la page ou la photo par un modèle d’intelligence artificielle fourni
          par des prestataires tiers (voir la{' '}
          <Link href="/confidentialite">politique de confidentialité</Link>). Ne sont envoyés ni
          votre nom, ni vos listes, ni aucun identifiant. Le résultat est une{' '}
          <strong>suggestion qui peut être fausse</strong> (prix, titre, image) : vérifiez-le. Ne
          photographiez pas d’informations personnelles (visages, documents, tickets portant un nom)
          pour cette fonction. Elle est sans garantie de disponibilité et soumise à des limites
          d’usage.
        </p>
      </section>

      <section>
        <h2>11. Propriété intellectuelle</h2>
        <p>
          Le service, son code, son nom, son apparence et ses textes appartiennent à l’éditeur ou
          sont utilisés sous licence ; sauf mention contraire, vous n’en acquérez aucun droit autre
          que celui de l’utiliser conformément aux présentes. Les marques, noms et images des
          marchands appartiennent à leurs titulaires. Si vous estimez qu’un contenu porte atteinte à
          vos droits, signalez-le selon l’article 9.
        </p>
      </section>

      <section>
        <h2>12. Vos données personnelles</h2>
        <p>
          Le traitement de vos données est décrit dans la{' '}
          <Link href="/confidentialite">politique de confidentialité</Link>, qui précise vos droits
          (accès, export, rectification, effacement, opposition) et la façon de les exercer. Vous
          pouvez exporter vos données et supprimer votre compte depuis le service.
        </p>
      </section>

      <section>
        <h2>13. Disponibilité, sauvegardes, évolution et arrêt du service</h2>
        <ul>
          <li>
            Le service est fourni <strong>« en l’état » et « selon disponibilité »</strong>, sans
            engagement de disponibilité ni de performance. Il est hébergé sur une installation
            personnelle : des interruptions, lentes ou longues, sont possibles (panne, coupure
            d’électricité ou de connexion, maintenance, attaque).
          </li>
          <li>
            Des sauvegardes sont faites régulièrement, sans garantie qu’une donnée donnée puisse
            être restaurée. <strong>Conservez de votre côté</strong> ce qui est important : l’export
            de vos données est là pour cela.
          </li>
          <li>
            L’éditeur peut faire évoluer, limiter (quotas) ou retirer une fonction. Il peut arrêter
            le service définitivement ; il vous en informe au moins 30 jours à l’avance, sauf cas de
            force majeure, et vous laisse exporter vos données pendant ce délai.
          </li>
        </ul>
      </section>

      <section>
        <h2>14. Responsabilité</h2>
        <ol>
          <li>
            Le service étant gratuit et proposé à titre non professionnel, la responsabilité de
            l’éditeur est limitée, dans la mesure permise par la loi, aux dommages directs et
            prévisibles résultant d’une faute prouvée de sa part. Elle ne peut couvrir les dommages
            indirects : perte de données, perte d’occasion, doublon de cadeau, cadeau non reçu,
            surprise révélée, erreur de prix, litige avec un marchand ou entre utilisateurs.
          </li>
          <li>
            Rien dans ces conditions n’exclut ni ne limite la responsabilité de l’éditeur en cas de
            dol, de faute lourde, de dommage corporel, ni les droits que la loi vous reconnaît en
            tant que consommateur et auxquels on ne peut renoncer.
          </li>
          <li>
            Chacun répond des contenus qu’il met en ligne et de l’usage qu’il fait du service. Si un
            tiers met en cause l’éditeur à cause d’un contenu que vous avez publié en violation des
            présentes ou de la loi, vous répondrez du préjudice qui en résulte dans les limites
            permises par la loi.
          </li>
          <li>
            Les échanges entre utilisateurs (invitations, commentaires, compte de participations)
            relèvent de leur seule responsabilité ; l’éditeur n’est pas partie à ces relations.
          </li>
        </ol>
      </section>

      <section>
        <h2>15. Fermeture du compte et sanctions</h2>
        <ul>
          <li>
            <strong>Par vous</strong> : à tout moment, depuis le service. Le compte est supprimé
            sous 30 jours ; les sauvegardes sont purgées sous 90 jours (détails dans la politique de
            confidentialité). Certaines écritures de compte impliquant d’autres personnes sont
            conservées sous forme anonyme.
          </li>
          <li>
            <strong>Par l’éditeur</strong> : en cas de manquement aux présentes, de comportement
            dangereux ou d’inactivité de plus de 3 ans (après avertissements). Hors urgence, vous
            êtes prévenu et invité à vous expliquer ; en cas de gravité (contenu illicite, atteinte
            à la sécurité), la suspension peut être immédiate. Vous pouvez demander à exporter vos
            données, sauf si la loi ou une enquête s’y oppose.
          </li>
        </ul>
      </section>

      <section>
        <h2>16. Dispositions générales</h2>
        <ul>
          <li>
            <strong>Force majeure.</strong> L’éditeur n’est pas responsable d’un manquement dû à un
            événement hors de son contrôle (panne de réseau ou d’électricité, attaque, défaillance
            d’un prestataire, décision d’une autorité).
          </li>
          <li>
            <strong>Nullité partielle.</strong> Si une clause est nulle ou inapplicable, les autres
            restent en vigueur. Le fait de ne pas exercer un droit ne vaut pas renonciation.
          </li>
          <li>
            <strong>Langue et droit applicable.</strong> Les présentes sont rédigées en français,
            qui fait foi ; une traduction éventuelle n’est donnée qu’à titre indicatif. Elles sont
            soumises au droit français. En cas de litige, contactez d’abord l’éditeur pour chercher
            une solution amiable. À défaut, et sauf règle impérative contraire, les tribunaux
            français sont compétents ; si vous êtes consommateur, vous pouvez saisir le tribunal du
            lieu où vous demeurez.
          </li>
          <li>
            <strong>Éditeur non professionnel.</strong> L’éditeur n’agit pas dans le cadre d’une
            activité professionnelle ; les règles propres aux professionnels (médiation de la
            consommation, garanties commerciales, droit de rétractation sur un achat) ne
            s’appliquent donc pas à ce service gratuit.
          </li>
        </ul>
      </section>

      <section>
        <h2>17. Contact</h2>
        <p>
          Question, signalement, demande relative à vos droits ou à ces conditions :{' '}
          <a href={`mailto:${id.contactEmail}`}>{id.contactEmail}</a>.
        </p>
      </section>
    </LegalShell>
  );
}
