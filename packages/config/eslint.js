// Shared pieces of the root eslint.config.js (#18, #29). Each rule lives in one
// tool: tsc owns types, ESLint owns single-file correctness (and runs Prettier
// for TS/JS layout), Fallow owns whole-repo checks such as import cycles and
// unused modules, so neither `import/no-cycle` nor `no-unused-modules` is here.
import vitest from "@vitest/eslint-plugin";
import expoFlat from "eslint-config-expo/flat.js";
import drizzle from "eslint-plugin-drizzle";
import prettierRecommended from "eslint-plugin-prettier/recommended";
import globals from "globals";
import tseslint from "typescript-eslint";

export const tsFiles = ["**/*.ts", "**/*.tsx", "**/*.mts", "**/*.cts"];
export const jsFiles = ["**/*.js", "**/*.jsx", "**/*.mjs", "**/*.cjs"];

// Every package: typescript-eslint's type-checked rules on TypeScript, with
// the type information coming from each package's own tsconfig.
export const typeChecked = [
  ...tseslint.configs.recommendedTypeChecked.map((config) => ({ ...config, files: config.files ?? tsFiles })),
  {
    files: tsFiles,
    languageOptions: { parserOptions: { projectService: true } },
  },
  // Plain JS config files sit outside every tsconfig.
  { ...tseslint.configs.disableTypeChecked, files: jsFiles },
];

export const sharedRules = {
  files: tsFiles,
  rules: {
    "@typescript-eslint/no-misused-promises": "error",
    "@typescript-eslint/switch-exhaustiveness-check": "error",
    "@typescript-eslint/no-unsafe-assignment": "error",
    "@typescript-eslint/no-unsafe-argument": "error",
    "@typescript-eslint/no-unsafe-return": "error",
    "@typescript-eslint/no-unsafe-call": "error",
    "@typescript-eslint/no-unsafe-member-access": "error",
    "@typescript-eslint/only-throw-error": "error",
    "@typescript-eslint/prefer-promise-reject-errors": "error",
    "@typescript-eslint/return-await": "error",
    "@typescript-eslint/no-explicit-any": "error",
    "@typescript-eslint/no-non-null-assertion": "error",
    "@typescript-eslint/consistent-type-imports": "error",
    eqeqeq: ["error", "always"],
    "no-console": "error",
    // A leading underscore marks a name as deliberately unused.
    "@typescript-eslint/no-unused-vars": [
      "error",
      {
        argsIgnorePattern: "^_",
        varsIgnorePattern: "^_",
        caughtErrorsIgnorePattern: "^_",
        destructuredArrayIgnorePattern: "^_",
        ignoreRestSiblings: true,
      },
    ],
  },
};

// A disable comment that no longer disables anything fails, like a rule.
export const linterOptions = { linterOptions: { reportUnusedDisableDirectives: "error" } };

// Prefixes a glob with a workspace directory, so a config written for one
// project applies only to that workspace of the monorepo.
const under = (dir, pattern) => (pattern.startsWith("!") ? `!${dir}/${pattern.slice(1)}` : `${dir}/${pattern}`);

// eslint-config-expo, scoped to the app: its React Native and browser globals
// are wrong for Node. It brings React, react-hooks (with the React Compiler
// rules), eslint-plugin-expo and eslint-plugin-import.
// Expo depends on its own copy of typescript-eslint, which ESLint refuses to
// load next to ours ("Cannot redefine plugin"), so its blocks get ours.
// `except` lists the workspace's Node files (globs relative to `dir`).
export function expoApp(dir, { except = [] } = {}) {
  return expoFlat.map((config) => {
    const isGlobalIgnore = Object.keys(config).every((key) => key === "ignores" || key === "name");
    if (isGlobalIgnore) return { ...config, ignores: config.ignores.map((p) => under(dir, p)) };
    const usesTsPlugin = config.plugins?.["@typescript-eslint"];
    return {
      ...config,
      ...(usesTsPlugin && {
        plugins: { ...config.plugins, "@typescript-eslint": tseslint.plugin },
        languageOptions: { ...config.languageOptions, parser: tseslint.parser },
      }),
      files: config.files ? config.files.map((p) => under(dir, p)) : [`${dir}/**`],
      ignores: [...(config.ignores ?? []), ...except].map((p) => under(dir, p)),
    };
  });
}

export const nodeGlobals = (files) => ({ files, languageOptions: { globals: globals.node } });

// Backs up ADR 0004: a delete or update without a where clause is a bug in a
// viewer-scoped query.
export function drizzleWhere(files) {
  const options = { drizzleObjectName: ["db", "tx"] };
  return {
    files,
    plugins: { drizzle },
    rules: {
      "drizzle/enforce-delete-with-where": ["error", options],
      "drizzle/enforce-update-with-where": ["error", options],
    },
  };
}

const testFiles = ["**/test/**/*.ts", "**/*.test.ts", "apps/mobile/e2e/**"];

export const vitestRules = {
  files: testFiles,
  plugins: { vitest },
  rules: { "vitest/no-focused-tests": "error" },
};

// TODO(#FOLLOWUP): test code predates these rules and has ~500 hits, mostly
// `rows[0]!` and untyped `inject().json()` or CDK Template lookups. They stay
// off in tests until that issue types them; src code has them all on.
export const testDebt = {
  files: testFiles,
  rules: {
    "@typescript-eslint/no-non-null-assertion": "off",
    "@typescript-eslint/no-unsafe-assignment": "off",
    "@typescript-eslint/no-unsafe-argument": "off",
    "@typescript-eslint/no-unsafe-return": "off",
    "@typescript-eslint/no-unsafe-call": "off",
    "@typescript-eslint/no-unsafe-member-access": "off",
  },
};

// Prettier through ESLint, as Expo's guide sets it up. Last, so
// eslint-config-prettier turns off the layout rules above it.
export const prettier = prettierRecommended;

// No warnings: every enabled rule is an error. Upstream configs (Expo's
// especially) use "warn"; this promotes them. A rule nobody wants is turned
// off in eslint.config.js, not demoted.
export function noWarnings(configs) {
  const promote = (entry) => {
    if (entry === "warn" || entry === 1) return "error";
    if (Array.isArray(entry) && (entry[0] === "warn" || entry[0] === 1)) return ["error", ...entry.slice(1)];
    return entry;
  };
  return configs.map((config) =>
    config.rules
      ? { ...config, rules: Object.fromEntries(Object.entries(config.rules).map(([id, e]) => [id, promote(e)])) }
      : config,
  );
}
