import type { Env } from '../contracts/env';

export function googleStore(env: Env) {
  return env.GOOGLE_ACCOUNTS.getByName('primary');
}

