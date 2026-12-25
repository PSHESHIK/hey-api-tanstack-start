import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  fromFormData,
  readEvents,
  serializeCookies,
  type StreamCallOptions,
  toDownload,
  toEventStream,
  toFormData,
} from '../src/runtime.js';

describe('toFormData and fromFormData', () => {
  it('round-trips files next to other values', async () => {
    const input = {
      body: {
        caption: 'Rex',
        files: [new File(['a'], 'a.txt', { type: 'text/plain' }), new File(['b'], 'b.txt')],
      },
      path: { petId: 1 },
    };
    const output = fromFormData(toFormData(input));
    expect(output.path).toEqual({ petId: 1 });
    expect(output.body.caption).toBe('Rex');
    expect(output.body.files.map((file) => file.name)).toEqual(['a.txt', 'b.txt']);
    expect(await output.body.files[1]!.text()).toBe('b');
  });

  it('round-trips a file as the whole body', async () => {
    const output = fromFormData(toFormData({ body: new Blob(['raw']) }));
    expect(await output.body.text()).toBe('raw');
  });

  it('rejects anything toFormData did not build', () => {
    expect(() => fromFormData(new FormData())).toThrow('toFormData()');
    expect(() => fromFormData({ body: 1 } as never)).toThrow('toFormData()');
    const form = new FormData();
    form.set('input', '{"body":{"$file":0}}');
    expect(() => fromFormData(form)).toThrow('missing an uploaded file');
  });
});

describe('serializeCookies', () => {
  it('skips missing values and returns undefined when empty', () => {
    expect(serializeCookies({ a: 1, b: undefined, c: false })).toBe('a=1; c=false');
    expect(serializeCookies({ a: undefined })).toBeUndefined();
  });

  it('does not let a value add another cookie or header', () => {
    expect(serializeCookies({ theme: 'x; admin=1\r\nX-Evil: 1' })).toBe(
      'theme=x%3B%20admin%3D1%0D%0AX-Evil%3A%201',
    );
  });
});

describe('toEventStream', () => {
  it('passes events on and ends', async () => {
    const reader = toEventStream(async () => ({
      stream: (async function* () {
        yield 1;
        yield 2;
      })(),
    })).getReader();
    expect(await reader.read()).toEqual({ done: false, value: 1 });
    expect(await reader.read()).toEqual({ done: false, value: 2 });
    expect((await reader.read()).done).toBe(true);
  });

  it('fails when the SDK reports an error', async () => {
    const reader = toEventStream(async ({ onSseError }) => ({
      stream: (async function* () {
        yield 1;
        onSseError(new Error('SSE failed: 401'));
      })(),
    })).getReader();
    expect(await reader.read()).toEqual({ done: false, value: 1 });
    await expect(reader.read()).rejects.toThrow('SSE failed: 401');
  });

  it('aborts the request to the API when it is cancelled, even between events', async () => {
    let signal: AbortSignal | undefined;
    const reader = toEventStream(async (options) => {
      signal = options.signal;
      return {
        stream: (async function* () {
          yield await new Promise<number>(() => {});
        })(),
      };
    }).getReader();
    void reader.read();
    await vi.waitFor(() => expect(signal).toBeDefined());
    await reader.cancel();
    expect(signal!.aborted).toBe(true);
  });
});

describe('readEvents', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** A call whose events and connection are controlled separately, as in TanStack Start. */
  function fakeCall() {
    let events!: ReadableStreamDefaultController<number>;
    let connection!: ReadableStreamDefaultController<Uint8Array>;
    let signal!: AbortSignal;
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (connection = c) });
    vi.stubGlobal('fetch', async () => new Response(body));
    const call = async (options: StreamCallOptions) => {
      signal = options.signal;
      await options.fetch('http://localhost');
      return new ReadableStream<number>({ start: (c) => void (events = c) });
    };
    return { call, connection: () => connection, events: () => events, signal: () => signal };
  }

  it('closes the connection when the loop is left', async () => {
    const fake = fakeCall();
    const iterator = readEvents(fake.call);
    const first = iterator.next();
    await vi.waitFor(() => fake.events().enqueue(1));
    expect((await first).value).toBe(1);
    expect(fake.signal().aborted).toBe(false);
    await iterator.return();
    expect(fake.signal().aborted).toBe(true);
  });

  it('ends quietly when aborted while waiting', async () => {
    const fake = fakeCall();
    const controller = new AbortController();
    const next = readEvents(fake.call, { signal: controller.signal }).next();
    await vi.waitFor(() => expect(fake.events()).toBeDefined());
    controller.abort();
    expect(await next).toEqual({ done: true, value: undefined });
    expect(fake.signal().aborted).toBe(true);
  });

  it('fails when the connection is lost, after the events that arrived', async () => {
    const fake = fakeCall();
    const iterator = readEvents(fake.call);
    const first = iterator.next();
    await vi.waitFor(() => fake.events().enqueue(1));
    fake.events().enqueue(2);
    fake.connection().error(new Error('network'));
    expect((await first).value).toBe(1);
    expect((await iterator.next()).value).toBe(2);
    await expect(iterator.next()).rejects.toThrow('connection was lost');
  });

  it('retries, and starts counting again after an event', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const iterator = readEvents(
      async () => {
        calls++;
        if (calls % 2) throw new Error('down');
        const events = [calls];
        return new ReadableStream<number>({
          pull: (c) => (events.length ? c.enqueue(events.pop()!) : c.error(new Error('cut'))),
        });
      },
      { retries: 2 },
    );
    const next = async () => {
      const result = iterator.next();
      await vi.advanceTimersByTimeAsync(5000);
      return (await result).value;
    };
    expect([await next(), await next(), await next()]).toEqual([2, 4, 6]);
  });

  it('gives up after the last retry', async () => {
    vi.useFakeTimers();
    const call = vi.fn(() => Promise.reject(new Error('down')));
    const next = expect(readEvents(call, { retries: 2 }).next()).rejects.toThrow('down');
    await vi.advanceTimersByTimeAsync(5000);
    await next;
    expect(call).toHaveBeenCalledTimes(3);
  });

  it('stops waiting for a retry when aborted', async () => {
    const controller = new AbortController();
    const call = vi.fn(() => Promise.reject(new Error('down')));
    const next = readEvents(call, { retries: 2, signal: controller.signal }).next();
    await vi.waitFor(() => expect(call).toHaveBeenCalled());
    controller.abort();
    expect((await next).done).toBe(true);
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('passes on errors of the call', async () => {
    const failing = readEvents(() => Promise.reject(new Error('no access')));
    await expect(failing.next()).rejects.toThrow('no access');
  });
});

describe('toDownload', () => {
  it('keeps the file, its type and its name', async () => {
    const headers = {
      'content-disposition': 'inline; filename="rex.png"',
      'content-type': 'image/png',
    };
    const source = new Response('bytes', { headers });
    const response = toDownload({ data: source.body, response: source });
    expect(await response.text()).toBe('bytes');
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="rex.png"');
  });

  it('stops browsers from running the file, and drops other headers', () => {
    const headers = { 'content-type': 'text/html', 'set-cookie': 'a=b' };
    const result = toDownload({ data: Buffer.from('<script>'), headers }).headers;
    expect(result.get('content-disposition')).toBe('attachment');
    expect(result.get('content-security-policy')).toBe('sandbox');
    expect(result.get('x-content-type-options')).toBe('nosniff');
    expect(result.has('set-cookie')).toBe(false);
  });
});
