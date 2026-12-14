// // /app/helpers/authentication/authHandler.ts

// import Cookies from "js-cookie";
// import { parseJwt } from "../tokenHandler"; // Adjust path if needed
// import { getUserById } from "@/app/helpers/authentication/getUserById"; // Adjust path if needed

// type SimpleRouter = {
//   push: (url: string) => void;
// };

// type OnCompanyNotApproved = (status: string, msg: string) => void;


// export type LoginFormValues = {
//   login: string;
//   password: string;
// };

// export type ForgotPasswordValues = {
//   email: string;
// };

// export type ResetPasswordValues = {
//   passwordToken: string;
//   password: string;
//   confirmPassword: string;
// };

// export type ResetPasswordHandlerOptions = {
//   onSuccess?: () => void;
//   onError?: (msg: string) => void;
// };

// type LoginHandlerOptions = {
//   router: SimpleRouter;
//   onTwoFactorRequired?: () => void;
//   onError?: (msg: string) => void;
//   onCompanyNotApproved?: (status: string, msg: string) => void;
// };
// export async function loginHandler(
//   values: LoginFormValues,
//   { router, onTwoFactorRequired, onError, onCompanyNotApproved }: LoginHandlerOptions
// ) {
//   try {
//     const response = await fetch(`${process.env.NEXT_PUBLIC_AUTH_API}/login`, {
//       method: "POST",
//       headers: { "Content-Type": "application/json" },
//       body: JSON.stringify(values),
//     });

//     if (!response.ok) {
//       throw new Error("فشل تسجيل الدخول. يرجى التحقق من بيانات الاعتماد الخاصة بك.");
//     }

//     const data = await response.json();

//     // Save login in local storage so the verification form can retrieve it
//     localStorage.setItem("auth_login", values.login);

//     // 1) 2FA checks
//     if (data.requiresTwoFactorEnable) {
//       // If user must enable 2FA, redirect to /auth/qr
//       router.push("/auth/qr");
//       return;
//     } else if (data.requiresTwoFactor) {
//       // If user must do 2FA, invoke callback or handle it
//       if (onTwoFactorRequired) {
//         onTwoFactorRequired();
//       }
//       return;
//     }

//     // 2) If tokens exist => call helper function
//     if (data.accessToken && data.refreshToken && data.kycToken) {
//       await loginRoutingHandler(
//         data.accessToken,
//         data.refreshToken,
//         data.kycToken,
//         router,
//         onCompanyNotApproved
//       );
//     } else {
//       // Missing tokens => error
//       throw new Error("استجابة غير متوقعة من الخادم. يرجى المحاولة مرة أخرى.");
//     }
//   } catch (err: unknown) {
//     if (err instanceof Error) {
//       if (onError) {
//         onError(err.message);
//       }
//     } else {
//       if (onError) {
//         onError("حدث خطأ غير متوقع");
//       }
//     }
//   }
// }

// type ForgotPasswordHandlerOptions = {
//   onSuccess?: (login: string) => void;
//   onError?: (msg: string) => void;
// };

// /**
//  * Sends a forgot-password request to /forgot-password
//  */
// export async function forgotPasswordHandler(
//   values: ForgotPasswordValues,
//   { onSuccess, onError }: ForgotPasswordHandlerOptions
// ) {
//   try {
//     const response = await fetch(
//       `${process.env.NEXT_PUBLIC_AUTH_API}/customer-forgot-password`,
//       {
//         method: "POST",
//         headers: { "Content-Type": "application/json" },
//         body: JSON.stringify(values),
//       }
//     );

//     if (!response.ok) {
//       throw new Error("فشل إرسال طلب إعادة تعيين كلمة المرور.");
//     }

//     alert("تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.");

//     if (onSuccess) {
//       onSuccess(values.email);
//     }
//   } catch (err: unknown) {
//     if (err instanceof Error) {
//       if (onError) {
//         onError(err.message);
//       } else {
//         alert(err.message);
//       }
//     } else {
//       if (onError) {
//         onError("حدث خطأ غير متوقع.");
//       } else {
//         alert("حدث خطأ غير متوقع.");
//       }
//     }
//   }
// }

// /**
//  * Resets the user's password by calling /reset-password
//  */
// export async function resetPasswordHandler(
//   values: ResetPasswordValues,
//   { onSuccess, onError }: ResetPasswordHandlerOptions
// ) {
//   try {
//     const payload = {
//       passwordToken: values.passwordToken,
//       password: values.password,
//       confirmPassword: values.confirmPassword,
//     };

//     const response = await fetch(
//       `${process.env.NEXT_PUBLIC_AUTH_API}/reset-password`,
//       {
//         method: "POST",
//         headers: { "Content-Type": "application/json" },
//         body: JSON.stringify(payload),
//       }
//     );

//     if (!response.ok) {
//       throw new Error("فشل إعادة تعيين كلمة المرور.");
//     }

//     alert("تم تغيير كلمة المرور بنجاح.");

