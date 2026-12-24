import { $, applyNaming } from '@hey-api/openapi-ts';

import { inputFields, unsupportedReason } from './operation.js';
import type { TanStackStartPlugin } from './types.js';

export const handler: TanStackStartPlugin['Handler'] = ({ plugin }) => {
  const { filter, naming, strict } = plugin.config;
  const { createServerFn } = plugin.imports;
  const middlewareSymbols = Object.values(plugin.imports.middleware);
  const responseStyle = plugin.getPluginOrThrow('@hey-api/sdk').config.responseStyle;

  plugin.forEach(
    'operation',
    ({ operation }) => {
      if (!filter(operation)) return;

      const reason = unsupportedReason(operation);
      if (reason) {
        console.warn(`[tanstack-start] skipped ${operation.id}: ${reason}`);
        return;
      }

      const fields = inputFields(operation);
      const inputRequired = fields.some((field) => field.required);

      // Forward only declared fields. The input comes from the browser, and the
      // SDK also accepts options like `baseUrl` that the browser must not control.
      const request = $.object().pretty();
      for (const { headers, key, required } of fields) {
        const value = $('input').attr(key).optional(!inputRequired);
        if (headers) {
          const picked = $.object().pretty();
          for (const header of headers) {
            picked.prop(
              header,
              $('input')
                .attr(key)
                .optional(!inputRequired)
                .attr(header)
                .optional(!inputRequired || !required),
            );
          }
          request.prop(key, picked);
        } else {
          request.prop(key, value);
        }
      }
      request.prop('throwOnError', $.literal(true));

      const callSdk = $.lazy((ctx) =>
        ctx
          .access(
            plugin.referenceSymbol({
              category: 'sdk',
              resource: 'operation',
              resourceId: operation.id,
            }),
          )
          .call(request)
          .await(),
      );

      const serverFnOptions = $.object().prop(
        'method',
        $.literal(operation.method === 'get' || operation.method === 'head' ? 'GET' : 'POST'),
      );
      if (!strict) serverFnOptions.prop('strict', $.literal(false));

      let builder: any = $(createServerFn).call(serverFnOptions);
      if (middlewareSymbols.length) {
        builder = builder
          .attr('middleware')
          .call($.array(...middlewareSymbols.map((symbol) => $(symbol))));
      }

      const handlerFn = $.func().async();
      if (fields.length) {
        const dataType = plugin.referenceSymbol({
          category: 'type',
          resource: 'operation',
          resourceId: operation.id,
          role: 'data',
        });
        const inputType = $.type('Pick')
          .generic($.type(dataType))
          .generic($.type.or(...fields.map((field) => $.type.literal(field.key))));
        builder = builder.attr('validator').call(
          $.func()
            .param('input', (p) => p.optional(!inputRequired).type(inputType))
            .do($('input').return()),
        );
        handlerFn.param((p) => p.object({ data: 'input' }));
      }
      if (responseStyle === 'data') {
        handlerFn.do($.return(callSdk));
      } else {
        handlerFn.do($.const().object('data').assign(callSdk), $('data').return());
      }

      const symbol = plugin.symbol(
        applyNaming(operation.id, { casing: 'camelCase', name: naming }),
        {
          meta: {
            category: 'server-function',
            resource: 'operation',
            resourceId: operation.id,
          },
        },
      );
      const statement = $.const(symbol).export().assign(builder.attr('handler').call(handlerFn));
      const docs = [operation.summary, operation.description].filter(Boolean) as Array<string>;
      if (operation.deprecated) docs.push('@deprecated');
      if (docs.length) {
        statement.doc(docs.join('\n\n').replaceAll('*/', '*\\/').split('\n'));
      }
      plugin.node(statement);
    },
    { order: 'declarations' },
  );
};
