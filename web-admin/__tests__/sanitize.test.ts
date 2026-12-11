import { describe, expect, it } from "vitest";
import { sanitizeHtml } from "@/lib/sanitize";

describe("sanitizeHtml XSS defense", () => {
  it("strips script, svg, math, iframe, form, and event handlers including slash-separated attributes", () => {
    const payloads = [
      `<script>alert(1)</script><p>Safe</p>`,
      `<svg onload="alert(1)"><circle /></svg><p>Ok</p>`,
      `<math><mtext></mtext><script>alert(1)</script></math>`,
      `<img/onerror="alert(1)" src="x" />`,
      `<img src="https://example.com/a.png" onload=alert(1) alt="photo" />`,
      `<iframe srcdoc="<script>alert(1)</script>"></iframe>`,
      `<form action="https://evil.test"><input /></form>`,
    ];

    for (const payload of payloads) {
      const clean = sanitizeHtml(payload);
      expect(clean).not.toMatch(/<script|<svg|<math|<iframe|<form|onerror|onload|alert\(/i);
    }
  });

  it("blocks entity-encoded javascript: and data:text/html URLs while preserving safe links & images", () => {
    const badLink = `<a href="&#106;avascript:alert(1)">Click</a>`;
    const badImg = `<img src="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==" />`;
    const badSvgImg = `<img src="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" />`;

    expect(sanitizeHtml(badLink)).not.toMatch(/javascript:/i);
    expect(sanitizeHtml(badImg)).not.toMatch(/data:text\/html/i);
    expect(sanitizeHtml(badSvgImg)).not.toMatch(/image\/svg\+xml/i);

    const safe = sanitizeHtml(`<p>Hello <a href="https://trocare.vn" target="_blank">TrọCare</a> <img src="https://trocare.vn/a.png" alt="Logo" /></p>`);
    expect(safe).toContain(`href="https://trocare.vn"`);
    expect(safe).toContain(`rel="noopener noreferrer"`);
    expect(safe).toContain(`src="https://trocare.vn/a.png"`);
  });
});
