// @ts-check
import tseslint from 'typescript-eslint';
import importPlugin from 'eslint-plugin-import-x';
import svelte from 'eslint-plugin-svelte';

// eslint-plugin-import-x's no-restricted-paths needs one zone per adapter
// directory -- a same-pattern target/from won't exclude same-dir imports.
// The trailing `/**` matters: `no-restricted-paths` resolves an extglob
// `from` with `minimatch`, which matches path *segments* -- without `/**`,
// `./src/adapters/!(ui)` only matches a path literally equal to one sibling
// adapter's directory name, never a file nested inside it.
export const adapterZones = ['auto-grade', 'ink', 'persistence', 'ui', 'io'].map((name) => ({
  target: `./src/adapters/${name}`,
  from: `./src/adapters/!(${name})/**`,
}));

// The other half of the hexagonal boundary (docs/adr/0001-hexagonal-boundary.md):
// domain/ and ports/ import nothing from adapters/ or app/. app/ is the
// composition root and stays exempt.
export const domainPurityZones = [
  { target: './src/domain', from: ['./src/adapters/**', './src/app/**'] },
  { target: './src/ports', from: ['./src/adapters/**', './src/app/**'] },
];

// The grading Worker (docs/adr/0006-grading-worker-deployment-surface.md)
// is a separate deployable outside the four layers. It may share pure
// domain/ code with the app, never ports, adapters or the composition root.
export const workerZones = [
  { target: './src/worker.ts', from: ['./src/adapters/**', './src/app/**', './src/ports/**'] },
];

// Extensionless relative imports (`'../persistence/x'`) resolve to `.ts`
// files; without this, eslint-plugin-import-x's resolver can't find the
// module at all and silently skips the restricted-paths check instead of
// reporting a violation. Exported so the RuleTester regression test can
// reuse this exact object instead of retyping it -- a hand-copied duplicate
// wouldn't catch drift here (e.g. losing the `.svelte` extension).
export const boundaryResolverSettings = {
  node: { extensions: ['.js', '.ts', '.svelte'] },
};

// `tseslint.configs.recommended` includes a `typescript-eslint/base` entry
// that sets a top-level `languageOptions.parser` with no `files` filter. If
// that whole array is passed through the Svelte block's own `extends`,
// typescript-eslint's `extends` mechanism scopes every extended config
// (base included) to that block's `files: ['src/**/*.svelte']` -- which
// clobbers the Svelte parser eslint-plugin-svelte just set up (svelte
// SFCs stop parsing entirely: "'>' expected" on the first `<script>` tag).
// Pulling out just the `rules` and merging them in below gets the same
// strictness without touching `languageOptions`/`parser` -- the Svelte
// block's own `parserOptions.parser: tseslint.parser` below is what already
// hands each `<script>` block's content to typescript-eslint correctly.
const tsRecommendedRules = Object.assign(
  {},
  ...tseslint.configs.recommended.map((config) => config.rules ?? {}),
);

export default tseslint.config(
  {
    ignores: ['.cloudflare/**', 'dist/**', 'dev-dist/**', 'node_modules/**', 'public/**'],
  },
  {
    files: [
      'src/**/*.ts',
      'vite.config.ts',
      'vitest.config.ts',
      'cloudflare.config.ts',
      'eslint.config.js',
      'eslint.config.test.ts',
    ],
    extends: [...tseslint.configs.recommended],
    plugins: { 'import-x': importPlugin },
    rules: {
      // No `any` anywhere, least of all at a port boundary.
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  // Svelte SFCs: svelte-eslint-parser owns the file, delegating each
  // `<script>` block's content to typescript-eslint's parser -- this is
  // what makes `@typescript-eslint/*` rules (no-explicit-any below) see
  // inside .svelte files at all, instead of ESLint ignoring them outright.
  ...svelte.configs['flat/recommended'],
  {
    files: ['src/**/*.svelte'],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: ['.svelte'],
      },
    },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      // Same strictness as plain .ts files (typescript-eslint's recommended
      // rule set -- see tsRecommendedRules above for why this isn't a plain
      // `extends`), applied to a component's <script lang="ts"> block.
      ...tsRecommendedRules,
      // No `any` anywhere -- same bar as plain .ts.
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    // The hexagonal boundary (docs/adr/0001-hexagonal-boundary.md). Covers
    // .svelte components as well as .ts modules, domain/ and ports/ so
    // domainPurityZones actually runs against those files, and the Worker
    // so workerZones does.
    files: [
      'src/adapters/**/*.ts',
      'src/adapters/**/*.svelte',
      'src/domain/**/*.ts',
      'src/domain/**/*.svelte',
      'src/ports/**/*.ts',
      'src/ports/**/*.svelte',
      'src/worker.ts',
    ],
    plugins: { 'import-x': importPlugin },
    settings: {
      'import-x/resolver': boundaryResolverSettings,
    },
    rules: {
      'import-x/no-restricted-paths': [
        'error',
        { zones: [...adapterZones, ...domainPurityZones, ...workerZones] },
      ],
    },
  },
);