//     if (onSuccess) {
//       onSuccess();
//     }
//   } catch (err: unknown) {
//     if (err instanceof Error) {
//       if (onError) {
//         onError(err.message);
//       } else {
//         alert(err.message);
//       }
//     } else {
//       if (onError) {
//         onError("حدث خطأ غير متوقع.");
//       } else {
//         alert("حدث خطأ غير متوقع.");
//       }
//     }
//   }
// }





// export async function loginRoutingHandler(
//   accessToken: string,
//   refreshToken: string,
//   kycToken: string,
//   router: SimpleRouter,
//   onCompanyNotApproved?: OnCompanyNotApproved
// ): Promise<void> {
  
//   // Store tokens in Cookies
//   // Cookies.set("accessToken", accessToken, {
//   //   expires: 7,
//   //   secure: true,
//   //   httpOnly: false,
//   //   path: "/Companygw"
//   // });
//   // Cookies.set("refreshToken", refreshToken, {
//   //   expires: 7,
//   //   secure: true,
//   //   httpOnly: false,
//   //   path: "/Companygw"
//   // });
//   // Cookies.set("kycToken", kycToken, {
//   //   expires: 7,
//   //   secure: true,
//   //   httpOnly: false,
//   //   path: "/Companygw"
//   // });


//   console.log("handler before parsing token ");
//   // Parse the token to get user ID
//   const parsed = parseJwt(accessToken);
//   if (!parsed || !parsed.nameid) {
//     throw new Error("Failed to parse user ID from the access token.");
//   }

//   console.log("token after parsing in the login hbandler ", parsed);

//   const userId = parseInt(parsed.nameid, 10);


//   // Fetch user data (role, companyStatus, etc.)
//   const userData = await getUserById(userId);
//   console.log("User data fetched:", userData);

//   // If userData.accounts, store them
//   if (userData.accounts) {
//     Cookies.set("statementAccounts", JSON.stringify(userData.accounts), {
//       expires: 7,
//       secure: true,
//       httpOnly: false,
//       path: "/Companygw"
//     });
//   }

//   Cookies.set("isCompanyAdmin", JSON.stringify(userData.isCompanyAdmin), {
//     expires: 7,
//     secure: true,
//     httpOnly: false,
//     path: "/Companygw"
//   });

//   // Store other user data in cookies
//   Cookies.set("companyCode", JSON.stringify(userData.companyCode), {
//     expires: 7,
//     secure: true,
//     httpOnly: false,
//     path: "/Companygw"
//   });
//   Cookies.set("permissions", JSON.stringify(userData.permissions), {
//     expires: 7,
//     secure: true,
//     httpOnly: false,
//     path: "/Companygw"
//   });
//   Cookies.set("servicePackageId", JSON.stringify(userData.servicePackageId), {
//     expires: 7,
//     secure: true,
//     httpOnly: false,
//     path: "/Companygw"
//   });

//   Cookies.set("enabledTransactionCategories", JSON.stringify(userData.enabledTransactionCategories), {
//     expires: 7,
//     secure: true,
//     httpOnly: false,
//     path: "/Companygw"
//   });
  
  

//   // Route based on companyStatus
//   if (
//     userData.companyStatus === "approved" &&
//     (userData.isCompanyAdmin || userData.isActive)
//   ) {
//     const localeCookie = Cookies.get("NEXT_LOCALE");
//     const locale =
//       (localeCookie?.split("-")[0]?.toLowerCase() === "en" ? "en" : "ar");
//     router.push(`/${locale}/dashboard`);
//   }
  
//   /* NEW branch – non-admin & inactive */
//   else if (!userData.isCompanyAdmin && !userData.isActive) {
//     if (onCompanyNotApproved) {
//       onCompanyNotApproved(
//         "inactiveUser",                 // any tag you like
//         "حساب المستخدم غير نشط"         // message: user is not active
//       );
//     }
//   }
  
//   /* Existing branches stay the same */
//   else if (
//     userData.companyStatus === "missingInformation" &&
//     userData.isCompanyAdmin
//   ) {
//     const encodedMsg = encodeURIComponent(userData.companyStatusMessage || "");
//     router.push(`/auth/register/${userData.companyCode}?msg=${encodedMsg}`);
//   } else if (
//     userData.companyStatus === "missingsDocuments" &&
//     userData.isCompanyAdmin
//   ) {
//     const encodedMsg = encodeURIComponent(userData.companyStatusMessage || "");
//     router.push(
//       `/auth/register/uploadDocuments/${userData.companyCode}?msg=${encodedMsg}`
//     );
//   } else {
//     console.log("company status not approved", userData);
//     if (onCompanyNotApproved) {
//       onCompanyNotApproved(
//         userData.companyStatus!,
//         userData.companyStatusMessage || "حالة الشركة غير مقبولة"
//       );
//     }
//   }
  
// }


