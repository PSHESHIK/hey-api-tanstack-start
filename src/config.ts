import { definePluginConfig } from '@hey-api/openapi-ts';

import { tanStackStartImports } from './imports.js';
import { handler } from './plugin.js';
import type { TanStackStartPlugin } from './types.js';

export const defaultConfig: TanStackStartPlugin['Config'] = {
  config: {
    filter: () => true,
    framework: 'react',
    includeInEntry: false,
    middleware: [],
    naming: '{{name}}Fn',
    query: false,
    strict: false,
  },
  dependencies: ['@hey-api/sdk', '@hey-api/typescript'],
  handler,
  imports: tanStackStartImports,
  name: 'tanstack-start',
};

export const defineConfig = definePluginConfig(defaultConfig);
