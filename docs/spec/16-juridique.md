# 16 — Documents juridiques

Éditeur : une personne physique, service gratuit et non professionnel, hébergé à domicile (Raspberry Pi, France), derrière Cloudflare. Les documents sont rédigés en français (langue qui fait foi). **Ils ne remplacent pas l'avis d'un juriste** : à faire relire avant l'ouverture au public (voir `99-tracabilite.md`).

## Exigences

- **LEG-01** Conditions générales d'utilisation, `/cgu` : objet, acceptation et modification (préavis de 15 jours), inscription sur invitation, âge (15 ans, tutelle des profils d'enfant), ce que le service n'est pas (ni boutique, ni paiement, compte = aide-mémoire), limites sur les surprises, contenus (licence limitée, interdits, images de marchands), signalement et modération (procédure LCEN), fonctions d'IA, disponibilité « en l'état » et sauvegardes sans garantie, arrêt du service avec 30 jours de préavis et export, responsabilité limitée (jamais pour dol, faute lourde, dommage corporel ni droits impératifs du consommateur), fermeture du compte, droit français.
- **LEG-02** Politique de confidentialité, `/confidentialite` (RGPD art. 13) : responsable, tableau données / finalités / fondements / durées (alignées sur RGPD-05, RGPD-09, RGPD-13, SEC-33), destinataires et sous-traitants (hébergement, Cloudflare, Resend, OpenRouter, Google), transferts hors UE, cookie de session strictement nécessaire et stockage local, aucun traceur (RGPD-08), droits et exercice (export et suppression dans le service, CNIL), sécurité, violation (RGPD-10), mineurs (RGPD-06).
- **LEG-03** Mentions légales, `/mentions-legales` (LCEN art. 6-III) : éditeur, directeur de la publication, hébergeur, contact, procédure de signalement.
- **LEG-04** Les trois pages sont publiques, accessibles sans connexion, liées depuis le pied de page des écrans connectés et des écrans d'accès. Aucune ressource externe (CSP, DS-06).
- **LEG-05** Preuve d'acceptation : à l'inscription (courriel ou Google), la case « J'ai lu et j'accepte… » est obligatoire, non précochée (`termsAccepted: true` exigé par le DTO) ; `account.terms_accepted_at` et `account.terms_version` sont écrits ensemble (contrainte `CHECK`). La version est `TERMS_VERSION` (`apps/web/src/features/legal/legal-config.ts`) = `CURRENT_TERMS_VERSION` (`apps/api/src/modules/identity/domain/terms.ts`), vérifiée par un test. Toute modification de fond change la version, avec préavis (LEG-01).
- **LEG-06** Identité de l'éditeur : jamais dans le code. Variables du service web, lues à l'exécution : `LEGAL_PUBLISHER_NAME`, `LEGAL_PUBLISHER_ADDRESS`, `LEGAL_CONTACT_EMAIL`, `LEGAL_HOSTING` (facultatif), `LEGAL_SITE_URL` (facultatif). Tant que nom, adresse ou contact manquent, les pages affichent un avertissement rouge : **ne pas ouvrir au public dans cet état**.

## Hors périmètre actuel

- Réacceptation des comptes existants après une nouvelle version (les colonnes sont prêtes).
- Acceptation par les comptes issus d'un transfert de tutelle (`accounts/setup`) et par les profils sous tutelle.
- Traduction anglaise des documents.
