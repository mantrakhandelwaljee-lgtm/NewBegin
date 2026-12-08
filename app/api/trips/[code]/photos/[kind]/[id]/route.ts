import { NextResponse, type NextRequest } from "next/server";
import { route, sessionKeyOf } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { tripPhoto } from "@/lib/service";
import { getRepo } from "@/lib/store";

type Context = { params: Promise<{ code: string; kind: string; id: string }> };

export async function GET(req: NextRequest, { params }: Context) {
  const { code, kind, id } = await params;
  return route(async () => {
    if ((kind !== "stops" && kind !== "expenses") || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
      throw notFound("No such photo");
    }
    const photo = await tripPhoto(getRepo(), code, sessionKeyOf(req), kind, id);
    return new NextResponse(new Uint8Array(photo), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "Cross-Origin-Resource-Policy": "same-origin" },
    });
  });
}
