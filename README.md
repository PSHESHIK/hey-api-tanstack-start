# hey-api-tanstack-start

A [Hey API](https://heyapi.dev) plugin that generates type-safe [TanStack Start](https://tanstack.com/start) server functions from your OpenAPI spec, so you don't have to write them by hand.

> **Early release (v0.2).** Hey API marks its plugin API as unstable, so this plugin is pinned to `@hey-api/openapi-ts` 0.99.x. This is a community project, not affiliated with Hey API or TanStack.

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
npm install github:PSHESHIK/hey-api-tanstack-start
npm install -D @hey-api/openapi-ts@0.99.0 typescript@6
```

Hey API 0.99 needs TypeScript 5.5 to 6. It crashes on TypeScript 7.

The plugin is published on GitHub only. It is a normal dependency, not a dev one, because generated code that sends cookies or files imports a few small helpers from it. To stay on one version, install a packed `.tgz` file from the [releases](https://github.com/PSHESHIK/hey-api-tanstack-start/releases) instead, when there is one.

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

### File uploads

TanStack Start can only send files as `FormData`. Wrap the input in `toFormData`, which keeps the type checking:

```ts
import { toFormData } from 'hey-api-tanstack-start/runtime';

await uploadPhotoFn({
  data: toFormData({ body: { photo: file }, path: { petId: 1 } }),
});
```

If you use the Zod plugin, it [treats files as strings](https://github.com/hey-api/hey-api/issues/4265) and rejects them. Correct that in your config:

```ts
{
  name: 'zod',
  $resolvers: {
    string: ({ $, schema, symbols }) =>
      schema.format === 'binary' ? $(symbols.z).attr('instanceof').call('Blob') : undefined,
  },
},
```

Your server reads the whole upload into memory before it passes it on, so limit the request size if you accept large files.

### Cookies

Cookie parameters in your spec become a `cookies` field in the input:

```ts
await getSessionFn({ data: { cookies: { session_id: id } } });
```

### Errors

When the API answers with an error, the function throws the API's error body as it is. It is usually a plain object, not an `Error`.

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

The generated code forwards only the body, path, query, headers and cookies your spec declares. Other options, such as `baseUrl`, are dropped, so a caller can't redirect your token to another server.

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `filter` | all operations | Return `false` to leave an operation out. |
| `middleware` | `[]` | Middleware for every function, as `{ from, name }`. `from` is written as is, so make it relative to the generated file. |
| `naming` | `'{{name}}Fn'` | Function name, as a template or a function. |
| `framework` | `'react'` | `'react'` or `'solid'`. |
| `strict` | `false` | Set to `true` to turn on TanStack Start's serialization type check. It rejects `unknown`, which most real specs produce somewhere. |

`GET` and `HEAD` operations become `GET` server functions. Everything else becomes `POST`, and so do operations with cookie parameters, because `GET` puts the input in the URL.

## Not supported yet

Binary responses and event streams are skipped, with a message that names each one.

## What is tested

The test suite generates code and type-checks it with the fetch and axios clients, Zod validation, class-based SDKs and both response styles. The React example was also run in a browser, including an upload.

It was also run on the public specs of GitHub, GitLab, Stripe, OpenAI, Discord, Twilio, crates.io and the Swagger Petstore. That is about 4,600 server functions, and none had type errors. Stripe's spec does cause type errors in the SDK that Hey API itself generates. Live calls to crates.io and GitLab worked in an app.

The Solid option is only type-checked.

## Contributing

```sh
npm install
npm test
```

Good places to start are the [open issues](https://github.com/PSHESHIK/hey-api-tanstack-start/issues).

## License

[MIT](LICENSE)
