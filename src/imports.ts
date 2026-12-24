import type { PluginInstance } from '@hey-api/openapi-ts';

export function tanStackStartImports(plugin: PluginInstance) {
  const { framework, middleware } = plugin.config as unknown as {
    framework: string;
    middleware: ReadonlyArray<{ from: string; name: string }>;
  };
  const factory = plugin.symbolFactory;
  return {
    createServerFn: factory.register('createServerFn', {
      external: `@tanstack/${framework}-start`,
    }),
    middleware: Object.fromEntries(
      middleware.map(({ from, name }, index) => [
        String(index),
        factory.register(name, { external: from }),
      ]),
    ),
  };
}

export type TanStackStartImports = ReturnType<typeof tanStackStartImports>;
