import BrowserProof from "@/app/lib/browserProof";
/* app/auth/layout.tsx – allow-list enforcement for selected auth pages */
import localFont from "next/font/local";
import { cookies } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import "../globals.css";

export const dynamic = "force-dynamic";

const cairo = localFont({
  src: [
    {
      path: "../../public/Companygw/fonts/Cairo-Regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../public/Companygw/fonts/Cairo-SemiBold.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../../public/Companygw/fonts/Cairo-Bold.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  display: "swap",
});

type Props = { children: ReactNode };

export default async function AuthLayout({ children }: Props): Promise<React.JSX.Element> {
  const preferredLocale = (await cookies()).get("NEXT_LOCALE")?.value.toLowerCase().split("-")[0];
  const locale = preferredLocale === "en" ? "en" : "ar";
  setRequestLocale(locale);
  const { authenticatorRecovery, companySignIn } = await getMessages();

  // Comma-separated list of allowed URLs/paths (absolute enforces origin; relative resolved against current origin)
  const allowedRaw =
    process.env.NEXT_PUBLIC_ALLOWED_URLS ??
    process.env.NEXT_PUBLIC_ALLOWED_URL ??
    "";

  return (
    <html className={`h-full ${cairo.className}`} lang="ar" dir="rtl">
      <body className="h-full flex flex-row">
        <BrowserProof />
        <NextIntlClientProvider locale={locale} messages={{ authenticatorRecovery, companySignIn }}>
          {children}
        </NextIntlClientProvider>

        {/* Enforce only on allow-listed pages; ignore query/hash/trailing slashes */}
        <script
          // If you later add CSP script nonces, you can set nonce here.
          dangerouslySetInnerHTML={{
            __html: `
(function () {
  var raw = ${JSON.stringify(allowedRaw)};
  if (!raw) return;

  function norm(p) { return p.replace(/\\/+$/, "") || "/"; }

  // Build entries from env; support absolute URLs or relative paths; support "/*" wildcard suffix
  var items = raw.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
  if (!items.length) return;

  var entries = items.map(function (item) {
    var url = new URL(item, window.location.origin);
    var wildcard = url.pathname.endsWith("/*");
    var path = wildcard ? url.pathname.slice(0, -2) : url.pathname; // remove "/*"
    return { origin: url.origin, path: norm(path), href: url.href, wildcard: wildcard };
  });

  var currentPath = norm(window.location.pathname);

  // Only enforce on paths present in the allow-list (exact match or wildcard prefix)
  var matches = entries.filter(function (e) {
    return e.wildcard ? currentPath.startsWith(e.path) : currentPath === e.path;
  });

  if (!matches.length) return;                 // Not one of the enforced pages → do nothing
  if (matches.some(function (e) { return window.location.origin === e.origin; })) return; // Correct origin present → OK

  var match = matches[0];

  // Wrong origin on an enforced page → block
  document.documentElement.innerHTML =
    '<style>body{font-family:sans-serif;text-align:center;padding:4rem}</style>' +
    '<h1>موقع مزيّف</h1>' +
    '<p>الرابط الصحيح هو <b>' + match.href + '</b></p>';
})();
            `,
          }}
        />
      </body>
    </html>
  );
}
