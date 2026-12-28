import { NextResponse } from "next/server";
import { metaGraphGet, resolveStoredPageToken } from "@/lib/metaServer";
import { getServerUser } from "@/lib/serverAuth";

export async function GET(_request: Request, { params }: { params: Promise<{ pageId: string }> }) {
  const { pageId } = await params;
  if (!/^\d+$/.test(pageId)) return new Response(null, { status: 404 });

  const user = await getServerUser();
  if (!user) return new Response(null, { status: 401 });

  try {
    const { token } = await resolveStoredPageToken(user.id, pageId);
    const picture = await metaGraphGet(`${pageId}/picture`, {
      width: 96,
      height: 96,
      redirect: false,
      access_token: token,
    });
    const url = new URL(picture?.data?.url);
    const isMetaImage = /(^|\.)(fbcdn\.net|fbsbx\.com)$/i.test(url.hostname);
    if (!isMetaImage || url.protocol !== "https:" || url.username || url.password || url.searchParams.has("access_token")) {
      return new Response(null, { status: 404 });
    }
    return NextResponse.redirect(url, {
      headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
