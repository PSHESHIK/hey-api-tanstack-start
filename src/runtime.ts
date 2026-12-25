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
