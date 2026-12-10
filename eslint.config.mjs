/* eslint-disable no-undef */
import globals from 'globals';
import pluginJs from '@eslint/js';
import tseslint from 'typescript-eslint';
import unusedImports from 'eslint-plugin-unused-imports';
// Load Hosanna plugin
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const hosannaPlugin = require('@tantawowa/hosanna-eslint-plugin');

/** When true (env `HOSANNA_ESLINT_STRICT=1` or `true`), enable HS-1099 reporting on `new Date()` via `no-date-usage` (plugin `strict` config). */
const hosannaEslintStrict =
  process.env.HOSANNA_ESLINT_STRICT === '1' || process.env.HOSANNA_ESLINT_STRICT === 'true';
const hosannaStrictParityRules = hosannaEslintStrict
  ? (hosannaPlugin.configs?.strict?.rules ?? {
      '@hosanna-eslint/no-date-usage': ['warn', { reportNewDateAsHs1099: true }],
    })
  : {};

const sourceTypeScriptFiles = ['src/**/*.ts'];
const scopeToSourceTypeScript = (config) => ({
  ...config,
  files: sourceTypeScriptFiles,
});

// Common Hosanna rules to turn off
const hosannaRuleOff = {
  '@hosanna-eslint/no-hosanna-generated-imports': 'off',
  '@hosanna-eslint/hosanna-import-prefix': 'off',
  '@hosanna-eslint/no-json-imports': 'off',
  '@hosanna-eslint/no-await-expression': 'off',
  '@hosanna-eslint/no-nested-functions': 'off',
  '@hosanna-eslint/no-inline-classes': 'off',
  '@hosanna-eslint/no-computed-properties-in-objects': 'off',
  // Newer renamed rule name; keep both off to cover all versions
  '@hosanna-eslint/computed-property-in-object-literal': 'off',
  '@hosanna-eslint/no-date-usage': 'off',
  '@hosanna-eslint/no-union-expression-in-non-statement': 'off',
  '@hosanna-eslint/no-reserved-words': 'off',
  '@hosanna-eslint/no-unsupported-array-methods': 'off',
  '@hosanna-eslint/no-unsupported-string-methods': 'off',
  '@hosanna-eslint/no-epsilon-usage': 'off',
  '@hosanna-eslint/no-nan-usage': 'off',
  '@hosanna-eslint/no-number-isnan': 'off',
  '@hosanna-eslint/no-isnan-approximate': 'off',
  '@hosanna-eslint/no-isnan-emulated': 'off',
  '@hosanna-eslint/no-non-null-on-call-expression': 'off',
  '@hosanna-eslint/no-isnan-unreliable': 'off',
  '@hosanna-eslint/no-large-numeric-literals': 'off',
  '@hosanna-eslint/no-function-expression-on-anonymous-object': 'off',
  '@hosanna-eslint/no-rest-operator': 'off',
  '@hosanna-eslint/no-iife-usage': 'off',
  '@hosanna-eslint/no-ts-module-declarations': 'off',
  '@hosanna-eslint/no-function-reference-outside-module': 'off',
  '@hosanna-eslint/no-closure-variable-modification': 'off',
  '@hosanna-eslint/no-this-in-non-arrow-closure': 'off',
  '@hosanna-eslint/no-uint8array-declaration': 'off',
  '@hosanna-eslint/promise-static-polyfilled': 'off',
  '@hosanna-eslint/no-import-extensions': 'off',
  '@hosanna-eslint/no-ternary-iife-slow-path': 'off',
  '@hosanna-eslint/no-nullish-coalescing-iife-slow-path': 'off',
  '@hosanna-eslint/no-static-member-access-with-this': 'off',
};

