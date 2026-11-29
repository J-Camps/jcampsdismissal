// Client-side Web Push helpers: register the service worker, ask permission,
// subscribe, and report the subscription to Convex bound to a staffId.
//
// All functions are safe to call in a browser that doesn't support push
// (older iOS Safari in a tab, etc.) — they return a typed status instead of
// throwing so the UI can show the right hint.

// The VAPID PUBLIC key is not a secret — it is sent to every browser that
// subscribes — so it is safe to commit as a fallback. This makes push work
// without depending on a build-time env var (the private key stays in Convex).
// Env var still wins if set, so the key can be rotated without a code change.
const VAPID_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
  "BGyT71Qx7DzMO8BSD1KgNOfErQ_iSP3n5hnA3dTSUCMtSrzQg8KPKENhIuCITejOXY503eqasA4axXl8pg7ZdmA";

export type PushSupport =
  | "ok"            // service worker + Push API available
  | "unsupported"   // no service worker / PushManager (e.g. iOS Safari tab)
  | "no-vapid";     // public VAPID key not configured

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return "unsupported";
  }
  if (!VAPID_PUBLIC_KEY) return "no-vapid";
  return "ok";
}

/** True when running as an installed PWA (standalone display mode). */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    // iOS Safari legacy flag
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

async function getRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing) return existing;
  return navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

export type SubscribeResult =
  | { status: "ok"; endpoint: string; p256dh: string; auth: string }
  | { status: "denied" }
  | { status: "unsupported" }
  | { status: "error"; message: string };

/**
 * Prompt for permission (if needed) and create a push subscription.
 * Must be called from a user gesture (a button click) — required on iOS and
 * recommended everywhere.
 */
// Reject instead of hanging forever if a browser promise never settles
// (seen on some iOS/Android builds for serviceWorker.ready / pushManager.subscribe).
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms),
    ),
  ]);
}

export async function subscribeToPush(): Promise<SubscribeResult> {
  if (pushSupport() !== "ok") return { status: "unsupported" };
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return { status: "denied" };

    const reg = await getRegistration();
    await withTimeout(navigator.serviceWorker.ready, 15000, "Service worker activation");

    const existing = await reg.pushManager.getSubscription();
    const sub =
      existing ??
      (await withTimeout(
        reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
        }),
        20000,
        "Push subscribe",
      ));

    const json = sub.toJSON();
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (!sub.endpoint || !p256dh || !auth) {
      return { status: "error", message: "Incomplete subscription from browser" };
    }
    return { status: "ok", endpoint: sub.endpoint, p256dh, auth };
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : String(err) };
  }
}

/** Remove the local subscription; returns its endpoint so the server row can be deleted. */
export async function unsubscribeFromPush(): Promise<string | null> {
  if (pushSupport() !== "ok") return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return null;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  return endpoint;
}
