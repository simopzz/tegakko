import { defineConfig } from 'cf/config';

// Assets-only Worker: no Worker script, bindings or routes. Observability
// and not-found handling are left unset on purpose (off, and a plain 404),
// as the site has always run.
export default defineConfig({
  worker: {
    name: 'tegakko',
    compatibilityDate: '2026-09-05',
  },
});
