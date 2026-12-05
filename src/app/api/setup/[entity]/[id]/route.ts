// PUT    /api/setup/:entity/:id  body { values } -> update one record
// DELETE /api/setup/:entity/:id                  -> delete one record
// Both auto-repair any saved roster afterwards, so it never goes stale.
import type { NextRequest } from "next/server";
import { UserError, errorResponse, ok, readBody } from "@/lib/api";
import { applyWithRepair } from "@/lib/roster-service";
import { findEntity, type FormValues } from "@/lib/setup-config";
import { deleteEntity, monthsTouched, saveEntity } from "@/lib/setup-server";

export async function PUT(request: NextRequest, ctx: RouteContext<"/api/setup/[entity]/[id]">) {
  try {
    const { entity, id } = await ctx.params;
    const def = findEntity(entity);
    if (!def) throw new UserError(`Unknown setup type "${entity}".`, 404);

    const body = await readBody(request);
    const values = (body.values ?? {}) as FormValues;
    const months = await monthsTouched(def.key, id, values); // old and new dates
    const repairs = await applyWithRepair(() => saveEntity(def.key, id, values), months);
    return ok({ repairs });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/setup/[entity]/[id]">) {
  try {
    const { entity, id } = await ctx.params;
    const def = findEntity(entity);
    if (!def) throw new UserError(`Unknown setup type "${entity}".`, 404);

    const months = await monthsTouched(def.key, id, null); // the deleted record's dates
    const repairs = await applyWithRepair(() => deleteEntity(def.key, id), months);
    return ok({ repairs });
  } catch (err) {
    return errorResponse(err);
  }
}
