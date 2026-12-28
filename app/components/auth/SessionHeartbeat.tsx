"use client";

import { appPath } from "@/app/utils/appPath";
import { useEffect } from "react";

const HEARTBEAT_INTERVAL_MS = 30_000;
const LOGIN_URL = appPath("/auth/login");

type HeartbeatResponse = {
  status?: number;
};

function redirectToLogin(): void {
  window.location.replace(LOGIN_URL);
}

export default function SessionHeartbeat() {
  useEffect(() => {
    let stopped = false;
    let lastInput = Date.now();
    let lastSent = 0;
    const events = ["pointerdown", "keydown", "scroll", "touchstart", "input"];
    const onInput = (event: Event) => {
      if (event.isTrusted) lastInput = Date.now();
    };
    events.forEach(name => window.addEventListener(name, onInput, true));

    const sendHeartbeat = async () => {
      if (document.hidden || lastInput <= lastSent) return;
      const activity = lastInput;
      try {
        const response = await fetch(appPath("/api/auth/session/heartbeat"), {
          method: "POST",
          credentials: "include",
          cache: "no-store",
        });

        if (response.ok) lastSent = activity;
        let data: HeartbeatResponse | null = null;
        try {
          data = (await response.json()) as HeartbeatResponse;
        } catch {
          data = null;
        }

        if (!stopped && [response.status, data?.status].some((status) => status === 401 || status === 403)) {
          redirectToLogin();
        }
      } catch {
        // Network hiccups should not force logout. The backend idle timeout is authoritative.
      }
    };

    // Refresh the session as soon as the authenticated shell mounts. Waiting
    // here can let the first protected page requests race the idle timeout.
    const schedule = () => {
      if (stopped || document.hidden || lastInput <= lastSent) return;
      // Re-read HttpOnly cookies on the server after any other tab rotates them.
      if (navigator.locks) void navigator.locks.request("company-heartbeat", () => stopped ? undefined : sendHeartbeat());
      else void sendHeartbeat();
    };
    schedule();
    const interval = window.setInterval(schedule, HEARTBEAT_INTERVAL_MS);

    return () => {
      events.forEach(name => window.removeEventListener(name, onInput, true));
      stopped = true;
      window.clearInterval(interval);
    };
  }, []);

  return null;
}
