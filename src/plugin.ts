import { $, applyNaming, type IR } from '@hey-api/openapi-ts';

import { type InputField, inputFields, isUpload, unsupportedReason } from './operation.js';
import type { TanStackStartPlugin } from './types.js';

/** Hey API leaves cookies out of its types, so spell them out. */
function cookiesType({ parameters, required }: InputField) {
  const primitive = ({ schema }: IR.ParameterObject) => {
    if (schema.type === 'integer' || schema.type === 'number') return 'number';
    return schema.type === 'boolean' ? 'boolean' : 'string';
  };
  const cookies = $.type.object();
  for (const param of parameters) {
    cookies.prop(param.name, (p) => p.required(param.required ?? false).type(primitive(param)));
  }
  return $.type.object().prop('cookies', (p) => p.required(required).type(cookies));
}

export const handler: TanStackStartPlugin['Handler'] = ({ plugin }) => {
  const { filter, naming, strict } = plugin.config;
  const { createServerFn, fromFormData, serializeCookies, TypedFormData } = plugin.imports;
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
      const upload = isUpload(operation);
      const inputRequired = upload || fields.some((field) => field.required);

      // Forward only declared fields. The input comes from the browser, and the
      // SDK also accepts options like `baseUrl` that the browser must not control.
      const request = $.object().pretty();
      const pick = ({ key, parameters, required }: InputField) => {
        const picked = $.object().pretty();
        for (const { name } of parameters) {
          picked.prop(
            name,
            $('input')
              .attr(key)
              .optional(!inputRequired)
              .attr(name)
              .optional(!inputRequired || !required),
          );
        }
        return picked;
      };
      const cookies = fields.find((field) => field.key === 'cookies');
      const headers = fields.find((field) => field.key === 'headers');
      for (const { key } of fields) {
        if (key === 'cookies' || key === 'headers') continue;
        request.prop(key, $('input').attr(key).optional(!inputRequired));
      }
      if (cookies || headers) {
        const picked = headers ? pick(headers) : $.object().pretty();
        if (cookies) picked.prop('Cookie', $(serializeCookies).call(pick(cookies)));
        request.prop('headers', picked);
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

      // `GET` server functions carry their input in the URL, which ends up in
      // logs and browser history. Cookies are often secrets, so send those by `POST`.
      const isGet = (operation.method === 'get' || operation.method === 'head') && !cookies;
      const serverFnOptions = $.object().prop('method', $.literal(isGet ? 'GET' : 'POST'));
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
        const sdkFields = fields.filter((field) => field.key !== 'cookies');
        const types = [
          ...(sdkFields.length
            ? [
                $.type('Pick')
                  .generic($.type(dataType))
                  .generic($.type.or(...sdkFields.map((field) => $.type.literal(field.key)))),
              ]
            : []),
          ...(cookies ? [cookiesType(cookies)] : []),
        ];
        const inputType = types.length > 1 ? $.type.and(...types) : types[0]!;
        builder = builder.attr('validator').call(
          upload
            ? $.func()
                .param('form', (p) => p.type($.type(TypedFormData).generic(inputType)))
                .do($(fromFormData).call('form').return())
            : $.func()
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
