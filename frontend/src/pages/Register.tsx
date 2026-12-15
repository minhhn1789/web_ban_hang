import { useState, type FormEvent } from "react";
import { RequestError, registerCustomer, type RegistrationInput } from "../services/api";

type Fields = keyof RegistrationInput;
const labels: Record<Fields, string> = {
  fullName: "Họ và tên",
  email: "Email",
  password: "Mật khẩu",
  confirmPassword: "Xác nhận mật khẩu",
};

function loginDestination() {
  const requested = new URLSearchParams(window.location.search).get("next");
  const nextUrl = requested?.startsWith("/") && !requested.startsWith("//") && !requested.includes("\\")
    ? new URL(requested, window.location.origin)
    : undefined;
  const next = nextUrl?.origin === window.location.origin ? requested : undefined;
  const params = new URLSearchParams();
  if (next) params.set("next", next);
  const query = params.toString();
  return query ? `/login?${query}` : "/login";
}

export function Register() {
  const [values, setValues] = useState<RegistrationInput>({
    fullName: "", email: "", password: "", confirmPassword: "",
  });
  const [errors, setErrors] = useState<Partial<Record<Fields, string>>>({});
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setNotice("");
    setSubmitting(true);
    try {
      await registerCustomer(values);
      const destination = new URL(loginDestination(), window.location.origin);
      destination.searchParams.set("registered", "1");
      window.location.assign(`${destination.pathname}${destination.search}${destination.hash}`);
    } catch (error) {
      if (error instanceof RequestError && error.apiError.fields) {
        const fieldErrors = error.apiError.fields as Partial<Record<Fields, string>>;
        setErrors(fieldErrors);
        const knownFields = new Set(Object.keys(labels));
        setNotice(Object.keys(fieldErrors).some((field) => !knownFields.has(field)) ? error.message : "");
      } else {
        setNotice(error instanceof Error ? error.message : "Không thể gửi yêu cầu. Vui lòng thử lại.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  function change(field: Fields, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  return (
    <main className="min-h-svh bg-[#f8f5ef] px-5 py-10 text-[#253d31] sm:grid sm:place-items-center">
      <section className="mx-auto w-full max-w-xl rounded-3xl bg-white p-6 shadow-sm sm:p-10">
        <a className="text-sm text-[#55665d] underline-offset-4 hover:underline" href="/">← Nhà Hoa</a>
        <p className="mt-8 text-xs uppercase tracking-[.22em] text-[#a25360]">Tài khoản khách hàng</p>
        <h1 className="my-3 text-4xl">Tạo tài khoản</h1>
        <p className="mb-8 text-sm text-[#55665d]">Đăng ký để lưu lịch sử mua hoa của bạn.</p>
        <form onSubmit={submit} noValidate className="space-y-5">
          {(Object.keys(labels) as Fields[]).map((field) => {
            const isPassword = field === "password" || field === "confirmPassword";
            return (
              <div key={field}>
                <label className="mb-2 block text-sm font-medium" htmlFor={field}>{labels[field]}</label>
                <input
                  id={field}
                  name={field}
                  type={isPassword ? "password" : field === "email" ? "email" : "text"}
                  autoComplete={{ fullName: "name", email: "email", password: "new-password", confirmPassword: "new-password" }[field]}
                  value={values[field]}
                  onChange={(event) => change(field, event.target.value)}
                  aria-invalid={Boolean(errors[field])}
                  aria-describedby={errors[field] ? `${field}-error` : undefined}
                  className="w-full rounded-xl border border-[#d8ddd8] bg-[#fffdfa] px-4 py-3 outline-none transition focus:border-[#253d31] focus:ring-2 focus:ring-[#253d31]/15 aria-invalid:border-[#a25360]"
                />
                {errors[field] && <p id={`${field}-error`} className="mt-2 text-sm text-[#a25360]">{errors[field]}</p>}
              </div>
            );
          })}
          {notice && <p role="alert" className="text-sm text-[#a25360]">{notice}</p>}
          <button type="submit" disabled={submitting} className="w-full rounded-xl bg-[#253d31] px-5 py-3 font-medium text-white transition hover:bg-[#334d3f] disabled:cursor-wait disabled:opacity-60">
            {submitting ? "Đang tạo tài khoản…" : "Đăng ký"}
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-[#55665d]">Đã có tài khoản? <a className="font-medium text-[#253d31] underline" href={loginDestination()}>Đăng nhập</a></p>
      </section>
    </main>
  );
}
