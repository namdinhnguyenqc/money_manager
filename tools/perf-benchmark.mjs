#!/usr/bin/env node
/**
 * Lightweight zero-dependency HTTP performance benchmark for TrọCare API & Web.
 * Usage:
 *   node tools/perf-benchmark.mjs https://trocare-api.vercel.app/health
 *   node tools/perf-benchmark.mjs http://localhost:3001/ --requests 30 --concurrency 5
 */

const args = process.argv.slice(2);
const targetUrl = args.find((a) => !a.startsWith("--")) || "http://localhost:3001/";
const getFlag = (name, fallback) => {
  const idx = args.indexOf(`--${name}`);
  return idx >= 0 && args[idx + 1] ? Number(args[idx + 1]) : fallback;
};

const totalRequests = Math.max(1, getFlag("requests", 20));
const concurrency = Math.max(1, Math.min(totalRequests, getFlag("concurrency", 5)));
const timeoutMs = Math.max(1000, getFlag("timeout", 10000));

const latencies = [];
const statusCounts = new Map();
let failures = 0;
let completed = 0;

const startedAt = performance.now();

async function worker() {
  while (true) {
    const index = completed++;
    if (index >= totalRequests) return;
    const t0 = performance.now();
    try {
      const res = await fetch(targetUrl, { signal: AbortSignal.timeout(timeoutMs) });
      await res.arrayBuffer();
      latencies.push(performance.now() - t0);
      statusCounts.set(res.status, (statusCounts.get(res.status) || 0) + 1);
    } catch {
      failures++;
      latencies.push(performance.now() - t0);
    }
  }
}

await Promise.all(Array.from({ length: concurrency }, () => worker()));
const totalMs = performance.now() - startedAt;

latencies.sort((a, b) => a - b);
const pct = (p) => latencies[Math.min(latencies.length - 1, Math.floor((p / 100) * latencies.length))] ?? 0;
const avg = latencies.reduce((s, x) => s + x, 0) / Math.max(1, latencies.length);

console.log(`\nTarget:      ${targetUrl}`);
console.log(`Requests:    ${totalRequests} (concurrency: ${concurrency}, failures: ${failures})`);
console.log(`Statuses:    ${[...statusCounts.entries()].map(([k, v]) => `${k}x${v}`).join(", ") || "none"}`);
console.log(`Throughput:  ${((totalRequests / totalMs) * 1000).toFixed(1)} req/s`);
console.log(`Latency ms:  avg=${avg.toFixed(0)} | p50=${pct(50).toFixed(0)} | p95=${pct(95).toFixed(0)} | p99=${pct(99).toFixed(0)} | max=${(latencies.at(-1) ?? 0).toFixed(0)}\n`);
