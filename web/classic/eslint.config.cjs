const globals = require('globals');
const header = require('eslint-plugin-header');
const reactHooks = require('eslint-plugin-react-hooks');
const typescript = require('@typescript-eslint/eslint-plugin');

const typeFiles = ['src/**/*.{ts,tsx}', 'type-tests/**/*.ts'];

// eslint-plugin-header 3 predates ESLint 9's required option schemas.
const headerRule = {
  ...header.rules.header,
  meta: {
    ...header.rules.header.meta,
    schema: [
      { enum: ['block', 'line'] },
      { type: 'array', items: { type: 'string' } },
    ],
  },
};

module.exports = [
  { ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**'] },
  {
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.es2021, ...globals.node },
    },
    plugins: {
      header: { ...header, rules: { ...header.rules, header: headerRule } },
      'react-hooks': reactHooks,
    },
  },
  {
    files: ['**/*.{js,jsx}'],
    rules: {
      'header/header': [
        2,
        'block',
        [
          '',
          'Copyright (C) 2025 QuantumNous',
          '',
          'This program is free software: you can redistribute it and/or modify',
          'it under the terms of the GNU Affero General Public License as',
          'published by the Free Software Foundation, either version 3 of the',
          'License, or (at your option) any later version.',
          '',
          'This program is distributed in the hope that it will be useful,',
          'but WITHOUT ANY WARRANTY; without even the implied warranty of',
          'MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the',
          'GNU Affero General Public License for more details.',
          '',
          'You should have received a copy of the GNU Affero General Public License',
          'along with this program. If not, see <https://www.gnu.org/licenses/>.',
          '',
          'For commercial licensing, please contact support@quantumnous.com',
          '',
        ],
      ],
      'no-multiple-empty-lines': ['error', { max: 1 }],
    },
  },
  ...typescript.configs['flat/recommended-type-checked'].map((config) => ({
    ...config,
    files: typeFiles,
  })),
  {
    files: typeFiles,
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: __dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-ignore': true,
          'ts-nocheck': true,
          'ts-check': false,
          'ts-expect-error': true,
        },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      'react-hooks/rules-of-hooks': 'error',
    },
  },
  {
    files: ['type-tests/**/*.ts'],
    rules: {
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-ignore': true,
          'ts-nocheck': true,
          'ts-check': false,
          'ts-expect-error': 'allow-with-description',
          minimumDescriptionLength: 12,
        },
      ],
    },
  },
];
