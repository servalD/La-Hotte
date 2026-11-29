import type { Metadata } from 'next';
import { Terms } from '@/features/legal/terms';

// Lu à l'exécution : l'identité de l'éditeur vient de variables d'environnement du service.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Conditions générales d’utilisation – La Hotte' };

export default function Page() {
  return <Terms />;
}
