import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createClient, type UserConfig as HeyApiConfig } from '@hey-api/openapi-ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { defineConfig, preferEventStreams, type UserConfig } from '../src/index.js';

const root = join(import.meta.dirname, '..');
const tmp = join(root, '.tmp', 'test');

type Options = Omit<UserConfig, 'name'>;

async function generate(
  name: string,
  options: Options = {},
  plugins: NonNullable<HeyApiConfig['plugins']> = ['@hey-api/client-fetch'],
) {
  const output = join(tmp, name);
  await createClient({
    input: join(root, 'test/fixtures/api.json'),
    logs: { level: 'silent' },
    output: { module: { extension: '' }, path: output },
    plugins: [...plugins, defineConfig(options)],
  });
  return readFileSync(join(output, 'tanstack-start.gen.ts'), 'utf8');
}

/** Type-checks a file placed next to the generated output. */
function typecheck(name: string, source: string) {
  const file = join(tmp, name, 'usage.ts');
  writeFileSync(file, source);
  try {
    execFileSync(
      process.execPath,
      [
        join(root, 'node_modules/typescript/bin/tsc'),
        ...'--noEmit --strict --skipLibCheck --module esnext --moduleResolution bundler --target es2022 --lib es2022,dom,dom.iterable'.split(
          ' ',
        ),
        file,
      ],
      { encoding: 'utf8' },
    );
    return '';
  } catch (error) {
    const { stdout } = error as { stdout: string };
    // Without type errors to report, the type checker itself failed to run.
    if (!stdout.includes('error TS')) throw error;
    return stdout;
  }
}

let defaultCode: string;

beforeAll(async () => {
  rmSync(tmp, { force: true, recursive: true });
  mkdirSync(tmp, { recursive: true });
  defaultCode = await generate('default');
});
afterAll(() => rmSync(tmp, { force: true, recursive: true }));

