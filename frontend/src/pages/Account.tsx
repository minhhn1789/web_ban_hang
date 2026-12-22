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

  const inputClass = "mt-2 min-h-12 w-full rounded-xl border border-[#d8ddd8] bg-[#fffdfa] px-4 py-3 text-sm outline-none transition focus:border-[#344b3c] focus:ring-2 focus:ring-[#344b3c]/15";
  const roleLabel = auth?.user?.role === "ADMIN" ? "Quản trị viên" : "Khách hàng";

  return (
    <main className="min-h-svh bg-[#faf7f0] text-[#302b26]">
      <div className="mx-auto max-w-7xl px-5 pb-16 pt-7 sm:pt-10">
        <a className="text-sm text-[#59675e] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8b5e5b]" href="/">← Nhà Hoa</a>
        <section className="botanical-hero relative mt-5 overflow-hidden rounded-[2rem] px-6 py-10 sm:px-10 sm:py-14" aria-labelledby="account-title">
          <div className="relative z-10 max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-[.22em] text-[#8b5e5b]">Góc nhỏ của bạn</p>
            <h1 id="account-title" className="art-title my-3 text-5xl leading-tight text-[#344b3c] sm:text-6xl">Hồ sơ của tôi</h1>
            <p className="max-w-lg text-sm leading-6 text-[#514c45] sm:text-base">Thông tin được lưu để lần đặt hoa sau nhẹ nhàng hơn. Bạn luôn có thể cập nhật số điện thoại và địa chỉ mặc định tại đây.</p>
            {auth?.user?.role === "CUSTOMER" && <a className="mt-6 inline-flex min-h-11 items-center rounded-full border border-[#344b3c]/25 bg-white/75 px-5 text-sm font-medium text-[#344b3c] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b5e5b]" href="/account/orders">Xem lịch sử mua hàng <span aria-hidden="true" className="ml-2">↗</span></a>}
          </div>
        </section>
        {loading && <p role="status" className="mx-auto mt-6 max-w-5xl text-sm text-[#59675e]">Đang tải hồ sơ…</p>}
        {!loading && auth?.user && !profile && (
          <section className="mx-auto mt-6 max-w-5xl rounded-3xl border border-[#e8e1d7] bg-white p-6 sm:p-9">
            {message && <p role="alert" className="mb-5 text-sm text-[#a25360]">{message}</p>}
            <button type="button" onClick={() => void load()} className="min-h-11 rounded-full bg-[#344b3c] px-5 text-sm font-medium text-white hover:bg-[#253d31] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b5e5b]">Thử tải lại</button>
          </section>
        )}
        {!loading && !auth?.user && (
          <section className="mx-auto mt-6 max-w-5xl rounded-3xl border border-[#e8e1d7] bg-white p-6 sm:p-9">
            {passwordMessage ? <p role="status" className="mb-5 text-sm text-[#31764e]">{passwordMessage}</p> : <p className="mb-5 text-sm">Vui lòng đăng nhập để xem và cập nhật hồ sơ.</p>}
            <a className="inline-flex min-h-11 items-center rounded-full bg-[#344b3c] px-5 text-sm font-medium text-white" href={`/login?next=${encodeURIComponent("/account")}`}>Đăng nhập</a>
          </section>
        )}
        {profile && (
          <div className="mx-auto mt-6 grid max-w-5xl gap-5 lg:grid-cols-[1.15fr_.85fr]">
          <form onSubmit={save} noValidate className="rounded-3xl border border-[#e8e1d7] bg-white p-5 shadow-[0_18px_50px_rgba(48,43,38,.045)] sm:p-8">
            <div className="mb-6 border-b border-[#eee9e1] pb-5"><p className="text-xs uppercase tracking-[.18em] text-[#8b5e5b]">Thông tin cá nhân</p><h2 className="section-title mt-2 text-3xl">Để mỗi lần đặt hoa thêm thuận tiện</h2></div>
            <div className="grid gap-5 sm:grid-cols-2">
            <label className="block text-sm font-medium" htmlFor="fullName">Họ và tên
              <input id="fullName" name="fullName" autoComplete="name" required minLength={2} maxLength={100}
                value={values.fullName} aria-invalid={Boolean(errors.fullName)} aria-describedby={errors.fullName ? "fullName-error" : undefined}
                onChange={event => setValues(current => ({ ...current, fullName: event.target.value }))} className={inputClass} />
              {fieldError("fullName")}
            </label>
            <label className="block text-sm font-medium" htmlFor="email">Email
              <input id="email" name="email" type="email" value={profile.email} readOnly aria-readonly="true"
                className={`${inputClass} cursor-not-allowed bg-[#f5f2ec] text-[#69766d]`} />
              <span className="mt-2 block text-xs font-normal text-[#69766f]">Email không thể thay đổi.</span>
            </label>
            <label className="block text-sm font-medium" htmlFor="role">Vai trò
              <input id="role" name="role" value={roleLabel} readOnly aria-readonly="true" className={`${inputClass} cursor-not-allowed bg-[#f5f2ec] text-[#69766d]`} />
              <span className="mt-2 block text-xs font-normal text-[#69766f]">Vai trò tài khoản được hệ thống quản lý.</span>
            </label>
            <label className="block text-sm font-medium" htmlFor="phone">Số điện thoại
              <input id="phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" required pattern="0[0-9]{9}" maxLength={10}
                value={values.phone} aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? "phone-error" : undefined}
                onChange={event => setValues(current => ({ ...current, phone: event.target.value }))} className={inputClass} />
              {fieldError("phone")}
            </label>
            </div>
            <fieldset className="mt-6 space-y-5 rounded-2xl border border-[#e8e1d7] bg-[#fcfaf6] p-4 sm:p-5">
              <legend className="px-2 text-sm font-semibold text-[#344b3c]">Địa chỉ mặc định</legend>
              <label className="block text-sm font-medium" htmlFor="defaultAddress">Địa chỉ chi tiết
                <textarea id="defaultAddress" name="defaultAddress" autoComplete="street-address" minLength={5} maxLength={255} rows={3}
                  value={values.defaultAddress} aria-invalid={Boolean(errors.defaultAddress)} aria-describedby={errors.defaultAddress ? "defaultAddress-error" : undefined}
                  onChange={event => setValues(current => ({ ...current, defaultAddress: event.target.value }))} className={inputClass} />
                {fieldError("defaultAddress")}
              </label>
              <label className="block text-sm font-medium" htmlFor="defaultZoneId">Vùng giao
                <select id="defaultZoneId" name="defaultZoneId" value={values.defaultZoneId}
                  aria-invalid={Boolean(errors.defaultZoneId)} aria-describedby={errors.defaultZoneId ? "defaultZoneId-error" : undefined}
                  onChange={event => setValues(current => ({ ...current, defaultZoneId: event.target.value }))} className={inputClass}>
                  <option value="">Chọn vùng giao</option>
                  {zones.map(zone => <option key={zone.id} value={zone.id}>{zone.code}</option>)}
                </select>
                {fieldError("defaultZoneId")}
              </label>
              {(values.defaultAddress || values.defaultZoneId) && <button type="button" className="min-h-10 text-left text-sm text-[#8b5e5b] underline underline-offset-4" onClick={() => setValues(current => ({ ...current, defaultAddress: "", defaultZoneId: "" }))}>Xóa địa chỉ mặc định</button>}
            </fieldset>
            {message && <p role={Object.keys(errors).length ? "alert" : "status"} className={`mt-5 text-sm ${Object.keys(errors).length ? "text-[#a25360]" : "text-[#31764e]"}`}>{message}</p>}
            {errors.request && <p role="alert" className="mt-3 text-sm text-[#a25360]">{errors.request}</p>}
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="submit" disabled={submitting} className="min-h-12 rounded-full bg-[#344b3c] px-6 font-medium text-white transition hover:bg-[#253d31] disabled:cursor-wait disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b5e5b]">
                {submitting ? "Đang lưu…" : "Lưu hồ sơ"}
              </button>
              <button type="button" disabled={submitting} onClick={() => void logout()} className="min-h-12 rounded-full border border-[#344b3c]/25 px-5 text-sm font-medium text-[#344b3c] disabled:opacity-60">Đăng xuất</button>
            </div>
          </form>
          <form onSubmit={changePassword} noValidate className="h-fit rounded-3xl border border-[#e8e1d7] bg-white p-5 shadow-[0_18px_50px_rgba(48,43,38,.045)] sm:p-8">
            <p className="text-xs uppercase tracking-[.18em] text-[#8b5e5b]">Bảo mật</p><h2 className="section-title mt-2 text-3xl">Đổi mật khẩu</h2>
            <p className="mb-6 mt-2 text-sm leading-6 text-[#69766f]">Hãy chọn mật khẩu mới để bảo vệ tài khoản của bạn.</p>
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
            <button type="submit" disabled={submitting} className="mt-6 min-h-12 rounded-full bg-[#344b3c] px-6 font-medium text-white disabled:opacity-60">{submitting ? "Đang đổi…" : "Đổi mật khẩu"}</button>
          </form>
          </div>
        )}
        {message && !profile && auth?.user && errors.request && <p role="alert" className="mt-4 text-sm text-[#a25360]">{errors.request}</p>}
      </div>
    </main>
  );
}
