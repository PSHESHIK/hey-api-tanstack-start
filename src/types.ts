import type { DefinePlugin, IR, Plugin } from '@hey-api/openapi-ts';

import type { TanStackStartImports } from './imports.js';

export type Framework = 'react' | 'solid';

export interface MiddlewareImport {
  /** Module to import from, written exactly as it should appear in the generated file. */
  from: string;
  name: string;
}

interface Options {
  /**
   * Choose which operations get a server function. Return `false` to leave one out.
   *
   * Every server function is a public endpoint of your app, so leave out
   * anything the browser should not be able to call.
   *
   * @default () => true
   */
  filter: (operation: IR.OperationObject) => boolean;
  /**
   * Which TanStack Start package to import `createServerFn` from.
   *
   * @default 'react'
   */
  framework: Framework;
  /**
   * Middleware attached to every generated server function, in order.
   *
   * @default []
   */
  middleware: ReadonlyArray<MiddlewareImport>;
  /**
   * Name of each server function. `{{name}}` is the operation ID.
   *
   * @default '{{name}}Fn'
   */
  naming: string | ((operationId: string) => string);
  /**
   * Also generate TanStack Query helpers that call the server functions:
   * `listPetsOptions()` for reads and `createPetMutation()` for writes.
   *
   * @default false
   */
  query: boolean;
  /**
   * Turns on TanStack Start's type-level check that inputs and outputs can be
   * serialized. It rejects `unknown`, which most real specs produce somewhere,
   * even though anything that came from JSON can be serialized.
   *
   * @default false
   */
  strict: boolean;
}

interface PluginName {
  name: 'tanstack-start';
}

export type UserConfig = PluginName &
  Plugin.Hooks &
  Plugin.UserExports &
  Partial<Options>;

export type Config = PluginName & Plugin.Hooks & Plugin.Exports & Options;

export type TanStackStartPlugin = DefinePlugin<UserConfig, Config, never, TanStackStartImports>;

export type PluginInstance = Parameters<TanStackStartPlugin['Handler']>[0]['plugin'];
