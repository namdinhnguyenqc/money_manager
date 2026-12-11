import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";

const safeSecretEquals = (provided: string, expected: string) => {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
};

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,160}$/i;
const isSafeSlug = (value: unknown): value is string =>
  typeof value === "string" && SAFE_SLUG_RE.test(value);

// Called by the backend right after any article create/update/delete/status
// change, so /tin-tuc pages reflect the change immediately instead of
// waiting out the ISR revalidate window (up to 5 minutes otherwise).
export async function POST(req: NextRequest) {
  const secret = req.headers.get("x-revalidate-secret") || "";
  const expected = process.env.REVALIDATE_SECRET || "";
  if (!expected || !safeSecretEquals(secret, expected)) {
    return NextResponse.json({ error: "Invalid secret" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const { slug, categorySlug, authorSlug, tagSlug } = body as {
    slug?: string;
    categorySlug?: string;
    authorSlug?: string;
    tagSlug?: string;
  };

  const revalidated: string[] = [];

  revalidatePath("/tin-tuc");
  revalidated.push("/tin-tuc");

  if (isSafeSlug(slug)) {
    revalidatePath(`/tin-tuc/${slug}`);
    revalidated.push(`/tin-tuc/${slug}`);
  }
  if (isSafeSlug(categorySlug)) {
    revalidatePath(`/tin-tuc/danh-muc/${categorySlug}`);
    revalidated.push(`/tin-tuc/danh-muc/${categorySlug}`);
  }
  if (isSafeSlug(authorSlug)) {
    revalidatePath(`/tin-tuc/tac-gia/${authorSlug}`);
    revalidated.push(`/tin-tuc/tac-gia/${authorSlug}`);
  }
  if (isSafeSlug(tagSlug)) {
    revalidatePath(`/tin-tuc/tag/${tagSlug}`);
    revalidated.push(`/tin-tuc/tag/${tagSlug}`);
  }

  return NextResponse.json({ revalidated: true, paths: revalidated });
}
