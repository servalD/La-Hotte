import type { Metadata } from 'next';
import { Privacy } from '@/features/legal/privacy';

// Lu à l'exécution : l'identité de l'éditeur vient de variables d'environnement du service.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Politique de confidentialité – La Hotte' };

export default function Page() {
  return <Privacy />;
}
