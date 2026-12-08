export class ClientError extends Error {
  status: number;
  code?: string;
  version?: number;

  constructor(status: number, message: string, extra: { code?: string; version?: number } = {}) {
    super(message);
    this.status = status;
    this.code = extra.code;
    this.version = extra.version;
  }
}

export async function api<T>(
  url: string,
  options: { method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown } = {},
): Promise<T> {
  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers: options.body ? { "content-type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
    credentials: "same-origin",
  });
  const text = await response.text();
  const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!response.ok) {
    throw new ClientError(response.status, String(data.error ?? "Request failed"), {
      code: data.code as string | undefined,
      version: data.version as number | undefined,
    });
  }
  return data as T;
}
