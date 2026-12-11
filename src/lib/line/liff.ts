const LIFF_ID = /^\d{5,20}-[A-Za-z0-9_-]{4,64}$/;

export function isLiffId(value: string | null | undefined): value is string {
  return Boolean(value && LIFF_ID.test(value));
}

// รับเฉพาะปลายทางภายในเว็บ เพื่อไม่ให้ LIFF link กลายเป็น open redirect
export function safeLiffDestination(value: string | null | undefined, fallback = "/shop") {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u0020\u007f]/.test(value)) {
    return fallback;
  }
  try {
    const base = "https://vela.invalid";
    const url = new URL(value, base);
    const path = `${url.pathname}${url.search}${url.hash}`;
    return url.origin === base && !url.pathname.startsWith("/liff") ? path : fallback;
  } catch {
    return fallback;
  }
}

export function buildLiffUrl(liffId: string, destination = "/shop") {
  if (!isLiffId(liffId)) throw new Error("Invalid LIFF ID");
  return `https://liff.line.me/${liffId}${safeLiffDestination(destination)}`;
}

const LIFF_CALLBACK_PARAMS = ["code", "state", "liffClientId", "liffRedirectUri"] as const;

function liffReturnUrl(value: string | null, origin: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.origin !== origin || url.username || url.password) return null;
    return url.pathname === "/liff" || url.pathname.startsWith("/liff/") ? url : null;
  } catch {
    return null;
  }
}

// LINE may send its web login callback to the registered site root. The SDK
// consumes the code on the LIFF page using the original redirect URI.
export function liffCallbackUrl(request: URL) {
  if (request.pathname !== "/" || !LIFF_CALLBACK_PARAMS.every((key) => request.searchParams.get(key))) return null;
  const target = liffReturnUrl(request.searchParams.get("liffRedirectUri"), request.origin);
  if (!target) return null;
  target.hash = "";
  for (const key of LIFF_CALLBACK_PARAMS) {
    target.searchParams.set(key, request.searchParams.get(key)!);
  }
  return target;
}

export function liffDestinationAfterInit(current: URL, fallback = "/shop") {
  const returnUrl = liffReturnUrl(current.searchParams.get("liffRedirectUri"), current.origin);
  const url = returnUrl ?? current;
  const path = url.pathname.startsWith("/liff/") ? url.pathname.slice("/liff".length) : fallback;
  const state = url.searchParams.get("liff.state");
  const selection = new URL(path, current.origin);
  const normalizedState = state && (state.startsWith("/") ? state : `/${state}`);
  const destination = normalizedState ? new URL(safeLiffDestination(normalizedState, path), current.origin) : selection;
  if (!normalizedState) {
    for (const [key, value] of url.searchParams) destination.searchParams.set(key, value);
  }
  for (const key of Array.from(destination.searchParams.keys())) {
    if (/^liff[.A-Z]/.test(key) || ["code", "state", "access_token", "id_token", "client_id"].includes(key)) {
      destination.searchParams.delete(key);
    }
  }
  return safeLiffDestination(`${destination.pathname}${destination.search}`, fallback);
}
