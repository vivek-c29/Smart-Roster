// Small helpers so every API route answers the same way:
//   success -> 200 { data: ... }
//   failure -> 4xx/5xx { error: "plain-English message" }
// Similar to returning a dict from a FastAPI endpoint, or raising HTTPException.

/** A mistake in the request (bad input, missing record). Shown to the user as-is. */
export class UserError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function ok(data: unknown): Response {
  return Response.json({ data });
}

export function fail(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}

/**
 * Turn any thrown error into a JSON response.
 * Prisma error codes: P2002 = unique value already used, P2003 = still referenced by other rows,
 * P2025 = record not found.
 */
export function errorResponse(err: unknown): Response {
  if (err instanceof UserError) return fail(err.message, err.status);

  const code = typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
  if (code === "P2002") return fail("That value is already used by another record (it must be unique).", 409);
  if (code === "P2003") {
    return fail("Can't delete this: other records still use it. Remove or move those first.", 409);
  }
  if (code === "P2025") return fail("Record not found. It may have been deleted already.", 404);

  console.error(err);
  return fail("Something went wrong on the server.", 500);
}

/** Read the JSON body of a request as a plain object. */
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    if (typeof body === "object" && body !== null && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    // fall through to the error below
  }
  throw new UserError("The request body must be a JSON object.");
}

/** "YYYY-MM" check, so a bad month never reaches the engine. */
export function checkMonth(value: unknown): string {
  if (typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return value;
  throw new UserError("Month must look like 2027-01.");
}

/** "YYYY-MM-DD" check. */
export function checkDate(value: unknown, label = "Date"): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  throw new UserError(`${label} must look like 2027-01-26.`);
}
