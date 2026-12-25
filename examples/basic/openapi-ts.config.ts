import { defineConfig } from '@hey-api/openapi-ts';
import { defineConfig as tanstackStart } from 'hey-api-tanstack-start';

export default defineConfig({
  input: './openapi.json',
  output: { module: { extension: '' }, path: './src/client' },
  plugins: [
    { name: '@hey-api/client-fetch', runtimeConfigPath: './src/api-config' },
    {
      name: 'zod',
      // Hey API's Zod plugin treats files as strings, so correct that.
      $resolvers: {
        string: ({ $, schema, symbols }) =>
          schema.format === 'binary'
            ? $(symbols.z).attr('instanceof').call('Blob')
            : undefined,
      },
    },
    { name: '@hey-api/sdk', validator: true },
    tanstackStart({ query: true }),
  ],
});
