export class ApiError extends Error {
  status: number;
  extra: Record<string, unknown>;

  constructor(status: number, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export function badRequest(message: string): ApiError {
  return new ApiError(400, message);
}

export function forbidden(message = "Only the trip admin can do that"): ApiError {
  return new ApiError(403, message);
}

export function notFound(message = "Not found"): ApiError {
  return new ApiError(404, message);
}

/** The whole point of optimistic concurrency: a stale write is visible, not silent. */
export function conflict(currentVersion: number): ApiError {
  return new ApiError(409, "Someone else changed this a moment ago. Refreshing…", {
    code: "stale",
    version: currentVersion,
  });
}
