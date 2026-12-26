import type { LoginState } from '../contracts/records';
import { LOGIN_LIMIT, LOGIN_BLOCK_MS } from './session';
import { StorageOwner } from '../storage/owner';

export class LoginStore extends StorageOwner {
// region login
  async canAttemptLogin(key: string): Promise<number> {
    const state = await this.ctx.storage.get<LoginState>(`login:${key}`);

    if (!state || state.blockedUntil <= Date.now()) {
      return 0;
    }

    return state.blockedUntil - Date.now();
  }

  async recordLoginFailure(key: string): Promise<void> {
    const storageKey = `login:${key}`;
    const previous = await this.ctx.storage.get<LoginState>(storageKey);
    const failures = (previous?.blockedUntil && previous.blockedUntil > Date.now())
      ? previous.failures
      : (previous?.failures ?? 0) + 1;

    await this.ctx.storage.put<LoginState>(storageKey, {
      failures,
      blockedUntil: failures >= LOGIN_LIMIT ? Date.now() + LOGIN_BLOCK_MS : 0,
    });
  }

  async clearLoginFailures(key: string): Promise<void> {
    await this.ctx.storage.delete(`login:${key}`);
  }// endregion login
}
