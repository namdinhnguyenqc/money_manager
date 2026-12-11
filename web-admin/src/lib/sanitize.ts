// Strict allowlist HTML sanitizer (zero heavy DOM deps — safe in Next.js SSR, Edge & Client).
// Strips dangerous containers (<script>, <style>, <svg>, <math>, <iframe>, <form>, ...),
// removes all event handlers (including slash-separated / entity-obfuscated variants),
// and validates URL schemes after decoding HTML entities.

const DANGEROUS_CONTAINER_RE =
  /<\s*(script|style|svg|math|iframe|object|embed|form|input|button|select|textarea|noscript|template|title|head|meta|link|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

const ALLOWED_TAGS = new Set([
  "p", "br", "hr", "strong", "b", "em", "i", "u", "s", "del", "mark", "small", "sub", "sup",
  "h1", "h2", "h3", "h4", "h5", "h6",
  "ul", "ol", "li", "blockquote", "pre", "code",
  "a", "img",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td",
  "figure", "figcaption", "span", "div",
]);

const VOID_TAGS = new Set(["br", "hr", "img"]);

const ALLOWED_ATTRS: Record<string, Set<string>> = {
  "*": new Set(["class", "title", "id"]),
  a: new Set(["href", "target", "rel"]),
  img: new Set(["src", "alt", "width", "height", "loading"]),
  th: new Set(["colspan", "rowspan", "scope"]),
  td: new Set(["colspan", "rowspan"]),
};

const decodeEntities = (input: string): string =>
  input
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(Math.min(cp, 0x10ffff)) : "";
    })
    .replace(/&#([0-9]+);?/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(Math.min(cp, 0x10ffff)) : "";
    })
    .replace(/&colon;?/gi, ":")
    .replace(/&tab;?/gi, "\t")
    .replace(/&newline;?/gi, "\n")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");

const escapeAttr = (val: string): string =>
  val
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const isSafeHref = (raw: string): boolean => {
  const normalized = decodeEntities(raw).replace(/[\u0000-\u0020\u007f]+/g, "").toLowerCase();
  if (!normalized) return false;
  if (normalized.startsWith("/") || normalized.startsWith("#")) return !normalized.startsWith("//");
  return normalized.startsWith("https:") || normalized.startsWith("http:") || normalized.startsWith("mailto:");
};

const isSafeImgSrc = (raw: string): boolean => {
  const normalized = decodeEntities(raw).replace(/[\u0000-\u0020\u007f]+/g, "").toLowerCase();
  if (!normalized) return false;
  if (normalized.startsWith("/")) return !normalized.startsWith("//");
  if (normalized.startsWith("https:") || normalized.startsWith("http:")) return true;
  return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(normalized);
};

const sanitizeAttributes = (tag: string, rawAttrs: string): string => {
  const allowedGlobal = ALLOWED_ATTRS["*"];
  const allowedSpecific = ALLOWED_ATTRS[tag];
  const attrs: Array<[string, string]> = [];
  let hasTargetBlank = false;
  let hasRel = false;

  // Parse attributes allowing `/` separators outside quoted values (`<img/onerror=...>`)
  // without ever mutating `https://` inside quoted attribute values.
  const attrRe = /(?:^|[\s/]+)([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`/]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(rawAttrs)) !== null) {
    const name = m[1].toLowerCase();
    if (name.startsWith("on") || name === "style" || name === "srcdoc") continue;
    if (!allowedGlobal.has(name) && !allowedSpecific?.has(name)) continue;

    const rawVal = m[2] ?? m[3] ?? m[4] ?? "";
    if (name === "href") {
      if (!isSafeHref(rawVal)) continue;
      attrs.push(["href", escapeAttr(rawVal.trim())]);
    } else if (name === "src") {
      if (!isSafeImgSrc(rawVal)) continue;
      attrs.push(["src", escapeAttr(rawVal.trim())]);
    } else if (name === "target") {
      const targetVal = rawVal.trim().toLowerCase();
      if (targetVal === "_blank") {
        hasTargetBlank = true;
        attrs.push(["target", "_blank"]);
      } else if (targetVal === "_self") {
        attrs.push(["target", "_self"]);
      }
    } else if (name === "rel") {
      hasRel = true;
      attrs.push(["rel", escapeAttr(rawVal.trim())]);
    } else if (name === "colspan" || name === "rowspan" || name === "width" || name === "height") {
      if (/^\d{1,4}$/.test(rawVal.trim())) attrs.push([name, rawVal.trim()]);
    } else if (name === "loading") {
      if (rawVal === "lazy" || rawVal === "eager") attrs.push([name, rawVal]);
    } else {
      attrs.push([name, escapeAttr(rawVal)]);
    }
  }

  if (tag === "a" && hasTargetBlank && !hasRel) {
    attrs.push(["rel", "noopener noreferrer"]);
  }

  return attrs.length > 0 ? " " + attrs.map(([k, v]) => `${k}="${v}"`).join(" ") : "";
};

export function sanitizeHtml(html: string): string {
  if (!html) return "";
  // 1. Drop comments and dangerous container elements (run twice to neutralize nested splits).
  let out = html.replace(/<!--[\s\S]*?-->/g, "");
  out = out.replace(DANGEROUS_CONTAINER_RE, "").replace(DANGEROUS_CONTAINER_RE, "");

  // 2. Filter every remaining tag through the strict allowlist.
  out = out.replace(/<\/?([a-zA-Z][a-zA-Z0-9:-]*)(\s[\s\S]*?|\/[\s\S]*?)?>/g, (full, rawTag, rawRest = "") => {
    const tag = String(rawTag).toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return "";
    const isClosing = full.startsWith("</");
    if (isClosing) {
      return VOID_TAGS.has(tag) ? "" : `</${tag}>`;
    }
    const cleanAttrs = sanitizeAttributes(tag, rawRest);
    return VOID_TAGS.has(tag) ? `<${tag}${cleanAttrs} />` : `<${tag}${cleanAttrs}>`;
  });

  return out;
}

const BLOCK_TAG_RE = /<(p|h[1-6]|ul|ol|blockquote|table|div)[\s>]/i;

const escapeText = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function autoFormatContent(html: string): string {
  if (!html) return "";
  if (BLOCK_TAG_RE.test(html)) return html;

  const withImgBreaks = html.replace(/<img[^>]*>/gi, (m) => `\n${m}\n`);
  const lines = withImgBreaks.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const blocks = lines.map((line) => {
    if (/^<img[^>]*>$/i.test(line)) return line;
    return `<p>${escapeText(line)}</p>`;
  });

  return blocks.join("\n");
}
