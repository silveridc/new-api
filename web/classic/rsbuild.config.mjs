/*
Copyright (C) 2025 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/

import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { codeInspectorPlugin } from 'code-inspector-plugin';

const root = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const sharedDependencies = [
  'react',
  'react-dom',
  'i18next',
  'react-i18next',
  'axios',
];

export default defineConfig(({ envMode }) => {
  const env = loadEnv({ mode: envMode, prefixes: ['VITE_'] });

  return {
    plugins: [pluginReact()],
    source: {
      entry: { index: './src/index.tsx' },
      define: env.publicVars,
    },
    resolve: {
      aliasStrategy: 'prefer-alias',
      alias: {
        '@': path.resolve(root, 'src'),
        '@douyinfe/semi-ui/dist/css/semi.css': path.resolve(
          root,
          'node_modules/@douyinfe/semi-ui/dist/css/semi.css',
        ),
        ...Object.fromEntries(
          sharedDependencies.map((name) => [
            name,
            path.dirname(require.resolve(`${name}/package.json`)),
          ]),
        ),
      },
    },
    html: { template: './index.html' },
    server: {
      host: '0.0.0.0',
      port: 5173,
      proxy: Object.fromEntries(
        ['/api', '/mj', '/pg'].map((prefix) => [
          prefix,
          { target: 'http://localhost:3000', changeOrigin: true },
        ]),
      ),
    },
    output: {
      sourceMap: true,
      assetPrefix: '/',
      distPath: {
        root: 'dist',
        js: 'assets',
        jsAsync: 'assets/async',
        css: 'assets',
        cssAsync: 'assets/async',
        svg: 'assets',
        font: 'assets',
        image: 'assets',
        media: 'assets',
        wasm: 'assets',
        assets: 'assets',
      },
    },
    splitChunks: {
      cacheGroups: {
        'semi-ui': {
          test: /node_modules[\\/]@douyinfe[\\/]semi-(ui|foundation|icons)[\\/]/,
          name: 'semi-ui',
          chunks: 'all',
          priority: 10,
          enforce: true,
        },
      },
    },
    performance: { buildCache: true },
    tools: {
      htmlPlugin: { minify: false },
      postcss: (_options, { addPlugins }) => {
        addPlugins({
          postcssPlugin: 'semi-css-layer',
          Once(css, { postcss }) {
            const filename = css.source?.input.file || '';
            if (
              /[\\/]@douyinfe[\\/]semi-(ui|icons|foundation)[\\/](lib|dist)[\\/].+\.css$/.test(
                filename,
              )
            ) {
              // Semi ships default-theme CSS; keep the existing cascade layer without recompiling Sass.
              const layer = postcss.atRule({ name: 'layer', params: 'semi' });
              layer.append(css.nodes);
              css.append(
                postcss.atRule({
                  name: 'layer',
                  params:
                    'tailwind-base, semi, tailwind-components, tailwind-utils',
                }),
              );
              css.append(layer);
            }
          },
        });
      },
      rspack: (_config, { isDev, appendPlugins }) => {
        if (isDev) {
          appendPlugins(codeInspectorPlugin({ bundler: 'rspack' }));
        }
      },
    },
  };
});
