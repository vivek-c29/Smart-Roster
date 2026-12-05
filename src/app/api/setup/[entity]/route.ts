// POST /api/setup/:entity  body { values }  -> create one record, then auto-repair saved rosters.
import type { NextRequest } from "next/server";
import { UserError, errorResponse, ok, readBody } from "@/lib/api";
import { applyWithRepair } from "@/lib/roster-service";
import { findEntity, type FormValues } from "@/lib/setup-config";
import { monthsTouched, saveEntity } from "@/lib/setup-server";

export async function POST(request: NextRequest, ctx: RouteContext<"/api/setup/[entity]">) {
  try {
    const { entity } = await ctx.params;
    const def = findEntity(entity);
    if (!def) throw new UserError(`Unknown setup type "${entity}".`, 404);

    const body = await readBody(request);
    const values = (body.values ?? {}) as FormValues;
    // Leaves and holidays only re-check the months around their dates; other changes, every saved month.
    const months = await monthsTouched(def.key, null, values);
    const repairs = await applyWithRepair(() => saveEntity(def.key, null, values), months);
    return ok({ repairs });
  } catch (err) {
    return errorResponse(err);
  }
}
