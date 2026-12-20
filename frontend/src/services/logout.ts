import type { AuthState } from "./api";
import { logoutCustomer, RequestError } from "./api";
import { clearBuyNowIntent } from "./buy-now";

export async function logoutAndClearAuth(
  auth: AuthState | null,
  setAuth: (state: AuthState | null) => void,
  onError: (message: string) => void,
  fallbackMessage: string,
) {
  if (!auth) return;
  try {
    await logoutCustomer(auth.csrfToken);
    clearBuyNowIntent();
    setAuth({ ...auth, user: null });
  } catch (cause) {
    onError(cause instanceof RequestError ? cause.message : fallbackMessage);
  }
}
