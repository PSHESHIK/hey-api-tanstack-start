import { $, applyNaming, type IR } from '@hey-api/openapi-ts';

import { type InputField, inputFields, isDownload, isEventStream, isUpload } from './operation.js';
import { addMutation, addQueryOptions } from './query.js';
import type { PluginInstance, TanStackStartPlugin } from './types.js';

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

interface RequestInput {
  cookies: InputField | undefined;
  fields: ReadonlyArray<InputField>;
  /** Whether the caller always has to pass an input. */
  required: boolean;
}

/**
 * Builds the options passed to the SDK. Forwards only declared fields, because
 * the input comes from the browser, and the SDK also accepts options like
 * `baseUrl` that the browser must not control.
 */
function requestOptions(plugin: PluginInstance, input: RequestInput) {
  const request = $.object().pretty();
  const pick = ({ key, parameters, required }: InputField) => {
    const picked = $.object().pretty();
    for (const { name } of parameters) {
      picked.prop(
        name,
        $('input')
          .attr(key)
          .optional(!input.required)
          .attr(name)
          .optional(!input.required || !required),
      );
    }
    return picked;
  };
  for (const { key } of input.fields) {
    if (key === 'cookies' || key === 'headers') continue;
    request.prop(key, $('input').attr(key).optional(!input.required));
  }
  const headers = input.fields.find((field) => field.key === 'headers');
  if (input.cookies || headers) {
    const picked = headers ? pick(headers) : $.object().pretty();
    if (input.cookies) {
      picked.prop('Cookie', $(plugin.imports.serializeCookies).call(pick(input.cookies)));
    }
    request.prop('headers', picked);
  }
  return request;
}

function inputType(
  plugin: PluginInstance,
  operation: IR.OperationObject,
  { cookies, fields }: RequestInput,
) {
  const sdkFields = fields.filter((field) => field.key !== 'cookies');
  const types = [];
  if (sdkFields.length) {
    const dataType = plugin.referenceSymbol({
      category: 'type',
      resource: 'operation',
      resourceId: operation.id,
      role: 'data',
    });
    types.push(
      $.type('Pick')
        .generic($.type(dataType))
        .generic($.type.or(...sdkFields.map((field) => $.type.literal(field.key)))),
    );
  }
  if (cookies) types.push(cookiesType(cookies));
  return types.length > 1 ? $.type.and(...types) : types[0]!;
}

export const handler: TanStackStartPlugin['Handler'] = ({ plugin }) => {
  const { filter, naming, query, strict } = plugin.config;
  const { createServerFn, fromFormData, toDownload, toEventStream, TypedFormData } = plugin.imports;
  const middlewareSymbols = Object.values(plugin.imports.middleware);
  const isAxios = plugin.getPlugin('@hey-api/client-axios') !== undefined;
  const responseStyle = plugin.getPluginOrThrow('@hey-api/sdk').config.responseStyle;

  plugin.forEach(
    'operation',
    ({ operation }) => {
      if (!filter(operation)) return;

      const fields = inputFields(operation);
      const cookies = fields.find((field) => field.key === 'cookies');
      const upload = isUpload(operation);
      const input: RequestInput = {
        cookies,
        fields,
        required: upload || fields.some((field) => field.required),
      };

      const stream = isEventStream(operation);
      const download = !stream && isDownload(operation);
      const request = requestOptions(plugin, input);
      if (stream) {
        // Without a limit, the SDK retries failed streams forever.
        request
          .prop('sseMaxRetryAttempts', $.literal(1))
          .prop('onSseError', $('stream').attr('onSseError'))
          .prop('signal', $('stream').attr('signal'));
      } else {
        request.prop('throwOnError', $.literal(true));
      }
      if (download) {
        if (isAxios) request.prop('responseType', $.literal('arraybuffer'));
        else request.prop('parseAs', $.literal('stream'));
        if (responseStyle === 'data') request.prop('responseStyle', $.literal('fields'));
      }

      const callSdk = $.lazy((ctx) =>
        ctx
          .access(
            plugin.referenceSymbol({
              category: 'sdk',
              resource: 'operation',
              resourceId: operation.id,
            }),
          )
          .call(request),
      );

      // `GET` server functions carry their input in the URL, which ends up in
      // logs and browser history. Cookies are often secrets, so send those by `POST`.
      const isRead = operation.method === 'get' || operation.method === 'head';
      const isGet = isRead && !cookies;
      const serverFnOptions = $.object().prop('method', $.literal(isGet ? 'GET' : 'POST'));
      if (!strict) serverFnOptions.prop('strict', $.literal(false));

      let builder = $(createServerFn).call(serverFnOptions);
      if (middlewareSymbols.length) {
        builder = builder
          .attr('middleware')
          .call($.array(...middlewareSymbols.map((symbol) => $(symbol))));
      }

      const handlerFn = stream ? $.func() : $.func().async();
      if (fields.length) {
        const type = inputType(plugin, operation, input);
        builder = builder.attr('validator').call(
          upload
            ? $.func()
                .param('form', (p) => p.type($.type(TypedFormData).generic(type)))
                .do($(fromFormData).call('form').return())
            : $.func()
                .param('input', (p) => p.optional(!input.required).type(type))
                .do($('input').return()),
        );
        handlerFn.param((p) => p.object({ data: 'input' }));
      }
      if (stream) {
        const open = $.func().param('stream').do($.return(callSdk));
        handlerFn.do($(toEventStream).call(open).return());
      } else if (download) {
        handlerFn.do($(toDownload).call($(callSdk).await()).return());
      } else if (responseStyle === 'data') {
        handlerFn.do($(callSdk).await().return());
      } else {
        handlerFn.do($.const().object('data').assign($(callSdk).await()), $('data').return());
      }

      const symbol = plugin.symbol(
        applyNaming(operation.id, { casing: 'camelCase', name: naming }),
      );
      const statement = $.const(symbol).export().assign(builder.attr('handler').call(handlerFn));
      const docs = [operation.summary, operation.description].filter(Boolean);
      if (operation.deprecated) docs.push('@deprecated');
      if (docs.length) {
        statement.doc(docs.join('\n\n').replaceAll('*/', '*\\/').split('\n'));
      }
      plugin.node(statement);

      // Query keys can end up in the HTML of the page, so keep cookies out of
      // them. Files don't work as keys either, and streams and downloads can't be cached.
      if (!query || stream || (isRead && (cookies || download || upload))) return;
      const addHelper = isRead ? addQueryOptions : addMutation;
      addHelper(plugin, {
        inputRequired: input.required,
        inputType: fields.length ? inputType(plugin, operation, input) : undefined,
        operation,
        serverFn: symbol,
        upload,
      });
    },
    { order: 'declarations' },
  );
};
