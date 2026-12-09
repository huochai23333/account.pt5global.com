// 与 PT5 Auth 的 auth.email 配置配套发布。
export const emailCodeLength = Number(
  process.env.NEXT_PUBLIC_EMAIL_CODE_LENGTH ?? 6,
);
export const emailCodeResendSeconds = Number(
  process.env.NEXT_PUBLIC_EMAIL_CODE_RESEND_SECONDS ?? 60,
);
