import { $, applyNaming, type IR } from '@hey-api/openapi-ts';

import type { PluginInstance } from './types.js';

interface QueryHelper {
  inputRequired: boolean;
  /** Type of the input. Not set for operations without one. */
  inputType: ReturnType<typeof $.type | typeof $.type.and | typeof $.type.object> | undefined;
  operation: IR.OperationObject;
  serverFn: ReturnType<PluginInstance['symbol']>;
  upload: boolean;
}

/** Adds `listPetsOptions(input)`, for `useQuery` and `queryClient`. */
export function addQueryOptions(
  plugin: PluginInstance,
  { inputRequired, inputType, operation, serverFn }: QueryHelper,
): void {
  const id = $.literal(operation.id);
  const helper = $.func();
  const request = $.object();
  let queryKey: ReturnType<typeof $.array> | ReturnType<typeof $.ternary> = $.array(id);
  if (inputType) {
    helper.param('input', (p) => p.optional(!inputRequired).type(inputType));
    request.prop('data', $('input'));
    const withInput = $.array(id, $('input'));
    // Without an input the key is only the ID, so it matches every query of the operation.
    queryKey = inputRequired ? withInput : $.ternary('input').do(withInput).otherwise(queryKey);
  }
  request.prop('signal', $('signal'));

  const options = $.object()
    .pretty()
    .prop('queryKey', queryKey)
    .prop(
      'queryFn',
      $.func()
        .param((p) => p.object('signal'))
        .do($(serverFn).call(request).return()),
    );
  helper.do($(plugin.imports.queryOptions).call(options).return());
  addHelper(plugin, operation, '{{name}}Options', helper);
}

/** Adds `createPetMutation()`, for `useMutation`. */
export function addMutation(
  plugin: PluginInstance,
  { inputRequired, inputType, operation, serverFn, upload }: QueryHelper,
): void {
  const mutationFn = $.func();
  if (inputType) {
    mutationFn
      .param('input', (p) => p.optional(!inputRequired).type(inputType))
      .do(
        $(serverFn)
          .call(
            $.object().prop(
              'data',
              upload ? $(plugin.imports.toFormData).call('input') : $('input'),
            ),
          )
          .return(),
      );
  } else {
    mutationFn.do($(serverFn).call().return());
  }
  const helper = $.func().do($.object().pretty().prop('mutationFn', mutationFn).return());
  addHelper(plugin, operation, '{{name}}Mutation', helper);
}

function addHelper(
  plugin: PluginInstance,
  operation: IR.OperationObject,
  name: string,
  helper: Parameters<ReturnType<typeof $.const>['assign']>[0],
) {
  const symbol = plugin.symbol(applyNaming(operation.id, { casing: 'camelCase', name }));
  plugin.node($.const(symbol).export().assign(helper));
}
