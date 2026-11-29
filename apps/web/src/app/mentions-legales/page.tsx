import type { Metadata } from 'next';
import { LegalNotices } from '@/features/legal/notices';

// Lu à l'exécution : l'identité de l'éditeur vient de variables d'environnement du service.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Mentions légales – La Hotte' };

export default function Page() {
  return <LegalNotices />;
}
