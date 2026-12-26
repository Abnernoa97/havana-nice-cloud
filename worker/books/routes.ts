import { handleBookRequest } from '../book-api';
import type { Env } from '../contracts/env';
import { googleStore } from '../storage/lookup';

export async function handleBooks(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region books-http
    if (url.pathname === '/api/books') {
      return handleBookRequest(request, googleStore(env));
    }

// endregion books-http
    return null;
}

