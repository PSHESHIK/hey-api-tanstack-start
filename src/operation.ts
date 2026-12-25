import type { IR } from '@hey-api/openapi-ts';

type ParameterGroup = keyof IR.ParametersObject;

const isBinary = (schema: IR.SchemaObject) => schema.format === 'binary';

/** Media types that the Hey API clients return as a `Blob`. */
const binaryMediaType = /^(audio|image|video)\/|^application\/(gzip|octet-stream|pdf|zip)\b/;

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

/** Why an operation can't cross the server function boundary, if it can't. */
export function unsupportedReason(operation: IR.OperationObject): string | undefined {
  for (const [status, response] of Object.entries(operation.responses ?? {})) {
    if (!response || !(status.startsWith('2') || status === 'default')) continue;
    if (isBinary(response.schema) || binaryMediaType.test(response.mediaType ?? '')) {
      return 'binary responses are not supported yet';
    }
  }
  return undefined;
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
