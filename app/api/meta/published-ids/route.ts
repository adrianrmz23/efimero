import { NextRequest, NextResponse } from "next/server";
import { graphGet, resolvePageToken } from "../_shared";

type Attachment = { target?: { id?: string }; subattachments?: { data?: Attachment[] } };
type Post = { id: string; attachments?: { data?: Attachment[] } };

function attachmentIds(attachments: Attachment[]): string[] {
  return attachments.flatMap(attachment => [
    ...(attachment.target?.id ? [attachment.target.id] : []),
    ...attachmentIds(attachment.subattachments?.data ?? []),
  ]);
}

export async function GET(request: NextRequest) {
  const pageId = request.nextUrl.searchParams.get("pageId") ?? "";
  if (!/^\d+$/.test(pageId)) return NextResponse.json({ error: "Página inválida." }, { status: 400 });
  try {
    const token = await resolvePageToken(pageId);
    const feed = await graphGet(`${pageId}/published_posts`, {
      fields: "id,attachments{target,subattachments{target}}",
      limit: 100,
      access_token: token,
    });
    const posts: Post[] = feed?.data ?? [];
    const ids = posts.flatMap(post => [post.id, ...attachmentIds(post.attachments?.data ?? [])]);
    return NextResponse.json({ ids });
  } catch {
    return NextResponse.json({ error: "No se pudo consultar lo publicado en Facebook." }, { status: 502 });
  }
}
