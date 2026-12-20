import { describe, expect, it } from "vitest";
import {
  analyzeRecords,
  DEMO_EVAL_JSONL,
  formatReportMarkdown,
  formatReportText,
  parseEvalJsonl,
  parsePriceOverrides,
  resolveModelPrice,
} from "../src/index.js";

describe("evalcost", () => {
  it("resolves longest model prefix so gpt-4o-mini beats gpt-4o", () => {
    const mini = resolveModelPrice("gpt-4o-mini-2024-07-18");
    expect(mini.matched).toBe(true);
    expect(mini.price.model).toBe("gpt-4o-mini");

    const full = resolveModelPrice("gpt-4o-2024-11-20");
    expect(full.price.model).toBe("gpt-4o");
  });

  it("parses JSONL with nested usage and cached tokens", () => {
    const jsonl = [
      JSON.stringify({
        id: "c1",
        model: "claude-sonnet-4",
        usage: { prompt_tokens: 2000, completion_tokens: 500, prompt_tokens_details: { cached_tokens: 1000 } },
        latency_ms: 1200,
        status: "passed",
      }),
      JSON.stringify({
        id: "c2",
        model: "gpt-4o-mini",
        input_tokens: 1000,
        output_tokens: 200,
        score: 0.2,
      }),
    ].join("\n");

    const records = parseEvalJsonl(jsonl);
    expect(records).toHaveLength(2);
    expect(records[0].cachedTokens).toBe(1000);
    expect(records[0].passed).toBe(true);
    expect(records[1].passed).toBe(false);
  });

  it("computes demo metrics, baseline delta, and violations", () => {
    const records = parseEvalJsonl(DEMO_EVAL_JSONL);
    const baseline = records.slice(0, 4);
    const report = analyzeRecords(records, { maxCostUsd: 0.01, maxIncreasePct: 5 }, baseline);

    expect(report.totalCases).toBe(8);
    expect(report.passedCases).toBe(6);
    expect(report.failedCases).toBe(2);
    expect(report.totalCostUsd).toBeGreaterThan(0);
    expect(report.costPerPassUsd).toBeGreaterThan(0);
    expect(report.cacheHitPct).toBeGreaterThan(0);
    expect(report.p95LatencyMs).toBe(2310);
    expect(report.baseline).toBeDefined();
    expect(report.violations.length).toBeGreaterThanOrEqual(2);

    expect(formatReportText(report)).toContain("FAILURES:");
    expect(formatReportMarkdown(report)).toContain("### evalcost Report");
  });

  it("supports custom --price overrides", () => {
    const overrides = parsePriceOverrides(["my-local-model=1:4:0.2"]);
    const records = parseEvalJsonl(
      JSON.stringify({ model: "my-local-model", input_tokens: 1_000_000, cached_tokens: 500_000, output_tokens: 500_000, passed: true }),
    );
    const report = analyzeRecords(records, { priceOverrides: overrides });
    expect(report.unknownModels).toHaveLength(0);
    // 0.5 * 1 + 0.5 * 0.2 + 0.5 * 4 = 0.5 + 0.1 + 2.0 = 2.6
    expect(report.totalCostUsd).toBeCloseTo(2.6, 5);
  });
});
