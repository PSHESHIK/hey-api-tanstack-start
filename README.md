# hey-api-tanstack-start

A [Hey API](https://heyapi.dev) plugin that generates type-safe [TanStack Start](https://tanstack.com/start) server functions from your OpenAPI spec, so you don't have to write them by hand.

> **Early release (v0.1).** Hey API marks its plugin API as unstable, so this plugin is pinned to `@hey-api/openapi-ts` 0.99.x. This is a community project, not affiliated with Hey API or TanStack.

## Why

Server functions let your app call an API from the server, so API tokens never reach the browser. Without a generator you write one wrapper per endpoint:

```ts
export const getPetFn = createServerFn({ method: 'GET' })
  .validator((input: Pick<GetPetData, 'path'>) => input)
  .handler(async ({ data: input }) => {
    const { data } = await getPet({ path: input.path, throwOnError: true });
    return data;
  });
```

This plugin writes that for every operation in your spec, and keeps it in sync when the spec changes.

## Install

In a TanStack Start project:

```sh
npm install -D @hey-api/openapi-ts@0.99.0 hey-api-tanstack-start
```

If npm can't find the package yet, install it from GitHub with `github:PSHESHIK/hey-api-tanstack-start` instead.

## Use

```ts
// openapi-ts.config.ts
import { defineConfig } from '@hey-api/openapi-ts';
import { defineConfig as tanstackStart } from 'hey-api-tanstack-start';

export default defineConfig({
  input: './openapi.json',
  output: 'src/client',
  plugins: ['@hey-api/client-fetch', tanstackStart()],
});
```

Run `npx openapi-ts`, then call the functions from a loader or component:

```tsx
import { getPetFn } from '../client/tanstack-start.gen';

export const Route = createFileRoute('/pets/$petId')({
  loader: ({ params }) => getPetFn({ data: { path: { petId: Number(params.petId) } } }),
});
```

There is a full app in [`examples/basic`](examples/basic).

## Security: read this first

**Every server function is a public endpoint of your app.** If your server adds an API token, anyone who can reach your app can call every generated function with that token, including the ones that delete things. So:

1. **Generate only what the browser needs** with `filter`.
2. **Check who is calling** with `middleware`.
3. **Validate input at runtime.** TypeScript types are not checked in production. Turn on Hey API's own validation, which then runs on your server:

```ts
plugins: [
  '@hey-api/client-fetch',
  'zod',
  { name: '@hey-api/sdk', validator: true },
  tanstackStart({
    filter: (operation) => operation.method === 'get',
    middleware: [{ from: '../auth', name: 'authMiddleware' }],
  }),
],
```

The generated code forwards only the body, path, query and headers your spec declares. Other options, such as `baseUrl`, are dropped, so a caller can't redirect your token to another server.

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `filter` | all operations | Return `false` to leave an operation out. |
| `middleware` | `[]` | Middleware for every function, as `{ from, name }`. `from` is written as is, so make it relative to the generated file. |
| `naming` | `'{{name}}Fn'` | Function name, as a template or a function. |
| `framework` | `'react'` | `'react'` or `'solid'`. |
| `strict` | `true` | Set to `false` if types in your spec fail TanStack Start's serialization check. |

`GET` and `HEAD` operations become `GET` server functions. Everything else becomes `POST`.

## Not supported yet

File uploads, binary responses and event streams are skipped, with a message that names each one. Cookie parameters are not forwarded.

## What is tested

The test suite generates code and type-checks it with the fetch and axios clients, Zod validation, class-based SDKs and both response styles. The React example was also run in a browser. The Solid option is only type-checked.

## Contributing

```sh
npm install
npm test
```

Good places to start are the [open issues](https://github.com/PSHESHIK/hey-api-tanstack-start/issues).

## License

[MIT](LICENSE)