describe('tanstack-start plugin', () => {
  it('generates server functions that type-check', () => {
    expect(defaultCode).toMatchSnapshot();
    const errors = typecheck(
      'default',
      `import { readEvents, toFormData } from 'hey-api-tanstack-start/runtime';
import { chatFn, createPetFn, getHealthFn, getPetFn, getPhotoFn, getSessionFn, getThemeFn, listPetsFn, uploadPhotoFn, uploadRawFn, watchEventsFn } from './tanstack-start.gen';
const file = new File(['x'], 'x.png');
await uploadPhotoFn({ data: toFormData({ body: { file }, path: { petId: 1 } }) });
await uploadRawFn({ data: toFormData({ body: file, path: { petId: 1 } }) });
// @ts-expect-error petId is a number
await uploadPhotoFn({ data: toFormData({ body: { file }, path: { petId: 'x' } }) });
// @ts-expect-error file is required
await uploadPhotoFn({ data: toFormData({ body: {}, path: { petId: 1 } }) });
await getThemeFn();
const photo: Blob = await (await getPhotoFn({ data: { path: { petId: 1 } } })).blob();
for await (const event of readEvents(watchEventsFn)) event.trim();
for await (const { text } of readEvents((options) => chatFn({ ...options, data: { body: { prompt: 'Hi' } } }))) text.trim();
// @ts-expect-error prompt is a string
readEvents((options) => chatFn({ ...options, data: { body: { prompt: 1 } } }));
await getSessionFn({ data: { cookies: { session_id: 'abc' } } });
// @ts-expect-error session_id is required
await getSessionFn({ data: { cookies: {} } });
const pet = await getPetFn({ data: { headers: { 'X-Tenant': 'a' }, path: { petId: 1 } } });
export const name: string = pet.name;
export const ok: boolean = (await getHealthFn()).ok;
await listPetsFn();
await listPetsFn({ data: { query: { limit: 1 } } });
await createPetFn({ data: { body: { name: 'Rex' } } });
// @ts-expect-error petId is a number
await getPetFn({ data: { headers: { 'X-Tenant': 'a' }, path: { petId: 'x' } } });
// @ts-expect-error input is required
await createPetFn();
// @ts-expect-error baseUrl must not be accepted from the browser
await createPetFn({ data: { baseUrl: 'https://evil.example', body: { name: 'Rex' } } });
`,
    );
    expect(errors).toBe('');
  });

  it('never spreads browser input into the SDK call', () => {
    expect(defaultCode).not.toContain('...');
  });

  it('applies filter, naming, strict and framework', async () => {
    const code = await generate('options', {
      filter: ({ id }) => id === 'listPets' || id === 'getPet',
      framework: 'solid',
      naming: 'server_{{name}}',
      strict: true,
    });
    expect(code).toContain("from '@tanstack/solid-start'");
    expect(code).toContain('serverListPets');
    expect(code).toContain("createServerFn({ method: 'GET' })");
    expect(code).not.toMatch(/createPet|deletePet/);
    expect(typecheck('options', "import './tanstack-start.gen';")).toBe('');
  });

  it('keeps cookies out of URLs', async () => {
    const code = await generate('cookies', { filter: ({ id }) => id === 'getSession' });
    expect(code).toContain("createServerFn({ method: 'POST', strict: false })");
  });

  it('generates TanStack Query helpers that type-check', async () => {
    const code = await generate('query', { query: true });
    expect(code).toMatchSnapshot();
    const errors = typecheck(
      'query',
      `import { QueryClient, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { createPetMutation, getHealthOptions, getPetOptions, listPetsInfiniteOptions, listPetsOptions, uploadPhotoMutation } from './tanstack-start.gen';
const client = new QueryClient();
const headers = { 'X-Tenant': 'a' };
export const name: string = (await client.ensureQueryData(getPetOptions({ headers, path: { petId: 1 } }))).name;
export const cached: string | undefined = client.getQueryData(listPetsOptions().queryKey)?.[0]?.name;
export function usePets() {
  const ok: boolean | undefined = useQuery(getHealthOptions()).data?.ok;
  const first: string | undefined = useQuery({ ...listPetsOptions({ query: { limit: 1 } }), staleTime: 1 }).data?.[0]?.name;
  const create = useMutation({ ...createPetMutation(), onSuccess: (pet) => pet.name.trim() });
  create.mutate({ body: { name: 'Rex' } });
  // @ts-expect-error name is a string
  create.mutate({ body: { name: 1 } });
  useMutation(uploadPhotoMutation()).mutate({ body: { file: new File(['x'], 'x.png') }, path: { petId: 1 } });
  const pages = useInfiniteQuery({
    ...listPetsInfiniteOptions({ query: { limit: 2 } }),
    initialPageParam: 1,
    getNextPageParam: (last, _pages, page = 1) => (last.length ? page + 1 : undefined),
  });
  const paged: string | undefined = pages.data?.pages[0]?.[0]?.name;
  // @ts-expect-error page is a number
  useInfiniteQuery({ ...listPetsInfiniteOptions(), initialPageParam: 'x', getNextPageParam: () => 1 });
  return { first, ok, paged };
}
// @ts-expect-error input is required
getPetOptions();
// @ts-expect-error petId is a number
getPetOptions({ headers, path: { petId: 'x' } });
`,
    );
    expect(errors).toBe('');
  });

  it('generates TanStack Query helpers for Solid', async () => {
    const code = await generate('query-solid', { framework: 'solid', query: true });
    expect(code).toContain("from '@tanstack/solid-query'");
    const errors = typecheck(
      'query-solid',
      `import { useMutation, useQuery } from '@tanstack/solid-query';
import { createPetMutation, listPetsOptions } from './tanstack-start.gen';
export const name = (): string | undefined => useQuery(() => listPetsOptions()).data?.[0]?.name;
useMutation(() => createPetMutation()).mutate({ body: { name: 'Rex' } });
`,
    );
    expect(errors).toBe('');
  });

  it('keeps cookies out of query keys', async () => {
    const code = await generate('query-cookies', {
      filter: ({ id }) => id === 'getSession',
      query: true,
    });
    expect(code).toContain('getSessionFn');
    expect(code).not.toContain('getSessionOptions');
  });

  it('generates the stream when an endpoint also offers JSON', () => {
    const content = { 'application/json': {}, 'text/event-stream': {} };
    const chat = { operationId: 'chat', responses: { 200: { content } } };
    const other = { operationId: 'other', responses: { 200: { content } } };
    const patch = preferEventStreams(['chat']);
    patch('post', '/chat', chat);
    patch('post', '/other', other);
    expect(Object.keys(chat.responses[200].content)).toEqual(['text/event-stream']);
    expect(Object.keys(other.responses[200].content)).toHaveLength(2);
  });

  it('attaches middleware in order', async () => {
    const code = await generate('middleware', {
      middleware: [
        { from: './mw', name: 'log' },
        { from: './mw', name: 'auth' },
      ],
    });
    expect(code).toContain('.middleware([log, auth])');
    writeFileSync(
      join(tmp, 'middleware', 'mw.ts'),
      `import { createMiddleware } from '@tanstack/react-start';
export const log = createMiddleware({ type: 'function' }).server(({ next }) => next());
export const auth = createMiddleware({ type: 'function' }).server(({ next }) => next());
`,
    );
    expect(typecheck('middleware', "import './tanstack-start.gen';")).toBe('');
  });

  it.each([
    ['data', [{ name: '@hey-api/client-fetch' }, { name: '@hey-api/sdk', responseStyle: 'data' }]],
    ['axios', ['@hey-api/client-axios']],
    ['zod', ['@hey-api/client-fetch', 'zod', { name: '@hey-api/sdk', validator: true }]],
    [
      'classes',
      ['@hey-api/client-fetch', { name: '@hey-api/sdk', operations: { strategy: 'single' } }],
    ],
  ] as Array<[string, NonNullable<HeyApiConfig['plugins']>]>)(
    'works with the %s setup',
    async (name, plugins) => {
      const code = await generate(name, {}, plugins);
      expect(code).toMatchSnapshot();
      expect(
        typecheck(
          name,
          `import { readEvents } from 'hey-api-tanstack-start/runtime';
import { chatFn, getPetFn, getPhotoFn } from './tanstack-start.gen';
const photo: Blob = await (await getPhotoFn({ data: { path: { petId: 1 } } })).blob();
for await (const { text } of readEvents((options) => chatFn({ ...options, data: { body: { prompt: 'Hi' } } }))) text.trim();
const pet = await getPetFn({ data: { headers: { 'X-Tenant': 'a' }, path: { petId: 1 } } });
export const name: string = pet.name;
`,
        ),
      ).toBe('');
    },
  );
});
