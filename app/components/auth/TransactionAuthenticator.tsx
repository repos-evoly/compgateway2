"use client";

import { useEffect, useRef } from "react";
import { useLocale } from "next-intl";
import { useTransactionPrompt } from "@/app/lib/transaction";
import { appPath } from "@/app/utils/appPath";

async function send<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(appPath("/api/transaction-authorizations/" + path), {
    method: "POST", credentials: "include", cache: "no-store",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error("Verification unavailable");
  return response.json();
}

export default function TransactionAuthenticator() {
  const ar = useLocale() === "ar";
  const p = useTransactionPrompt(ar, send);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (p.visible) dialog?.showModal();
    return () => dialog?.close();
  }, [p.visible]);
  return (
    <dialog ref={ref} aria-labelledby="transaction-title" dir={ar ? "rtl" : "ltr"}
      onCancel={event => { event.preventDefault(); p.cancel(); }}
      className="m-auto w-[92%] max-w-md rounded-2xl bg-white p-6 text-gray-900 shadow-xl backdrop:bg-black/50">
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); void p.submit(); }}>
        <h2 id="transaction-title" className="text-xl font-semibold">{p.title}</h2>
        <dl className="space-y-2 rounded-lg bg-gray-50 p-4">
          {p.lines.map(([label, value]) => (
            <div className="flex justify-between gap-3" key={label}>
              <dt>{label}</dt><dd dir="ltr" className="break-all font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        {p.ready && <label className="block text-sm">{p.label}
          <input dir="ltr" autoComplete="one-time-code" inputMode="numeric" maxLength={6}
            className="mt-2 w-full rounded-lg border p-3 text-center text-xl tracking-[0.4em]"
            disabled={p.busy} value={p.code} onChange={event => p.change(event.target.value)} />
        </label>}
        {p.message && <p role="status" className="text-sm text-red-700">{p.message}</p>}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={p.cancel} className="rounded-lg border px-4 py-2">{p.dismiss}</button>
          {p.ready && <button type="submit" disabled={p.busy || p.code.length !== 6}
            className="rounded-lg bg-green-700 px-4 py-2 font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-60">{p.confirm}</button>}
        </div>
      </form>
    </dialog>
  );
}
