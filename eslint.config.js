import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const KEY_LISTENER =
  "CallExpression[callee.property.name='addEventListener'][arguments.0.value=/^key/]";

export default tseslint.config(
  {
    ignores: ['dist', 'dist-electron', 'release', 'node_modules', 'spikes', 'docs', 'test-results'],
  },
  js.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [...tseslint.configs.recommendedTypeChecked, ...tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.json', './tsconfig.electron.json', './tests/e2e/tsconfig.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'Use textContent / DOM APIs (§8).' },
        { property: 'outerHTML', message: 'Use textContent / DOM APIs (§8).' },
        { property: 'insertAdjacentHTML', message: 'Use textContent / DOM APIs (§8).' },
      ],
      // One input entry point (§4): only input-router.ts may listen for keys.
      'no-restricted-syntax': [
        'error',
        {
          selector: KEY_LISTENER,
          message: 'Only src/input/input-router.ts may register key listeners (§4).',
        },
      ],
    },
  },
  {
    files: ['src/input/input-router.ts', 'tests/**/*.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    // `expect(mock.method)` reads a method off an object by design (vitest spies).
    files: ['tests/**/*.ts'],
    rules: { '@typescript-eslint/unbound-method': 'off' },
  },
  { files: ['**/*.js', '**/*.cjs'], extends: [tseslint.configs.disableTypeChecked] },
);
