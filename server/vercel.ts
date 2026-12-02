import {
  createApiApp,
  resolveTrustProxy,
  type CreateApiAppOptions,
} from './app.ts';

export interface CreateVercelAppOptions extends CreateApiAppOptions {
  env?: Record<string, string | undefined>;
}

export function createVercelApp(options?: CreateVercelAppOptions) {
  const { env = process.env, trustProxy, ...apiOptions } = options ?? {};

  return createApiApp({
    ...apiOptions,
    trustProxy: resolveTrustProxy(trustProxy, env),
  });
}

const app = createVercelApp();

export default app;
