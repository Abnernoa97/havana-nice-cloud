/** Shared shape for existing private session and Google setup responses. */
export interface AuthStatus {
  configured: boolean;
  authenticated: boolean;
}

export interface GoogleStatus {
  configured: boolean;
}