/** @type {import('eslint').Linter.Config[]} */
export default [
  {
    linterOptions: {
      reportUnusedDisableDirectives: 'off',
    },
  },
  {
    ignores: [
      '.edge-cdp-profile/**',
      'src-generated/**',
      'dist/**',
      'platforms/**',
      'docs/**',
      'scripts/**',
      'public/**',
      'raw-assets/**',
      'spike/**',
      'support-tools/**',
      'prompts/**',
      'roku-sdk-gaps/**',
      'remote-debugging/**',
      'tools/**',
      'playwright-report/**',
      'perf-baselines/**',
      '.vscode/**',
      '**/__test__roku/**',
      'src/**/*.roku.ts',
      '**/hosanna-bridge-targets/roku/**',
      '*.js',
      'scripts/**/*.js',
    ],
  },
  scopeToSourceTypeScript(pluginJs.configs.recommended),
  ...tseslint.configs.recommended.map(scopeToSourceTypeScript),
  {
    files: sourceTypeScriptFiles,
    rules: {
      '@typescript-eslint/ban-ts-comment': 'off',
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: [
      '**/*.test.ts',
      '**/*.spec.ts',
      '**/hosanna-bridge-targets/web/**',
      '**/hosanna-bridge-targets/common-native/**',
      '**/hosanna-ui/targets/web*.ts',
      'src/hosanna-bridge-targets/web/**/*.ts',
      'src/hosanna-bridge-targets/common-native/**/*.ts',
      'src/hosanna-ui/targets/web/**/*.ts',
    ],
    ignores: ['**/*.test.ts', '**/*.spec.ts'],
    languageOptions: {
      globals: globals.browser,
      parser: tseslint.parser,
      parserOptions: {
        project: './tsconfig.json',
         
        tsconfigRootDir: process.cwd(),
      },
    },
    plugins: {
      'unused-imports': unusedImports,
      '@hosanna-eslint': hosannaPlugin,
    },
    rules: {
      ...hosannaRuleOff,
      '@typescript-eslint/no-non-null-assertion': 'off',
      'no-console': ['error', { 'allow': ['warn', 'error', 'info', 'debug', 'trace', 'time', 'timeEnd', 'transpileError'] }],
      'no-prototype-builtins': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          vars: 'all',
          args: 'none',
          argsIgnorePattern: '^_',
          caughtErrors: 'all',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      'no-unused-vars': 'off',
    },
  },
  // Simulator test files: relaxed rules, Hosanna plugin loaded but all rules off (for eslint-disable comments)
  {
    files: [
      'src/hosanna-bridge-targets/web/**/*.test.ts',
      'src/hosanna-bridge-targets/web/**/*.spec.ts',
      'src/hosanna-bridge-targets/common-native/**/*.test.ts',
      'src/hosanna-bridge-targets/common-native/**/*.spec.ts',
      'src/hosanna-ui/targets/web/**/*.test.ts',
      'src/hosanna-ui/targets/web/**/*.spec.ts',
    ],
    plugins: {
      '@hosanna-eslint': hosannaPlugin,
    },
    languageOptions: {
      globals: globals.browser,
      parser: tseslint.parser,
      parserOptions: {
        project: './tsconfig.json',
         
        tsconfigRootDir: process.cwd(),
      },
    },
    rules: {
      ...hosannaRuleOff,
      '@typescript-eslint/no-unused-vars': 'off',
      'no-prototype-builtins': 'off',
    },
  },
  {
    files: [
      'src/**/*.test.ts',
      'src/**/*.spec.ts',
      '**/decorators.ts',
      '**/web/**/*.ts',
    ],
    ignores: [ '**/hosanna-bridge-targets/web/**'],
    plugins: {
      '@hosanna-eslint': hosannaPlugin,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': 'off',
      // Disable renamed Hosanna rule in tests/specs
      '@hosanna-eslint/computed-property-in-object-literal': 'off',
      ...hosannaRuleOff,
    },
  },
  {
    files: ['src/hosanna-bridge-targets/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.spec.ts', '**/hosanna-bridge-targets/web/**', '**/hosanna-bridge-targets/common-native/**'],
    plugins: {
      '@hosanna-eslint': hosannaPlugin,
    },
    rules: {
      ...hosannaRuleOff,
      '@hosanna-eslint/no-large-numeric-literals': 'warn',
      ...hosannaStrictParityRules,
    },
  },
];
