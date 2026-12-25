import type { PluginInstance } from '@hey-api/openapi-ts';

export function tanStackStartImports(plugin: PluginInstance) {
  const { framework, middleware } = plugin.config as {
    framework: string;
    middleware: ReadonlyArray<{ from: string; name: string }>;
  };
  const factory = plugin.symbolFactory;
  const runtime = 'hey-api-tanstack-start/runtime';
  return {
    createServerFn: factory.register('createServerFn', {
      external: `@tanstack/${framework}-start`,
    }),
    fromFormData: factory.register('fromFormData', { external: runtime }),
    middleware: Object.fromEntries(
      middleware.map(({ from, name }, index) => [
        String(index),
        factory.register(name, { external: from }),
      ]),
    ),
    queryOptions: factory.register('queryOptions', { external: `@tanstack/${framework}-query` }),
    serializeCookies: factory.register('serializeCookies', { external: runtime }),
    toDownload: factory.register('toDownload', { external: runtime }),
    toEventStream: factory.register('toEventStream', { external: runtime }),
    toFormData: factory.register('toFormData', { external: runtime }),
    TypedFormData: factory.register('TypedFormData', { external: runtime, kind: 'type' }),
  };
}

export type TanStackStartImports = ReturnType<typeof tanStackStartImports>;
