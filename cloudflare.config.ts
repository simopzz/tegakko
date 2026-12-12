import { bindings, defineConfig, exports } from 'cf/config';

// The Worker serves the built app as static assets and answers only
// /api/grade itself (src/worker.ts). Observability and not-found handling
// are left unset on purpose (off, and a plain 404), as the site has always
// run. The asset directory is Vite's client build output, chosen by
// @cloudflare/vite-plugin, not by this file.
//
// Secret values live outside this file: `cf workers secrets update` for the
// deployed Worker, `.dev.vars` (or `.env`) for local dev.
export default defineConfig(({ isPreview }) => ({
  worker: {
    name: 'tegakko',
    compatibilityDate: '2026-09-05',
    entrypoint: 'src/worker.ts',
    env: {
      ASSETS: bindings.assets(),
      // Previews count against their own namespace, so testing a branch
      // never spends a learner's production allowance.
      APP_RATE_LIMITER: bindings.rateLimit({
        namespace: isPreview ? '1002' : '1001',
        simple: { limit: 10, period: 60 },
      }),
      ANTHROPIC_API_KEY: bindings.secret(),
      RATE_LIMIT_HMAC_KEY: bindings.secret(),
    },
    // src/worker.ts reaches this class through ctx.exports, not an env
    // binding: a named binding would target the deployed Worker, so
    // Previews would share production's per-address limits.
    exports: {
      StrictIpLimiter: exports.durableObject({ storage: 'sqlite' }),
    },
  },
}));
