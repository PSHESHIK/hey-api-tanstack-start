import { defineConfig } from '@hey-api/openapi-ts';
import { defineConfig as tanstackStart } from 'hey-api-tanstack-start';

export default defineConfig({
  input: './openapi.json',
  output: { module: { extension: '' }, path: './src/client' },
  plugins: [
    { name: '@hey-api/client-fetch', runtimeConfigPath: './src/api-config' },
    'zod',
    { name: '@hey-api/sdk', validator: true },
    tanstackStart(),
  ],
});
