// API client: bearer auth, friendly error messages (never raw backend errors).
import { storage } from "@/src/utils/storage";
import { uploadForm, LocalFile } from "@/src/utils/upload";

export const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL as string;
export const API = `${BACKEND_URL}/api`;
export const TOKEN_KEY = "auth_token";

let memToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAuthToken(t: string | null) {
  memToken = t;
}
export function getAuthToken() {
  return memToken;
}
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}
export async function loadStoredToken() {
  memToken = await storage.secureGet<string | null>(TOKEN_KEY, null);
  return memToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function friendly(detail: unknown, status: number): string {
  if (typeof detail === "string" && detail.length < 200) return detail;
  if (Array.isArray(detail)) return "Please check the details you entered.";
  if (status >= 500) return "Something went wrong on our side. Please try again.";
  return "Request failed. Please try again.";
}

async function handle<T>(res: Response): Promise<T> {
  let body: any = null;
  const text = await res.text();
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    if (res.status === 401 && onUnauthorized) onUnauthorized();
    throw new ApiError(friendly(body?.detail, res.status), res.status);
  }
  return body as T;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method: opts.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        ...(memToken ? { Authorization: `Bearer ${memToken}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError("Network connection unavailable.", 0);
  }
  return handle<T>(res);
}

export async function apiUpload<T = any>(path: string, file: LocalFile): Promise<T> {
  let res: Response;
  try {
    res = await uploadForm(`${API}${path}`, {
      files: { file },
      headers: memToken ? { Authorization: `Bearer ${memToken}` } : undefined,
    });
  } catch {
    throw new ApiError("Network connection unavailable.", 0);
  }
  return handle<T>(res);
}

// Images served by our backend (uploaded) need the token as query param.
export function imageUri(src?: string | null): string | undefined {
  if (!src) return undefined;
  if (src.startsWith("http")) return src;
  return `${BACKEND_URL}${src}?token=${memToken ?? ""}`;
}

export function fileUrl(path: string): string {
  const sep = path.includes("?") ? "&" : "?";
  return `${API}${path}${sep}token=${memToken ?? ""}`;
}

export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong.";
}
