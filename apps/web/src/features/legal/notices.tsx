import Link from 'next/link';
import { legalIdentity } from './legal-config';
import { LegalShell } from './legal-shell';

/** Mentions légales, LCEN art. 6-III (LEG-03). */
export function LegalNotices() {
  const id = legalIdentity();
  return (
    <LegalShell title="Mentions légales" versioned={false}>
      <section>
        <h2>Éditeur du site</h2>
        <p>
          <strong>{id.publisherName}</strong>, personne physique, agissant à titre non
          professionnel.
          <br />
          Adresse : {id.publisherAddress}
          <br />
          Contact : <a href={`mailto:${id.contactEmail}`}>{id.contactEmail}</a>
        </p>
        <p>Site : {id.siteUrl}</p>
      </section>

      <section>
        <h2>Directeur de la publication</h2>
        <p>{id.publisherName}.</p>
      </section>

      <section>
        <h2>Hébergement</h2>
        <p>{id.hosting}</p>
        <p>
          Le trafic du site transite par la société Cloudflare, Inc. (101 Townsend St, San
          Francisco, CA 94107, États-Unis), qui assure la protection contre les attaques et
          l’acheminement sécurisé des requêtes.
        </p>
      </section>

      <section>
        <h2>Signaler un contenu</h2>
        <p>
          Pour signaler un contenu illicite ou contraire aux conditions d’utilisation, utilisez le
          bouton de signalement du service ou écrivez à{' '}
          <a href={`mailto:${id.contactEmail}`}>{id.contactEmail}</a> (voir l’article 9 des{' '}
          <Link href="/cgu">conditions d’utilisation</Link>).
        </p>
      </section>

      <section>
        <h2>Données personnelles</h2>
        <p>
          Voir la <Link href="/confidentialite">politique de confidentialité</Link>.
        </p>
      </section>

      <section>
        <h2>Propriété intellectuelle</h2>
        <p>
          Les éléments du site (code, textes, identité visuelle) sont la propriété de l’éditeur,
          sauf mention contraire. Les marques et images des marchands appartiennent à leurs
          titulaires.
        </p>
      </section>
    </LegalShell>
  );
}
