interface Operation {
  operationId?: string;
  responses?: object;
}

/**
 * For APIs that offer JSON and an event stream on the same endpoint. Hey API
 * generates the JSON version, unless you list the operation here:
 *
 * ```ts
 * parser: { patch: { operations: preferEventStreams(['createChatCompletion']) } }
 * ```
 */
export function preferEventStreams(operationIds: ReadonlyArray<string>) {
  return (_method: string, _path: string, operation: Operation): void => {
    if (!operationIds.includes(operation.operationId ?? '')) return;
    const responses: Array<{ content?: Record<string, unknown> }> = Object.values(
      operation.responses ?? {},
    );
    for (const response of responses) {
      const stream = response.content?.['text/event-stream'];
      if (stream) response.content = { 'text/event-stream': stream };
    }
  };
}
