module.exports = {
  root: true,
  env: { browser: true, es2021: true, node: true },
  parserOptions: {
    ecmaVersion: 2020,
    sourceType: 'module',
    ecmaFeatures: { jsx: true },
  },
  plugins: ['header', 'react-hooks'],
  ignorePatterns: ['node_modules/', 'dist/', 'coverage/'],
  overrides: [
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
    {
      files: ['src/**/*.{ts,tsx}', 'type-tests/**/*.ts'],
      parser: '@typescript-eslint/parser',
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: __dirname,
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
      plugins: ['@typescript-eslint'],
      extends: ['plugin:@typescript-eslint/recommended-type-checked'],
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
  ],
};
