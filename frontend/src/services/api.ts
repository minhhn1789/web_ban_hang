export type RegistrationInput = {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
};

export type ApiError = {
  code: string;
  message: string;
  fields?: Record<string, string>;
};

export class RequestError extends Error {
  constructor(public readonly status: number, public readonly apiError: ApiError) {
    super(apiError.message);
  }
}

async function readJson(response: Response) {
  const body: unknown = await response.json();
  if (response.ok) return body;
  const parsed = body as { error?: ApiError };
  throw new RequestError(response.status, parsed.error ?? {
    code: "REQUEST_FAILED",
    message: "Không thể gửi yêu cầu. Vui lòng thử lại.",
  });
}

export async function registerCustomer(input: RegistrationInput) {
  const csrfResponse = await fetch("/api/v1/auth/me", { credentials: "same-origin", cache: "no-store" });
  const csrfBody = await readJson(csrfResponse) as { data: { csrfToken: string } };
  const response = await fetch("/api/v1/auth/register", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfBody.data.csrfToken },
    body: JSON.stringify(input),
  });
  return readJson(response) as Promise<{ success: true; data: { id: number; fullName: string; email: string } }>;
}
