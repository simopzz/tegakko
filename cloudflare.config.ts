import { defineConfig } from 'cf/config';

// Assets-only Worker: the Cloudflare Vite plugin ships the build as static
// assets, with no Worker script, bindings or routes. Compatibility date,
// observability (off) and not-found handling (plain 404) match what ran
// under Wrangler; change them in their own PRs.
export default defineConfig({
  worker: {
    name: 'tegakko',
    compatibilityDate: '2026-09-05',
  },
});
