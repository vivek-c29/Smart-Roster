// POST /api/setup/:entity  body { values }  -> create one record, then auto-repair saved rosters.
import type { NextRequest } from "next/server";
import { UserError, errorResponse, ok, readBody } from "@/lib/api";
import { applyWithRepair } from "@/lib/roster-service";
import { findEntity, type FormValues } from "@/lib/setup-config";
import { saveEntity } from "@/lib/setup-server";

export async function POST(request: NextRequest, ctx: RouteContext<"/api/setup/[entity]">) {
  try {
    const { entity } = await ctx.params;
    const def = findEntity(entity);
    if (!def) throw new UserError(`Unknown setup type "${entity}".`, 404);

    const body = await readBody(request);
    const values = (body.values ?? {}) as FormValues;
    const repairs = await applyWithRepair(() => saveEntity(def.key, null, values));
    return ok({ repairs });
  } catch (err) {
    return errorResponse(err);
  }
}
