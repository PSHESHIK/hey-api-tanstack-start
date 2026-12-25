import type { IR } from '@hey-api/openapi-ts';

type ParameterGroup = keyof IR.ParametersObject;

const isBinary = (schema: IR.SchemaObject) => schema.format === 'binary';

/** Media types that the Hey API clients read as a `Blob`. JSON is the exception. */
const fileMediaType = /^(?!application\/json)(application|audio|image|video)\/(?!.*\+json\b)/;

/** Uploads travel as `FormData`, because files can't be serialized any other way. */
export function isUpload({ body }: IR.OperationObject): boolean {
  if (!body) return false;
  return body.type === 'form-data' || body.type === 'octet-stream' || isBinary(body.schema);
}

/** Whether the SDK returns a live stream of events. Hey API decides it the same way. */
export function isEventStream({ responses }: IR.OperationObject): boolean {
  return Object.values(responses ?? {}).some(
    (response) => response?.mediaType === 'text/event-stream',
  );
}

/** Whether the operation responds with a file, or anything else that isn't JSON or text. */
export function isDownload({ responses }: IR.OperationObject): boolean {
  return Object.entries(responses ?? {}).some(
    ([status, response]) =>
      response &&
      (status.startsWith('2') || status === 'default') &&
      (isBinary(response.schema) || fileMediaType.test(response.mediaType ?? '')),
  );
}

/** Name of the query parameter that selects the page, if there is one. */
export function pageParameter({ parameters }: IR.OperationObject): string | undefined {
  return Object.values(parameters?.query ?? {}).find((param) => param.pagination === true)?.name;
}

export interface InputField {
  key: 'body' | 'cookies' | 'headers' | 'path' | 'query';
  /** Declared parameters. Only set for `cookies` and `headers`. */
  parameters: ReadonlyArray<IR.ParameterObject>;
  required: boolean;
}

const groups: ReadonlyArray<[InputField['key'], ParameterGroup]> = [
  ['cookies', 'cookie'],
  ['headers', 'header'],
  ['path', 'path'],
  ['query', 'query'],
];

/** The request fields an operation declares. Nothing else is forwarded to the SDK. */
export function inputFields(operation: IR.OperationObject): ReadonlyArray<InputField> {
  const fields: Array<InputField> = [];
  if (operation.body) {
    fields.push({ key: 'body', parameters: [], required: operation.body.required ?? false });
  }
  for (const [key, group] of groups) {
    const parameters = Object.values(operation.parameters?.[group] ?? {});
    if (parameters.length) {
      fields.push({ key, parameters, required: parameters.some((param) => param.required) });
    }
  }
  return fields;
}
