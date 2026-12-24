import type { CreateClientConfig } from './client/client.gen';

export const createClientConfig: CreateClientConfig = (config) => ({
  ...config,
  headers: { Authorization: `Bearer ${process.env.API_TOKEN ?? 'demo-secret'}` },
});
