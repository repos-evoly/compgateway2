"use client";
import { useEffect, useRef, useState } from "react";

type Summary = {
  fromAccount: string; toAccount?: string; toInstitutionName?: string;
  amount: number | string; currency: string; count?: number; salaryMonth?: string;
  fee?: number; commissionOnRecipient?: boolean;
};
type Challenge = { id: string; expiresAt: string; summary: Summary; simulated?: boolean };
type Reply = { grant?: string; error?: "locked" | "invalid" | "expired" };
type Send = <T>(path: string, body: unknown) => Promise<T>;
type Prompt = { operation: string; transactionId: number; selection?: object };
type Job = Prompt & { resolve: (value: string) => void; reject: (reason: Error) => void };
let open: ((job: Job) => void) | undefined;
export function authorize(prompt: Prompt) {
  return new Promise<string>((resolve, reject) => {
    if (!open) return reject(new Error("Transaction verification unavailable"));
    open({ ...prompt, resolve, reject });
  });
}

export function useTransactionPrompt(ar: boolean, send: Send, demo = false) {
  const [job, setJob] = useState<Job>();
  const current = useRef<Job | undefined>(undefined);
  const [challenge, setChallenge] = useState<Challenge>();
  const [code, setCode] = useState("");
  const [error, setError] = useState<"invalid" | "locked" | "expired" | "failed">();
  const [busy, setBusy] = useState(false);
  const verifying = useRef(false);
  const cancelled = ar ? "تم إلغاء التأكيد" : "Confirmation cancelled";

  useEffect(() => {
    open = (next) => {
      if (current.current) return next.reject(new Error(cancelled));
      current.current = next;
      setJob(next);
      setCode("");
      setChallenge(undefined);
      setError(undefined);
      setBusy(false);
      verifying.current = false;
      void send<Challenge>(next.operation, { transactionId: next.transactionId, ...next.selection })
        .then(result => {
          if (current.current !== next) return;
          if (demo && result.simulated === true) {
            current.current = undefined;
            setJob(undefined);
            next.resolve("");
            return;
          }
          if (!result.id || !result.summary || !Number.isFinite(Date.parse(result.expiresAt))) throw new Error();
          setChallenge(result);
        }).catch(() => { if (current.current === next) setError("failed"); });
    };
    return () => {
      open = undefined;
      current.current?.reject(new Error(cancelled));
      current.current = undefined;
    };
  }, [cancelled, send, demo]);

  useEffect(() => {
    if (!challenge) return;
    const timer = setTimeout(() => setError("expired"), Math.max(0, Date.parse(challenge.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [challenge]);

  function close(grant?: string) {
    if (!job || current.current !== job) return;
    current.current = undefined;
    setCode("");
    setJob(undefined);
    setChallenge(undefined);
    if (grant) job.resolve(grant);
    else job.reject(new Error(cancelled));
  }

  const blocked = !!error && error !== "invalid";
  async function submit() {
    if (!job || !challenge || current.current !== job || verifying.current || blocked || code.length !== 6) return;
    verifying.current = true;
    setBusy(true);
    setCode("");
    try {
      const result = await send<Reply>("verify", { id: challenge.id, code });
      if (current.current !== job) return;
      if (result.grant && /^[A-F0-9]{64}$/.test(result.grant)) close(result.grant);
      else setError(result.error ?? "failed");
    } catch {
      if (current.current === job) setError("failed");
    } finally {
      if (current.current === job) { verifying.current = false; setBusy(false); }
    }
  }

  const labels: Record<string, string> = {
    internal: ar ? "تحويل داخلي" : "Internal transfer", onepay: "OnePay", lypay: "LYPay",
    salary: ar ? "صرف المرتبات" : "Salary payment", repost: ar ? "إعادة صرف المرتبات" : "Salary retry",
  };
  const messages = ar ? {
    failed: "تعذر التحقق من العملية. أغلق النافذة وراجع البيانات قبل المحاولة مجددًا.",
    invalid: "الرمز غير صحيح أو سبق استخدامه. أدخل الرمز التالي.",
    locked: "تم تجاوز عدد المحاولات. حاول بعد 15 دقيقة.",
    expired: "انتهت مهلة التأكيد. أعد فتح العملية.",
  } : {
    failed: "Verification unavailable. Close and review the transaction before trying again.",
    invalid: "Invalid or previously used code. Enter the next code.",
    locked: "Too many attempts. Try again in 15 minutes.",
    expired: "Confirmation expired. Reopen the transaction.",
  };
  const s = challenge?.summary;
  const lines = s ? [
    [ar ? "من" : "From", s.fromAccount],
    [ar ? "إلى" : "To", s.toAccount],
    [ar ? "المصرف" : "Bank", s.toInstitutionName],
    [ar ? "شهر المرتب" : "Salary month", s.salaryMonth],
    [ar ? "الموظفون" : "Employees", s.count?.toString()],
    [ar ? "المبلغ" : "Amount", s.amount + " " + s.currency],
    [s.commissionOnRecipient ? (ar ? "عمولة المستلم" : "Recipient fee") : (ar ? "العمولة" : "Fee"),
      s.fee == null ? undefined : s.fee + " " + s.currency],
  ].filter((row): row is string[] => !!row[1]) : [];
  return {
    visible: !!job, title: job ? labels[job.operation] + " #" + job.transactionId : "",
    lines, code, busy, submit, cancel: () => close(), ready: !!challenge && !blocked,
    change: (value: string) => setCode(value.replace(/[^0-9]/g, "").slice(0, 6)),
    message: error ? messages[error] : !s ? (ar ? "جارٍ التحميل…" : "Loading…") : "",
    label: ar ? "رمز جديد من Google Authenticator (6 أرقام)" : "Fresh 6-digit Google Authenticator code",
    confirm: ar ? "تأكيد التنفيذ" : "Confirm payment", dismiss: ar ? "إغلاق" : "Close",
  };
}

export async function transactionFetch(operation: string, transactionId: number, selection: object,
  url: string, init: RequestInit) {
  const grant = await authorize({ operation, transactionId, selection });
  const headers = new Headers(init.headers);
  headers.set("X-Transaction-Authorization", grant);
  return fetch(url, { ...init, headers });
}
