import type { NextRequest } from "next/server";
import { readJson, route, sessionKeyFor } from "@/lib/api";
import { patchMember, removeMember, type MemberPatch } from "@/lib/service";
import { getRepo } from "@/lib/store";

type Context = { params: Promise<{ code: string; memberId: string }> };

export async function PATCH(req: NextRequest, context: Context) {
  const { code, memberId } = await context.params;
  const { key } = sessionKeyFor(req);
  return route(async () => {
    const body = await readJson<MemberPatch>(req);
    const member = await patchMember(getRepo(), code, key, memberId, body);
    return { member };
  }, key);
}

export async function DELETE(req: NextRequest, context: Context) {
  const { code, memberId } = await context.params;
  const { key } = sessionKeyFor(req);
  return route(async () => removeMember(getRepo(), code, key, memberId), key);
}
