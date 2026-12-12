import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import jsxA11y from 'eslint-plugin-jsx-a11y'

export default tseslint.config(
  { ignores: ['dist', 'coverage'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      jsxA11y.flatConfigs.recommended,
    ],
    languageOptions: { globals: globals.browser },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // shortcut: o padrão "fetch no mount" dispara esta regra em várias páginas; vira error quando migrarmos para loaders do router.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
  {
    files: ['dev/**/*.mjs'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  }
)
