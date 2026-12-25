# hey-api-tanstack-start

A [Hey API](https://heyapi.dev) plugin that generates type-safe [TanStack Start](https://tanstack.com/start) server functions from your OpenAPI spec, so you don't have to write them by hand.

> **Early release (v0.4).** Hey API marks its plugin API as unstable, so this plugin is pinned to `@hey-api/openapi-ts` 0.99.x. This is a community project, not affiliated with Hey API or TanStack.

[![The example app: a dog and a cat as cards, a form for adding a pet, and a list of latest changes](examples/basic/screenshot.png)](examples/basic)

The [example app](examples/basic) lists pets, adds them, uploads and downloads photos, and shows changes live, all through generated server functions.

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

This plugin writes that for every operation in your spec. Run the generator again when the spec changes.

## Install

In a TanStack Start project:

```sh
npm install github:PSHESHIK/hey-api-tanstack-start
npm install -D @hey-api/openapi-ts@0.99.0 typescript@6
```

Hey API 0.99 needs TypeScript 5.5 to 6. It crashes on TypeScript 7.

The plugin is published on GitHub only. It is a normal dependency, not a dev one, because generated code that handles cookies, files or event streams imports a few small helpers from it. To stay on one version, install a packed `.tgz` file from the [releases](https://github.com/PSHESHIK/hey-api-tanstack-start/releases) instead.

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

### TanStack Query

Hey API's own TanStack Query plugin calls your API straight from the browser. To go through the server functions instead, install `@tanstack/react-query` and turn on `query`:

```ts
tanstackStart({ query: true });
```

You then get `getPetOptions(input)` for every `GET` and `HEAD` operation, and `createPetMutation()` for the rest:

```tsx
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { createPetMutation, listPetsOptions } from '../client/tanstack-start.gen';

const queryClient = useQueryClient();
const pets = useQuery(listPetsOptions({ query: { limit: 50 } }));
const createPet = useMutation({
  ...createPetMutation(),
  onSuccess: () => queryClient.invalidateQueries(listPetsOptions()),
});

createPet.mutate({ body: { name: 'Bella' } });
```

`listPetsOptions()` without an input matches every cached `listPets` query. When an operation needs an input, use its ID to do the same: `invalidateQueries({ queryKey: ['getPet'] })`.

Operations with a query parameter such as `page`, `cursor` or `offset` also get infinite options. Only you know how your API numbers its pages, so add that part yourself:

```tsx
const pets = useInfiniteQuery({
  ...listPetsInfiniteOptions({ query: { limit: 50 } }),
  initialPageParam: 1,
  getNextPageParam: (lastPage, pages, page = 1) => (lastPage.length ? page + 1 : undefined),
});
```

Upload mutations take the plain input and call `toFormData` for you. Some operations get no Query helper: reads with cookie parameters, because query keys can end up in the page's HTML, and reads that return a file or an event stream, because those can't be cached.

If your middleware throws redirects, or you want data loaded on the server to reach the browser, add [`@tanstack/react-router-ssr-query`](https://tanstack.com/router/latest/docs/integrations/query) as the example app does.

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

### File downloads

Operations that respond with a file, or anything else that isn't JSON or text, return a `Response`:

```ts
const response = await getPhotoFn({ data: { path: { petId: 1 } } });
const photo = await response.blob();
```

With the Fetch client the file streams through your server. With the Axios client your server reads it into memory first.

### Event streams

Operations that respond with `text/event-stream` send their events to the browser as they arrive. Read them with `readEvents`:

```ts
import { readEvents } from 'hey-api-tanstack-start/runtime';

for await (const event of readEvents(watchPetsFn)) {
  console.log(event.name);
}
```

If the operation has an input, pass it next to the options that `readEvents` gives you:

```ts
readEvents((options) => chatFn({ ...options, data: { body: { prompt: 'Hi' } } }));
```

Leaving the loop closes the connection, all the way to your API. To stop from outside the loop, for example when a component unmounts, pass an `AbortSignal`. The [example app](examples/basic/src/routes/index.tsx) does this.

The loop throws when the API or the connection fails. To reconnect instead, say how many times in a row to try:

```ts
readEvents(watchPetsFn, { retries: 5, signal });
```

Every retry makes the call again, so don't use this for calls that must not run twice, such as sending a prompt. Events sent while the connection was down are missed. A stream that ends normally is not reopened.

Some APIs, such as OpenAI's, offer JSON and a stream on the same endpoint. Hey API then generates the JSON version. List the operations you want as a stream:

```ts
import { defineConfig as tanstackStart, preferEventStreams } from 'hey-api-tanstack-start';

export default defineConfig({
  // ...
  parser: { patch: { operations: preferEventStreams(['createChatCompletion']) } },
});
```

You still have to ask the API for a stream the way it expects, such as with `stream: true` in the body.

### Cookies

Cookie parameters in your spec become a `cookies` field in the input:

```ts
await getSessionFn({ data: { cookies: { session_id: id } } });
```

### Errors

When the API answers with an error, the function throws the API's error body as it is. It is usually a plain object, not an `Error`, even though TanStack Query types `error` as one. With the Axios client it is Axios's own error instead.

## Security

Every server function is a public endpoint of your app. If your server adds an API token, anyone who can reach your app can call every generated function with that token, including the ones that delete things.

Use `filter` to generate only what the browser needs, and `middleware` to check who is calling. TypeScript types are not checked in production, so also turn on Hey API's own validation, which then runs on your server:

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
| `query` | `false` | Also generate [TanStack Query helpers](#tanstack-query). |
| `strict` | `false` | Set to `true` to turn on TanStack Start's serialization type check. It rejects `unknown`, which most real specs produce somewhere. |

`GET` and `HEAD` operations become `GET` server functions. Everything else becomes `POST`, and so do operations with cookie parameters, because `GET` puts the input in the URL.

## What is tested

CI type-checks the generated code with the fetch and axios clients, Zod, class-based SDKs, both response styles and the TanStack Query helpers, and builds the React example. The Solid option is type-checked too.

Checked once by hand: the public specs of eight APIs, including GitHub, GitLab and Stripe (v0.4.0), a Solid app in a browser (v0.4.0), and live calls to crates.io and GitLab (v0.2.1).

## Contributing

```sh
npm install
npm test
```

Good places to start are the [open issues](https://github.com/PSHESHIK/hey-api-tanstack-start/issues).

## License

[MIT](LICENSE)
