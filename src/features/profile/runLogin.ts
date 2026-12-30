import type { Dispatch, SetStateAction } from 'react';
import type { AuthStatus } from '../../services/auth-types';

export interface LoginContext {
  setLoginError: Dispatch<SetStateAction<string>>;
  setPassword: Dispatch<SetStateAction<string>>;
  setAuth: Dispatch<SetStateAction<AuthStatus | null>>;
  loadPrivateData: () => Promise<unknown>;
  saveNativeCredential?: (token:string)=>Promise<void>;
}

/** The original private password login, preserving cookie, error messages,
 * optional Android trusted-device bridge and the verified catalog read.
 */
export async function runLogin(password: string, {
  setLoginError, setPassword, setAuth, loadPrivateData, saveNativeCredential,
}: LoginContext): Promise<void> {
    setLoginError('');

    const response = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password }),
    });

    const data = await response.json().catch(() => ({})) as {
      error?: string;
      deviceToken?: string;
    };

    if (!response.ok) {
      setLoginError(
        data.error === 'too_many_attempts'
          ? 'Demasiados intentos. Intenta de nuevo en unos minutos.'
          : 'Contraseña incorrecta.',
      );
      return;
    }

    if (window.HavanaNativeUploads?.isAvailable?.() && data.deviceToken) {
      try {
        if(window.HavanaNativeUploads?.supportsNativeDeviceCredential?.()===true)
          await saveNativeCredential?.(data.deviceToken);
        else window.localStorage.setItem('hn_trusted_device_token', data.deviceToken);
      } catch {
        // La sesión normal sigue funcionando aunque el almacenamiento local falle.
      }
    }

    setPassword('');
    setAuth({ configured: true, authenticated: true });
    await loadPrivateData();
}
