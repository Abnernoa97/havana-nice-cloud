import type { FormEvent } from 'react';

interface PrivateAccessGateProps {
  state: 'loading' | 'not-configured' | 'login';
  password: string;
  loginError: string;
  onPasswordChange: (value: string) => void;
  onLogin: (event: FormEvent<HTMLFormElement>) => void | Promise<void>;
}

/** Auth-gate presentation only. App still owns authentication, cookies,
 * recovery, login request and all account/offline state transitions.
 */
export default function PrivateAccessGate({
  state, password, loginError, onPasswordChange, onLogin,
}: PrivateAccessGateProps) {
  return (
    <main className="gate">
      <small>HAVANA NICE</small>
      <h1>CLOUD</h1>
      {state === 'loading' ? (
        <p>Cargando nube privada…</p>
      ) : state === 'not-configured' ? (
        <p>El acceso privado todavía no está configurado.</p>
      ) : (
        <>
          <p>Acceso privado al almacenamiento.</p>
          <form onSubmit={onLogin}>
            <label htmlFor="access-password">CONTRASEÑA</label>
            <input
              id="access-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
              required
            />
            {loginError && <div className="loginError">{loginError}</div>}
            <button type="submit">ENTRAR</button>
          </form>
        </>
      )}
    </main>
  );
}
