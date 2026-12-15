import { z } from "zod";

export const registrationBody = z.strictObject({
  fullName: z.string({ error: "Vui lòng nhập họ và tên." }).trim()
    .min(2, "Họ và tên phải có ít nhất 2 ký tự.")
    .max(100, "Họ và tên không được quá 100 ký tự."),
  email: z.string({ error: "Vui lòng nhập email." }).trim()
    .email("Email không hợp lệ.")
    .max(254, "Email không được quá 254 ký tự."),
  password: z.string({ error: "Vui lòng nhập mật khẩu." })
    .min(10, "Mật khẩu phải có ít nhất 10 ký tự."),
  confirmPassword: z.string({ error: "Vui lòng xác nhận mật khẩu." }),
});

export const publicUser = z.strictObject({
  id: z.number().int().positive(),
  fullName: z.string(),
  email: z.email(),
  role: z.enum(["CUSTOMER", "ADMIN"]),
});

export const loginBody = z.strictObject({
  email: z.string({ error: "Vui lòng nhập email." }).trim().email("Email không hợp lệ.").max(254, "Email không được quá 254 ký tự."),
  password: z.string({ error: "Vui lòng nhập mật khẩu." }).min(1, "Vui lòng nhập mật khẩu."),
});

export const changePasswordBody = z.strictObject({
  currentPassword: z.string({ error: "Vui lòng nhập mật khẩu hiện tại." }).min(1, "Vui lòng nhập mật khẩu hiện tại."),
  newPassword: z.string({ error: "Vui lòng nhập mật khẩu mới." }).min(10, "Mật khẩu mới phải có ít nhất 10 ký tự."),
  confirmPassword: z.string({ error: "Vui lòng xác nhận mật khẩu mới." }),
});

export const loginSuccess = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({ user: publicUser, csrfToken: z.string() }),
});

export const logoutSuccess = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({ loggedOut: z.literal(true) }),
});

export const registerSuccess = z.strictObject({
  success: z.literal(true),
  data: publicUser.omit({ role: true }),
});

export const meSuccess = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({ user: publicUser.nullable(), csrfToken: z.string() }),
});

export const profileData = z.strictObject({
  id: z.number().int().positive(),
  fullName: z.string(),
  email: z.email(),
  phone: z.string().regex(/^0\d{9}$/).nullable(),
  defaultAddress: z.string().nullable(),
  defaultZoneId: z.number().int().positive().nullable(),
});

export const profileSuccess = z.strictObject({ success: z.literal(true), data: profileData });

export const profilePatchBody = z.strictObject({
  fullName: z.string({ error: "Vui lòng nhập họ và tên." }).trim()
    .min(2, "Họ và tên phải có ít nhất 2 ký tự.").max(100, "Họ và tên không được quá 100 ký tự.").optional(),
  phone: z.string({ error: "Vui lòng nhập số điện thoại." })
    .regex(/^0\d{9}$/, "Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.").optional(),
  defaultAddress: z.string().trim().min(5, "Địa chỉ phải có ít nhất 5 ký tự.")
    .max(255, "Địa chỉ không được quá 255 ký tự.").nullable().optional(),
  defaultZoneId: z.number().int().positive("Vui lòng chọn vùng giao hợp lệ cho địa chỉ.").nullable().optional(),
});

export const apiError = z.strictObject({
  success: z.literal(false),
  error: z.strictObject({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
  }),
});

export function validationFields(error: z.ZodError, input: unknown) {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    if (issue.code === "unrecognized_keys") {
      for (const key of issue.keys) {
        fields[key] = key === "role" ? "Không được phép tự gán quyền tài khoản." : "Trường không hợp lệ.";
      }
      continue;
    }
    const key = issue.path.join(".") || "request";
    fields[key] ??= issue.message;
  }
  if (input && typeof input === "object") {
    const values = input as Record<string, unknown>;
    if ("role" in values && !fields.role) {
      fields.role = "Không được phép tự gán quyền tài khoản.";
    }
    if (typeof values.password === "string"
      && typeof values.confirmPassword === "string"
      && values.password !== values.confirmPassword) {
      fields.confirmPassword ??= "Mật khẩu xác nhận không khớp.";
    }
  }
  return fields;
}
