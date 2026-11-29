"use client";

import { useEffect, useState } from "react";
import { useMutation, useAction } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Bell, BellOff, BellRing } from "lucide-react";
import {
  pushSupport,
  isStandalone,
  subscribeToPush,
  unsubscribeFromPush,
} from "@/app/lib/push";

type State = "loading" | "unsupported" | "install-first" | "off" | "on" | "working";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Floating opt-in control for staff push notifications. Fixed to the bottom
 * corner so it never disturbs the existing layout. Entirely opt-in: it only
 * creates a subscription when the staff member taps it.
 */
export default function NotificationButton({ staffId }: { staffId: Id<"staff"> }) {
  const [state, setState] = useState<State>("loading");
  const [msg, setMsg] = useState<string | null>(null);
  const subscribe = useMutation(api.push.subscribe);
  const unsubscribe = useMutation(api.push.unsubscribe);
  const sendTest = useAction(api.push.sendTest);

  // Determine initial state once on mount.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const support = pushSupport();
      if (support !== "ok") {
        // iOS Safari in a tab can't do push until installed to Home Screen.
        const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
        if (!cancelled) setState(ios && !isStandalone() ? "install-first" : "unsupported");
        return;
      }
      try {
        const reg = await navigator.serviceWorker.getRegistration("/");
        const existing = await reg?.pushManager.getSubscription();
        if (!cancelled) {
          setState(existing && Notification.permission === "granted" ? "on" : "off");
        }
      } catch {
        if (!cancelled) setState("off");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const enable = async () => {
    setState("working");
    setMsg(null);
    try {
      const res = await subscribeToPush();
      if (res.status === "ok") {
        try {
          await subscribe({
            staffId,
            endpoint: res.endpoint,
            p256dh: res.p256dh,
            auth: res.auth,
            userAgent: navigator.userAgent,
          });
        } catch (e) {
          setState("off");
          setMsg("Saved on device but the server rejected it: " + errText(e));
          return;
        }
        setState("on");
        setMsg("Alerts enabled on this device");
      } else if (res.status === "denied") {
        setState("off");
        setMsg("Notifications are blocked. Enable them in your browser settings.");
      } else if (res.status === "unsupported") {
        setState("unsupported");
      } else {
        setState("off");
        setMsg("Couldn't enable alerts: " + res.message);
      }
    } catch (e) {
      // Last-resort guard so the button never gets stuck on "Working…".
      setState("off");
      setMsg("Couldn't enable alerts: " + errText(e));
    }
  };

  const test = async () => {
    setMsg("Sending test…");
    try {
      const res = await sendTest({ staffId });
      setMsg(
        res.ok
          ? "Test sent — check your notifications"
          : res.reason === "disabled"
            ? "Notifications are turned off on the server right now"
            : "Couldn't send a test (no active subscription)",
      );
    } catch {
      setMsg("Couldn't send a test");
    }
  };

  const disable = async () => {
    setState("working");
    setMsg(null);
    try {
      const endpoint = await unsubscribeFromPush();
      if (endpoint) await unsubscribe({ endpoint });
    } finally {
      setState("off");
      setMsg("Alerts turned off on this device");
    }
  };

  if (state === "loading" || state === "unsupported") return null;

  const base =
    "fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full shadow-lg px-4 py-2.5 text-sm font-semibold transition-colors";
  // Inline pill for the on-state row (no fixed positioning — the wrapper handles it).
  const pill =
    "flex items-center gap-2 rounded-full shadow-lg px-4 py-2.5 text-sm font-semibold bg-white text-slate-700 border border-slate-200 transition-colors";

  if (state === "install-first") {
    return (
      <div className="fixed bottom-4 right-4 z-50 max-w-[16rem] rounded-2xl bg-white shadow-lg border border-slate-200 px-4 py-3 text-xs text-slate-600">
        <div className="flex items-center gap-2 font-semibold text-slate-800 mb-1">
          <Bell size={14} /> Enable alerts
        </div>
        Add this app to your Home Screen (Share → Add to Home Screen), then open it
        from there to turn on notifications.
      </div>
    );
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2">
      {msg && (
        <div className="max-w-[16rem] rounded-xl bg-white shadow-md border border-slate-200 px-3 py-2 text-xs text-slate-600">
          {msg}
        </div>
      )}
      {state === "on" ? (
        <div className="flex items-center gap-2">
          <button
            onClick={test}
            className={pill}
            title="Send a test notification to this device"
          >
            Send test
          </button>
          <button
            onClick={disable}
            className={pill}
            title="Alerts on — tap to turn off on this device"
          >
            <BellRing size={16} style={{ color: "#023B64" }} /> Alerts on
          </button>
        </div>
      ) : (
        <button
          onClick={enable}
          disabled={state === "working"}
          className={`${base} text-white disabled:opacity-60`}
          style={{ backgroundColor: "#023B64" }}
        >
          {state === "working" ? <BellOff size={16} /> : <Bell size={16} />}
          {state === "working" ? "Working…" : "Enable alerts"}
        </button>
      )}
    </div>
  );
}
