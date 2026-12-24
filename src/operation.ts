import type { IR } from '@hey-api/openapi-ts';

const groups = ['path', 'query'] as const;

type ParameterGroup = keyof IR.ParametersObject;

function isGroupRequired(operation: IR.OperationObject, group: ParameterGroup): boolean {
  return Object.values(operation.parameters?.[group] ?? {}).some((param) => param.required);
}

/** Why an operation can't cross the server function boundary, if it can't. */
export function unsupportedReason(operation: IR.OperationObject): string | undefined {
  if (operation.body?.type === 'form-data' || operation.body?.type === 'octet-stream') {
    return 'file uploads are not supported yet';
  }
  for (const [status, response] of Object.entries(operation.responses ?? {})) {
    if (!response || !(status.startsWith('2') || status === 'default')) continue;
    if (response.mediaType === 'text/event-stream') return 'event streams are not supported yet';
    if (response.schema.format === 'binary') return 'binary responses are not supported yet';
  }
  return undefined;
}

export interface InputField {
  /** Declared header names. Only set for the `headers` field. */
  headers?: ReadonlyArray<string>;
  key: 'body' | 'headers' | 'path' | 'query';
  required: boolean;
}

/** The request fields an operation declares. Nothing else is forwarded to the SDK. */
export function inputFields(operation: IR.OperationObject): ReadonlyArray<InputField> {
  const fields: Array<InputField> = [];
  if (operation.body) fields.push({ key: 'body', required: operation.body.required ?? false });
  if (operation.parameters?.header) {
    fields.push({
      headers: Object.values(operation.parameters.header).map((param) => param.name),
      key: 'headers',
      required: isGroupRequired(operation, 'header'),
    });
  }
  for (const group of groups) {
    if (operation.parameters?.[group]) {
      fields.push({ key: group, required: isGroupRequired(operation, group) });
    }
  }
  return fields;
}
