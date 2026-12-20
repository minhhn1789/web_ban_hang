import { useEffect, useState, type FormEvent } from "react";
import { changeCustomerPassword, getAuthState, getCustomerProfile, logoutCustomer, RequestError, updateCustomerProfile, type AuthState, type CustomerProfile } from "../services/api";
import { getShippingZones, type ShippingZone } from "../services/shipping-zones";

type Values = { fullName: string; phone: string; defaultAddress: string; defaultZoneId: string };

function valuesFrom(profile: CustomerProfile): Values {
  return {
    fullName: profile.fullName,
    phone: profile.phone ?? "",
    defaultAddress: profile.defaultAddress ?? "",
    defaultZoneId: profile.defaultZoneId?.toString() ?? "",
  };
}

export function Account() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [zones, setZones] = useState<ShippingZone[]>([]);
  const [values, setValues] = useState<Values>({ fullName: "", phone: "", defaultAddress: "", defaultZoneId: "" });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [passwordValues, setPasswordValues] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordMessageIsError, setPasswordMessageIsError] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});

  async function load() {
    setLoading(true);
    setMessage("");
    try {
      const state = await getAuthState();
      setAuth(state);
      if (!state.user) return;
      if (state.user.role !== "CUSTOMER") {
        setMessage("Trang này dành cho khách hàng.");
        return;
      }
      const [current, availableZones] = await Promise.all([getCustomerProfile(), getShippingZones(AbortSignal.timeout(5000))]);
      setProfile(current);
      setValues(valuesFrom(current));
      setZones(availableZones);
    } catch (cause) {
      setMessage(cause instanceof RequestError ? cause.message : "Không thể tải hồ sơ. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auth) return;
    setSubmitting(true);
    setMessage("");
    setErrors({});
    try {
      const updated = await updateCustomerProfile({
        fullName: values.fullName,
        phone: values.phone,
        defaultAddress: values.defaultAddress.trim() ? values.defaultAddress : null,
        defaultZoneId: values.defaultAddress.trim() && values.defaultZoneId ? Number(values.defaultZoneId) : null,
      }, auth.csrfToken);
      setProfile(updated);
      setValues(valuesFrom(updated));
      setMessage("Hồ sơ đã được lưu.");
    } catch (cause) {
      if (cause instanceof RequestError) {
        setMessage(cause.message);
        setErrors(cause.apiError.fields ?? {});
      } else setMessage("Không thể lưu hồ sơ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  async function logout() {
    if (!auth) return;
    setSubmitting(true);
    setMessage("");
    try {
      await logoutCustomer(auth.csrfToken);
      setAuth({ ...auth, user: null });
      setProfile(null);
    } catch (cause) {
      setMessage(cause instanceof RequestError ? cause.message : "Không thể đăng xuất. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auth) return;
    setSubmitting(true);
    setPasswordMessage("");
    setPasswordMessageIsError(false);
    setPasswordErrors({});
    try {
      await changeCustomerPassword(passwordValues, auth.csrfToken);
      setPasswordValues({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setPasswordMessage("Đổi mật khẩu thành công. Vui lòng đăng nhập lại.");
      setAuth({ ...auth, user: null });
      setProfile(null);
    } catch (cause) {
      setPasswordMessageIsError(true);
      if (cause instanceof RequestError) {
        setPasswordMessage(cause.message);
        setPasswordErrors(cause.apiError.fields ?? {});
      } else setPasswordMessage("Không thể đổi mật khẩu. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  function fieldError(field: string) {
    return errors[field] ? <p id={`${field}-error`} className="mt-2 text-sm text-[#a25360]">{errors[field]}</p> : null;
  }

  const inputClass = "w-full rounded-xl border border-[#d8ddd8] bg-[#fffdfa] px-4 py-3 outline-none focus:border-[#253d31] focus:ring-2 focus:ring-[#253d31]/15";

  return (
    <main className="min-h-svh bg-[#f8f5ef] px-5 py-10 text-[#253d31] sm:grid sm:place-items-center">
      <section className="mx-auto w-full max-w-2xl rounded-3xl bg-white p-6 shadow-sm sm:p-10">
        <a className="text-sm text-[#55665d] underline-offset-4 hover:underline" href="/">← Nhà Hoa</a>
        <p className="mt-8 text-xs uppercase tracking-[.22em] text-[#a25360]">Tài khoản khách hàng</p>
        <h1 className="my-4 text-4xl">Hồ sơ của tôi</h1>
        {auth?.user?.role === "CUSTOMER" && <a className="mb-6 inline-block rounded-xl border border-[#d8ddd8] px-4 py-3 text-sm font-medium underline" href="/account/orders">Xem lịch sử mua hàng</a>}
        {loading && <p role="status" className="text-sm text-[#55665d]">Đang tải hồ sơ…</p>}
        {!loading && auth?.user && !profile && (
          <div>
            {message && <p role="alert" className="mb-5 text-sm text-[#a25360]">{message}</p>}
            <button type="button" onClick={() => void load()} className="rounded-xl bg-[#253d31] px-5 py-3 text-sm font-medium text-white">Thử tải lại</button>
          </div>
        )}
        {!loading && !auth?.user && (
          <div>
            {passwordMessage ? <p role="status" className="mb-5 text-sm text-[#31764e]">{passwordMessage}</p> : <p className="mb-5 text-sm">Vui lòng đăng nhập để xem và cập nhật hồ sơ.</p>}
            <a className="rounded-xl bg-[#253d31] px-5 py-3 text-sm font-medium text-white" href={`/login?next=${encodeURIComponent("/account")}`}>Đăng nhập</a>
          </div>
        )}
        {profile && (
          <>
          <form onSubmit={save} noValidate className="space-y-5">
            <div>
              <label className="mb-2 block text-sm font-medium" htmlFor="fullName">Họ và tên</label>
              <input id="fullName" name="fullName" autoComplete="name" required minLength={2} maxLength={100}
                value={values.fullName} aria-invalid={Boolean(errors.fullName)} aria-describedby={errors.fullName ? "fullName-error" : undefined}
                onChange={event => setValues(current => ({ ...current, fullName: event.target.value }))} className={inputClass} />
              {fieldError("fullName")}
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium" htmlFor="email">Email</label>
              <input id="email" name="email" type="email" value={profile.email} readOnly aria-readonly="true"
                className={`${inputClass} cursor-not-allowed bg-[#f3f1ec] text-[#66736b]`} />
              <p className="mt-2 text-xs text-[#66736b]">Email không thể thay đổi.</p>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium" htmlFor="phone">Số điện thoại</label>
              <input id="phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" required pattern="0[0-9]{9}" maxLength={10}
                value={values.phone} aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? "phone-error" : undefined}
                onChange={event => setValues(current => ({ ...current, phone: event.target.value }))} className={inputClass} />
              {fieldError("phone")}
            </div>
            <fieldset className="space-y-5 rounded-2xl border border-[#e5e5df] p-4 sm:p-5">
              <legend className="px-2 text-sm font-semibold">Địa chỉ mặc định</legend>
              <div>
                <label className="mb-2 block text-sm font-medium" htmlFor="defaultAddress">Địa chỉ chi tiết</label>
                <textarea id="defaultAddress" name="defaultAddress" autoComplete="street-address" minLength={5} maxLength={255} rows={3}
                  value={values.defaultAddress} aria-invalid={Boolean(errors.defaultAddress)} aria-describedby={errors.defaultAddress ? "defaultAddress-error" : undefined}
                  onChange={event => setValues(current => ({ ...current, defaultAddress: event.target.value }))} className={inputClass} />
                {fieldError("defaultAddress")}
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium" htmlFor="defaultZoneId">Vùng giao</label>
                <select id="defaultZoneId" name="defaultZoneId" value={values.defaultZoneId}
                  aria-invalid={Boolean(errors.defaultZoneId)} aria-describedby={errors.defaultZoneId ? "defaultZoneId-error" : undefined}
                  onChange={event => setValues(current => ({ ...current, defaultZoneId: event.target.value }))} className={inputClass}>
                  <option value="">Chọn vùng giao</option>
                  {zones.map(zone => <option key={zone.id} value={zone.id}>{zone.code}</option>)}
                </select>
                {fieldError("defaultZoneId")}
              </div>
              {(values.defaultAddress || values.defaultZoneId) && <button type="button" className="text-sm underline" onClick={() => setValues(current => ({ ...current, defaultAddress: "", defaultZoneId: "" }))}>Xóa địa chỉ mặc định</button>}
            </fieldset>
            {message && <p role={Object.keys(errors).length ? "alert" : "status"} className={`text-sm ${Object.keys(errors).length ? "text-[#a25360]" : "text-[#31764e]"}`}>{message}</p>}
            {errors.request && <p role="alert" className="text-sm text-[#a25360]">{errors.request}</p>}
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={submitting} className="rounded-xl bg-[#253d31] px-5 py-3 font-medium text-white transition hover:bg-[#334d3f] disabled:cursor-wait disabled:opacity-60">
                {submitting ? "Đang lưu…" : "Lưu hồ sơ"}
              </button>
              <button type="button" disabled={submitting} onClick={() => void logout()} className="rounded-xl border border-[#d8ddd8] px-5 py-3 text-sm font-medium disabled:opacity-60">Đăng xuất</button>
            </div>
          </form>
          <form onSubmit={changePassword} noValidate className="mt-10 space-y-5 border-t border-[#e5e5df] pt-8">
            <h2 className="text-2xl">Đổi mật khẩu</h2>
            {([ ["currentPassword", "Mật khẩu hiện tại"], ["newPassword", "Mật khẩu mới"], ["confirmPassword", "Xác nhận mật khẩu mới"] ] as const).map(([name, label]) => (
              <div key={name}>
                <label className="mb-2 block text-sm font-medium" htmlFor={name}>{label}</label>
                <input id={name} name={name} type="password" autoComplete={name === "currentPassword" ? "current-password" : "new-password"}
                  required minLength={name === "currentPassword" ? 1 : 10} value={passwordValues[name]}
                  aria-invalid={Boolean(passwordErrors[name])} aria-describedby={passwordErrors[name] ? `${name}-error` : undefined}
                  onChange={event => setPasswordValues(current => ({ ...current, [name]: event.target.value }))} className={inputClass} />
                {passwordErrors[name] && <p id={`${name}-error`} className="mt-2 text-sm text-[#a25360]">{passwordErrors[name]}</p>}
              </div>
            ))}
            {passwordMessage && <p role={passwordMessageIsError ? "alert" : "status"} className={`text-sm ${passwordMessageIsError ? "text-[#a25360]" : "text-[#31764e]"}`}>{passwordMessage}</p>}
            <button type="submit" disabled={submitting} className="rounded-xl bg-[#253d31] px-5 py-3 font-medium text-white disabled:opacity-60">{submitting ? "Đang đổi…" : "Đổi mật khẩu"}</button>
          </form>
          </>
        )}
        {message && !profile && auth?.user && errors.request && <p role="alert" className="mt-4 text-sm text-[#a25360]">{errors.request}</p>}
      </section>
    </main>
  );
}
