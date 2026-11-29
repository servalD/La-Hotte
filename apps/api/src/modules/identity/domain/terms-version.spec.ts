import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CURRENT_TERMS_VERSION } from './terms';

// LEG-05 : la version enregistrée à l'inscription est celle des pages juridiques du site.
describe('version des conditions (LEG-05)', () => {
  it('apps/api et apps/web portent la même version', () => {
    const web = readFileSync(
      resolve(__dirname, '../../../../../web/src/features/legal/legal-config.ts'),
      'utf8',
    );
    const match = /TERMS_VERSION = '([^']+)'/.exec(web);
    expect(match?.[1]).toBe(CURRENT_TERMS_VERSION);
  });

  it('est une date ISO courte qui tient dans la colonne (16 caractères)', () => {
    expect(CURRENT_TERMS_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