/* ──────────────────────────────────────────────────────────────────────────────
   /app/helpers/authentication/authHandler.ts
   - Client-only helpers that call SAME-ORIGIN Next.js API routes
   - Avoids CSP issues (connect-src 'self')
   - Uses HttpOnly cookies set by server for tokens
────────────────────────────────────────────────────────────────────────────── */

import { appPath } from "@/app/utils/appPath";
import Cookies from "js-cookie";
import { companyAccessTarget, type CompanyAccessDecision, type CompanyAccessNotice } from "./companyAccess";

type SimpleRouter = { push: (url: string) => void };
type OnCompanyNotApproved = (status: CompanyAccessNotice, msg?: string) => void;

export type LoginFormValues = { login: string; password: string };




type LoginHandlerOptions = {
  router: SimpleRouter;
  onTwoFactorRequired?: (recoveryAttempt?: string) => void;
  onError?: (msg: string) => void;
  onCompanyNotApproved: OnCompanyNotApproved;
};

type LoginUpstream = {
  success?: boolean;
  status?: number;
  code?: string;
  message?: string;
  messageEn?: string;
  messageAr?: string;
  details?: { message?: string | null; debugClientIp?: unknown } | null;
  debugClientIp?: unknown;
  setupToken?: string;
  recoveryAttempt?: string;
  requiresTwoFactorEnable?: boolean;
  requiresTwoFactor?: boolean;
  companyAccess?: CompanyAccessDecision;
};

export function getPreferredAuthMessage(data: LoginUpstream, fallback: string): string {
  const locale =
    typeof window !== "undefined"
      ? Cookies.get("NEXT_LOCALE")?.split("-")[0]?.toLowerCase()
      : undefined;

  const localizedMessage =
    locale === "en" ? data.messageEn?.trim() : data.messageAr?.trim();
  const detailMessage = data.details?.message?.trim();

  return (
    localizedMessage ||
    detailMessage ||
    data.message?.trim() ||
    fallback
  );
}

function logAuthIpDebug(data: LoginUpstream): void {
  if (process.env.NEXT_PUBLIC_AUTH_IP_DEBUG !== "true") return;

  const debugClientIp = data.debugClientIp ?? data.details?.debugClientIp;
  if (debugClientIp) {
    console.log("[AUTH IP DEBUG]", debugClientIp);
  }
}

export async function loginHandler(
  values: LoginFormValues,
  { router, onTwoFactorRequired, onError, onCompanyNotApproved }: LoginHandlerOptions
): Promise<void> {
  try {
    const response = await fetch(appPath(`/api/auth/login`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
      credentials: "include", // ensure cookies from API response are stored
    });

    const data: LoginUpstream = await response.json().catch(() => ({}));
    logAuthIpDebug(data);

    if (!response.ok || data.success === false) {
      throw new Error(getPreferredAuthMessage(data, "فشل تسجيل الدخول. يرجى المحاولة مجددًا."));
    }

    // Save login so verification form can reuse it (if needed)
    localStorage.setItem("auth_login", values.login);

    // 1) 2FA flows
    if (data.requiresTwoFactorEnable) {
      if (typeof data.setupToken !== "string") throw new Error("Sign in again to begin authenticator setup.");
      sessionStorage.setItem("auth_setup_token", data.setupToken);
      router.push("/auth/qr");
      return;
    }
    if (data.requiresTwoFactor) {
      if (onTwoFactorRequired) {
        onTwoFactorRequired(data.recoveryAttempt);
      }
      return;
    }

    localStorage.removeItem("auth_login");
    loginRoutingHandler(router, data.companyAccess, onCompanyNotApproved);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "حدث خطأ غير متوقع";
    if (onError) {
      onError(msg);
    }
  }
}

/* ──────────────────────────────────────────────────────────────────────────────
   Login routing helper
   - Uses data fetched server-side via /Companygw/api/users/me
   - Keeps your existing cookies you set for UI logic (non-sensitive)
────────────────────────────────────────────────────────────────────────────── */

export function loginRoutingHandler(
  router: SimpleRouter,
  access: CompanyAccessDecision | undefined,
  onCompanyNotApproved: OnCompanyNotApproved
): boolean {
  const locale = Cookies.get("NEXT_LOCALE")?.split("-")[0]?.toLowerCase() === "en" ? "en" : "ar";
  const target = companyAccessTarget(access ?? { status: "companyUnavailable" }, locale);
  if ("notice" in target) {
    onCompanyNotApproved(target.notice, access?.message?.trim() || undefined);
    return false;
  }

  const profile = access?.profile;
  if (profile) {
    Cookies.set("statementAccounts", JSON.stringify(profile.accounts));
    Cookies.set("isCompanyAdmin", JSON.stringify(profile.isCompanyAdmin));
    Cookies.set("companyCode", JSON.stringify(access?.companyCode ?? ""));
    Cookies.set("permissions", JSON.stringify(profile.permissions));
    Cookies.set("servicePackageId", JSON.stringify(profile.servicePackageId));
    Cookies.set("enabledTransactionCategories", JSON.stringify(profile.enabledTransactionCategories));
  }
  router.push(target.path);
  return true;
}
