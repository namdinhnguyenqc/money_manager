// Server component: injects JSON-LD structured data safely (escapes '<' to prevent </script> breakout).
export default function JsonLd({ data }: { data: Record<string, any> | Record<string, any>[] }) {
  const safeJson = JSON.stringify(data).replace(/</g, "\\u003c");
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJson }}
    />
  );
}
