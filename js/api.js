const TIMEOUT_MS = 20000;
const COLD_RETRY_DELAY = 1500;

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function once(path, { method = "GET", body, headers = {}, signal } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  if (signal) signal.addEventListener("abort", () => controller.abort());

  const init = {
    method,
    credentials: "same-origin",
    headers: { Accept: "application/json", "X-Requested-With": "fetch", ...headers },
    signal: controller.signal,
  };
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  try {
    return await fetch(path, init);
  } finally {
    clearTimeout(timer);
  }
}

export async function api(path, options = {}) {
  let res;
  try {
    res = await once(path, options);
    if ([502, 503, 504].includes(res.status) && !options.noRetry) {
      await sleep(COLD_RETRY_DELAY);
      res = await once(path, options);
    }
  } catch (err) {
    if (err.name === "AbortError") {
      throw new ApiError(0, "timeout", "The request timed out. Please try again.");
    }
    throw new ApiError(0, "network_error", "Network error. Check your connection and try again.");
  }

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const body = data && typeof data.error === "object" ? data.error : {};
    const message =
      body.message ||
      (typeof data?.error === "string" ? data.error : "") ||
      data?.message ||
      `Request failed (${res.status}).`;
    throw new ApiError(
      res.status,
      body.code || data?.code || "request_failed",
      message,
      body.details
    );
  }
  return data;
}

api.get = (path, options) => api(path, { ...options, method: "GET" });
api.post = (path, body, options) => api(path, { ...options, method: "POST", body });
api.put = (path, body, options) => api(path, { ...options, method: "PUT", body });
api.patch = (path, body, options) => api(path, { ...options, method: "PATCH", body });
api.del = (path, options) => api(path, { ...options, method: "DELETE" });

export function errorMessage(err) {
  if (!err) return "Something went wrong.";
  if (Array.isArray(err.details) && err.details.length) {
    const details = err.details
      .map((d) => (d.path ? `${d.path}: ${d.message}` : d.reason || d.message))
      .filter(Boolean)
      .join("; ");
    if (details) return `${err.message || "Request failed"} (${details})`;
  }
  return err.message || "Something went wrong.";
}
