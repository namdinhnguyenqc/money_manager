import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeHtml, autoFormatContent } from "../src/lib/sanitize.ts";
import { hasAdminPermission } from "../src/lib/adminPermissions.ts";
import {
  translateRoomStatus,
  translateInvoiceStatus,
  translateContractStatus,
  translateUserStatus,
  translateUserRole,
} from "../src/utils/translate.ts";

test("sanitizeHtml strips scripts, svg, event handlers, and dangerous URL schemes", () => {
  const malicious = [
    '<script>alert(1)</script>',
    '<svg onload="alert(1)"><circle /></svg>',
    '<img/src=x/onerror=alert(1)>',
    '<a href="javascript:alert(1)">click</a>',
    '<a href="&#106;avascript:alert(1)">entity</a>',
    '<a href="data:text/html,<script>alert(1)</script>">data</a>',
    '<iframe src="https://evil.example"></iframe>',
    '<p>Safe <strong>text</strong></p>',
  ].join("");

  const clean = sanitizeHtml(malicious);
  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /<svg/i);
  assert.doesNotMatch(clean, /<iframe/i);
  assert.doesNotMatch(clean, /onerror/i);
  assert.doesNotMatch(clean, /onload/i);
  assert.doesNotMatch(clean, /javascript:/i);
  assert.doesNotMatch(clean, /data:text\/html/i);
  assert.match(clean, /<p>Safe <strong>text<\/strong><\/p>/);
});

test("sanitizeHtml preserves valid HTTPS links with rel=noopener noreferrer", () => {
  const html = '<p><a href="https://trocare-production.vercel.app/tin-tuc" target="_blank">Tin tức</a></p>';
  const clean = sanitizeHtml(html);
  assert.match(clean, /href="https:\/\/trocare-production\.vercel\.app\/tin-tuc"/);
  assert.match(clean, /rel="noopener noreferrer"/);
});

test("autoFormatContent wraps plain text paragraphs cleanly", () => {
  const formatted = autoFormatContent("Đoạn một\n\nĐoạn hai");
  assert.match(formatted, /<p>Đoạn một<\/p>/);
  assert.match(formatted, /<p>Đoạn hai<\/p>/);
});

test("hasAdminPermission supports wildcard and exact grants", () => {
  assert.equal(hasAdminPermission(["*"], "role.update"), true);
  assert.equal(hasAdminPermission(["dashboard.view", "owner.view"], "owner.view"), true);
  assert.equal(hasAdminPermission(["dashboard.view"], "role.update"), false);
});

test("status and role translators return Vietnamese labels", () => {
  assert.equal(translateRoomStatus("occupied"), "Đang ở");
  assert.equal(translateRoomStatus("available"), "Trống");
  assert.equal(translateInvoiceStatus("paid"), "Đã thanh toán");
  assert.equal(translateContractStatus("active"), "Hiệu lực");
  assert.equal(translateUserStatus("PENDING_APPROVAL"), "Chờ duyệt");
  assert.equal(translateUserRole("SUPER_ADMIN"), "Super Admin");
});
