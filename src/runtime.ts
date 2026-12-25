/** `FormData` that remembers which input it was built from, for type checking only. */
export type TypedFormData<T> = FormData & { readonly '~input'?: T };

const FILE = '$file';
const INPUT = 'input';

/**
 * Packs the input of an upload into `FormData`, the only format in which
 * TanStack Start can send files to a server function.
 */
export function toFormData<T>(input: T): TypedFormData<T> {
  const form = new FormData();
  const files: Array<Blob> = [];
  const json = JSON.stringify(input, (_key, value: unknown) =>
    value instanceof Blob ? { [FILE]: files.push(value) - 1 } : value,
  );
  form.set(INPUT, json);
  files.forEach((file, index) => form.set(`${FILE}${index}`, file));
  return form;
}

/** Reverses {@link toFormData}. Used by the generated server functions. */
export function fromFormData<T>(form: TypedFormData<T>): T {
  const json = form instanceof FormData ? form.get(INPUT) : undefined;
  if (typeof json !== 'string') {
    throw new Error('Expected FormData created with toFormData()');
  }
  return JSON.parse(json, (_key, value: unknown) => {
    if (typeof value !== 'object' || value === null || !(FILE in value)) return value;
    const file = form.get(`${FILE}${String(value[FILE])}`);
    if (!(file instanceof Blob)) throw new Error('The form is missing an uploaded file');
    return file;
  }) as T;
}

/** Builds a `Cookie` header. Returns `undefined` when there is nothing to send. */
export function serializeCookies(
  cookies: Record<string, boolean | number | string | null | undefined>,
): string | undefined {
  const pairs = Object.entries(cookies)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([name, value]) => `${name}=${encodeURIComponent(String(value))}`);
  return pairs.length ? pairs.join('; ') : undefined;
}

interface SseOptions {
  onSseError: (error: unknown) => void;
  signal: AbortSignal;
}

/**
 * Turns an event stream of the SDK into one that a server function can return.
 * Closes the connection to the API when the browser goes away.
 */
export function toEventStream<T>(
  open: (options: SseOptions) => Promise<{ stream: AsyncGenerator<T> }>,
): ReadableStream<T> {
  const controller = new AbortController();
  let events: AsyncGenerator<T>;
  let failure: { error: unknown } | undefined;
  return new ReadableStream<T>(
    {
      async start() {
        // The SDK reports errors here instead of throwing them.
        const onSseError = (error: unknown) => {
          failure = { error };
        };
        events = (await open({ onSseError, signal: controller.signal })).stream;
      },
      async pull(stream) {
        const { done, value } = await events.next();
        if (controller.signal.aborted) return;
        if (!done) stream.enqueue(value);
        else if (failure) stream.error(failure.error);
        else stream.close();
      },
      cancel: () => controller.abort(),
    },
    { highWaterMark: 0 },
  );
}

/** Pass these on to the server function. */
export interface StreamCallOptions {
  fetch: typeof fetch;
  signal: AbortSignal;
}

/** How long events that already arrived get to come through after the connection ends. */
const DRAIN_MS = 1000;

export interface ReadEventsOptions {
  /**
   * How many times in a row to try again after the API or the connection fails.
   * Every retry makes the call again, so leave this at 0 for calls that must not
   * run twice, such as sending a prompt.
   *
   * @default 0
   */
  retries?: number;
  /** Stops reading, and closes the connection. */
  signal?: AbortSignal;
}

/**
 * Reads the events of a streaming server function. Leaving the loop or aborting
 * `signal` closes the connection.
 */
export async function* readEvents<T>(
  call: (options: StreamCallOptions) => Promise<ReadableStream<T>>,
  { retries = 0, signal }: ReadEventsOptions = {},
): AsyncGenerator<T, void, undefined> {
  let failures = 0;
  while (!signal?.aborted) {
    try {
      for await (const event of readConnection(call, signal)) {
        failures = 0;
        yield event;
      }
      return;
    } catch (error) {
      // Redirects and "not found" are thrown too, but are not errors.
      if (failures >= retries || !(error instanceof Error)) throw error;
      await sleep(Math.min(1000 * 2 ** failures, 30_000), signal);
      failures++;
    }
  }
}

function sleep(ms: number, signal: AbortSignal | undefined) {
  return new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal?.addEventListener('abort', finish);
  });
}

/**
 * TanStack Start keeps a stream open and silent when its connection is lost or
 * aborted, so this watches the connection and ends the loop itself.
 */
async function* readConnection<T>(
  call: (options: StreamCallOptions) => Promise<ReadableStream<T>>,
  signal: AbortSignal | undefined,
): AsyncGenerator<T, void, undefined> {
  const controller = new AbortController();
  let reader: ReadableStreamDefaultReader<T> | undefined;
  const stop = () => {
    controller.abort();
    void reader?.cancel().catch(() => {});
  };
  signal?.addEventListener('abort', stop, { once: true });

  let closed = false;
  let lost = false;
  let waiting = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stopIfLost = () => {
    if (!closed || !waiting) return;
    timer = setTimeout(() => {
      lost = true;
      stop();
    }, DRAIN_MS);
  };
  const onClosed = () => {
    closed = true;
    stopIfLost();
  };
  const watchedFetch: typeof fetch = async (...args) => {
    const response = await fetch(...args);
    if (!response.body) return response;
    const [body, watched] = response.body.tee();
    void watched.pipeTo(new WritableStream()).then(onClosed, onClosed);
    return new Response(body, response);
  };

  try {
    reader = (await call({ fetch: watchedFetch, signal: controller.signal })).getReader();
    while (!controller.signal.aborted) {
      waiting = true;
      stopIfLost();
      const { done, value } = await reader.read();
      waiting = false;
      clearTimeout(timer);
      if (done) break;
      yield value;
    }
    if (lost) throw new Error('The connection was lost before the stream ended');
  } catch (error) {
    if (lost || !controller.signal.aborted) throw error;
  } finally {
    signal?.removeEventListener('abort', stop);
    stop();
  }
}

/**
 * Turns a file from the SDK into a response that a server function can return.
 * The file could be a web page that someone uploaded, so the headers keep a
 * browser from running it as part of your app.
 */
export function toDownload(result: unknown): Response {
  // The Axios client has the headers on the result itself.
  const { data, headers, response } = result as {
    data: BodyInit | null;
    headers?: Record<string, string>;
    response?: Response;
  };
  const source = new Headers(response?.headers ?? headers);
  const target = new Headers({
    'content-security-policy': 'sandbox',
    'content-type': source.get('content-type') ?? 'application/octet-stream',
    'x-content-type-options': 'nosniff',
  });
  const fileName = source.get('content-disposition')?.match(/;.*/)?.[0] ?? '';
  target.set('content-disposition', `attachment${fileName}`);
  return new Response(data, { headers: target });
}
