const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

/** Browser uses same-origin /api (Next rewrite → backend). SSR uses absolute API URL. */
function apiBase(): string {
  if (typeof window !== "undefined") return "";
  return API_URL.replace(/\/$/, "");
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("sd_token");
}

export function setToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem("sd_token", token);
  else localStorage.removeItem("sd_token");
}

export class ApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function api<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const url = `${apiBase()}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      `Cannot reach API (${url}). Start the backend (port 4000) and restart the frontend so the /api rewrite is loaded.`
    );
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      (typeof data.error === "string" && data.error) ||
      data.detail ||
      `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }
  return data as T;
}

export { API_URL };
