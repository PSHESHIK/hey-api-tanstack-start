import type { PluginInstance } from '@hey-api/openapi-ts';

export function tanStackStartImports(plugin: PluginInstance) {
  const { framework, middleware } = plugin.config as unknown as {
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
    serializeCookies: factory.register('serializeCookies', { external: runtime }),
    TypedFormData: factory.register('TypedFormData', { external: runtime, kind: 'type' }),
  };
}

export type TanStackStartImports = ReturnType<typeof tanStackStartImports>;
