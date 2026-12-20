import { ModelPrice, resolveModelPrice } from "./pricing.js";

export interface EvalRecord {
  id?: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  latencyMs?: number;
  passed: boolean;
  score?: number;
}

export interface ModelBreakdown {
  model: string;
  cases: number;
  passed: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  costUsd: number;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  matchedPrice: boolean;
}

export interface BaselineDiff {
  baselineCostUsd: number;
  costDeltaUsd: number;
  costDeltaPct: number;
  baselinePassRate: number;
  passRateDeltaPts: number;
  baselineCostPerPass: number | null;
  costPerPassDeltaUsd: number | null;
}

export interface EvalCostReport {
  totalCases: number;
  passedCases: number;
  failedCases: number;
  passRate: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCachedTokens: number;
  cacheHitPct: number;
  totalCostUsd: number;
  costPerCaseUsd: number;
  costPerPassUsd: number | null;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  unknownModels: string[];
  byModel: ModelBreakdown[];
  baseline?: BaselineDiff;
  violations: string[];
}

export interface AnalyzeOptions {
  priceOverrides?: Map<string, ModelPrice>;
  maxCostUsd?: number;
  maxCostPerPass?: number;
  maxIncreasePct?: number;
}

function num(value: unknown): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function optNum(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function parseEvalJsonl(content: string): EvalRecord[] {
  const records: EvalRecord[] = [];
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith("#")) continue;

    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(line) as Record<string, unknown>;
    } catch {
      throw new Error(`Invalid JSON on line ${i + 1}`);
    }

    const usage = (obj.usage && typeof obj.usage === "object" ? obj.usage : {}) as Record<string, unknown>;
    const promptDetails = (
      usage.prompt_tokens_details && typeof usage.prompt_tokens_details === "object"
        ? usage.prompt_tokens_details
        : obj.prompt_tokens_details && typeof obj.prompt_tokens_details === "object"
          ? obj.prompt_tokens_details
          : {}
    ) as Record<string, unknown>;

    const inputTokens = num(
      obj.input_tokens ?? obj.prompt_tokens ?? usage.input_tokens ?? usage.prompt_tokens ?? 0,
    );
    const outputTokens = num(
      obj.output_tokens ?? obj.completion_tokens ?? usage.output_tokens ?? usage.completion_tokens ?? 0,
    );
    const cachedTokens = Math.min(
      inputTokens,
      num(
        obj.cached_tokens ??
          obj.cache_read_input_tokens ??
          usage.cached_tokens ??
          usage.cache_read_input_tokens ??
          promptDetails.cached_tokens ??
          0,
      ),
    );

    const model = String(obj.model ?? obj.provider_model ?? "unknown").trim() || "unknown";
    const latencyMs = optNum(obj.latency_ms ?? obj.duration_ms ?? obj.elapsed_ms);
    const score = optNum(obj.score);

    let passed = true;
    if (typeof obj.passed === "boolean") {
      passed = obj.passed;
    } else if (typeof obj.pass === "boolean") {
      passed = obj.pass;
    } else if (typeof obj.ok === "boolean") {
      passed = obj.ok;
    } else if (typeof obj.status === "string") {
      passed = ["pass", "passed", "ok", "success"].includes(obj.status.toLowerCase());
    } else if (score !== undefined) {
      passed = score >= 0.5;
    }

    records.push({
      id: typeof obj.id === "string" ? obj.id : typeof obj.case_id === "string" ? obj.case_id : undefined,
      model,
      inputTokens,
      outputTokens,
      cachedTokens,
      latencyMs,
      passed,
      score,
    });
  }

  return records;
}

export function analyzeRecords(
  records: EvalRecord[],
  options: AnalyzeOptions = {},
  baselineRecords?: EvalRecord[],
): EvalCostReport {
  const overrides = options.priceOverrides ?? new Map<string, ModelPrice>();
  const modelMap = new Map<
    string,
    {
      cases: number;
      passed: number;
      inputTokens: number;
      outputTokens: number;
      cachedTokens: number;
      costUsd: number;
      latencies: number[];
      matchedPrice: boolean;
    }
  >();

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCachedTokens = 0;
  let totalCostUsd = 0;
  let passedCases = 0;
  const allLatencies: number[] = [];
  const unknownSet = new Set<string>();

  for (const r of records) {
    const { price, matched } = resolveModelPrice(r.model, overrides);
    if (!matched) unknownSet.add(r.model);

    const uncachedInput = Math.max(0, r.inputTokens - r.cachedTokens);
    const cost =
      (uncachedInput * price.inputPer1M +
        r.cachedTokens * price.cachedInputPer1M +
        r.outputTokens * price.outputPer1M) /
      1_000_000;

    totalInputTokens += r.inputTokens;
    totalOutputTokens += r.outputTokens;
    totalCachedTokens += r.cachedTokens;
    totalCostUsd += cost;
    if (r.passed) passedCases++;
    if (r.latencyMs !== undefined) allLatencies.push(r.latencyMs);

    const entry = modelMap.get(r.model) ?? {
      cases: 0,
      passed: 0,
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
      costUsd: 0,
      latencies: [],
      matchedPrice: matched,
    };
    entry.cases++;
    if (r.passed) entry.passed++;
    entry.inputTokens += r.inputTokens;
    entry.outputTokens += r.outputTokens;
    entry.cachedTokens += r.cachedTokens;
    entry.costUsd += cost;
    if (r.latencyMs !== undefined) entry.latencies.push(r.latencyMs);
    modelMap.set(r.model, entry);
  }

  const totalCases = records.length;
  const failedCases = totalCases - passedCases;
  const passRate = totalCases > 0 ? (passedCases / totalCases) * 100 : 0;
  const cacheHitPct = totalInputTokens > 0 ? (totalCachedTokens / totalInputTokens) * 100 : 0;
  const costPerCaseUsd = totalCases > 0 ? totalCostUsd / totalCases : 0;
  const costPerPassUsd = passedCases > 0 ? totalCostUsd / passedCases : null;

  allLatencies.sort((a, b) => a - b);
  const avgLatencyMs =
    allLatencies.length > 0 ? allLatencies.reduce((s, v) => s + v, 0) / allLatencies.length : null;
  const p95LatencyMs = percentile(allLatencies, 95);

  const byModel: ModelBreakdown[] = Array.from(modelMap.entries())
    .map(([model, m]) => {
      m.latencies.sort((a, b) => a - b);
      return {
        model,
        cases: m.cases,
        passed: m.passed,
        inputTokens: m.inputTokens,
        outputTokens: m.outputTokens,
        cachedTokens: m.cachedTokens,
        costUsd: m.costUsd,
        avgLatencyMs: m.latencies.length > 0 ? m.latencies.reduce((s, v) => s + v, 0) / m.latencies.length : null,
        p95LatencyMs: percentile(m.latencies, 95),
        matchedPrice: m.matchedPrice,
      };
    })
    .sort((a, b) => b.costUsd - a.costUsd);

  let baseline: BaselineDiff | undefined;
  if (baselineRecords) {
    const baseReport = analyzeRecords(baselineRecords, { priceOverrides: overrides });
    const costDeltaUsd = totalCostUsd - baseReport.totalCostUsd;
    const costDeltaPct = baseReport.totalCostUsd > 0 ? (costDeltaUsd / baseReport.totalCostUsd) * 100 : 0;
    const passRateDeltaPts = passRate - baseReport.passRate;
    const costPerPassDeltaUsd =
      costPerPassUsd !== null && baseReport.costPerPassUsd !== null
        ? costPerPassUsd - baseReport.costPerPassUsd
        : null;
    baseline = {
      baselineCostUsd: baseReport.totalCostUsd,
      costDeltaUsd,
      costDeltaPct,
      baselinePassRate: baseReport.passRate,
      passRateDeltaPts,
      baselineCostPerPass: baseReport.costPerPassUsd,
      costPerPassDeltaUsd,
    };
  }

  const violations: string[] = [];
  if (options.maxCostUsd !== undefined && totalCostUsd > options.maxCostUsd) {
    violations.push(
      `Total cost $${totalCostUsd.toFixed(6)} exceeds --max-cost-usd $${options.maxCostUsd.toFixed(6)}`,
    );
  }
  if (options.maxCostPerPass !== undefined) {
    if (costPerPassUsd === null) {
      violations.push(`0 passing cases — cannot satisfy --max-cost-per-pass $${options.maxCostPerPass.toFixed(6)}`);
    } else if (costPerPassUsd > options.maxCostPerPass) {
      violations.push(
        `Cost/pass $${costPerPassUsd.toFixed(6)} exceeds --max-cost-per-pass $${options.maxCostPerPass.toFixed(6)}`,
      );
    }
  }
  if (options.maxIncreasePct !== undefined && baseline && baseline.costDeltaPct > options.maxIncreasePct) {
    violations.push(
      `Cost increased +${baseline.costDeltaPct.toFixed(1)}% vs baseline (limit +${options.maxIncreasePct.toFixed(1)}%)`,
    );
  }

  return {
    totalCases,
    passedCases,
    failedCases,
    passRate,
    totalInputTokens,
    totalOutputTokens,
    totalCachedTokens,
    cacheHitPct,
    totalCostUsd,
    costPerCaseUsd,
    costPerPassUsd,
    avgLatencyMs,
    p95LatencyMs,
    unknownModels: Array.from(unknownSet).sort(),
    byModel,
    baseline,
    violations,
  };
}

export const DEMO_EVAL_JSONL = [
  { id: "rag-01", model: "claude-sonnet-4", input_tokens: 4200, cached_tokens: 3000, output_tokens: 520, latency_ms: 1420, passed: true },
  { id: "rag-02", model: "claude-sonnet-4", input_tokens: 5100, cached_tokens: 3000, output_tokens: 680, latency_ms: 1890, passed: true },
  { id: "rag-03", model: "claude-sonnet-4", input_tokens: 4800, cached_tokens: 3000, output_tokens: 910, latency_ms: 2310, passed: false },
  { id: "sql-01", model: "gpt-4o-mini", input_tokens: 1200, cached_tokens: 0, output_tokens: 210, latency_ms: 480, passed: true },
  { id: "sql-02", model: "gpt-4o-mini", input_tokens: 1450, cached_tokens: 600, output_tokens: 260, latency_ms: 530, passed: true },
  { id: "sum-01", model: "gemini-2.5-flash", input_tokens: 6800, cached_tokens: 4000, output_tokens: 410, latency_ms: 690, passed: true },
  { id: "code-01", model: "gpt-4.1", input_tokens: 3200, cached_tokens: 1500, output_tokens: 740, latency_ms: 1210, passed: true },
  { id: "code-02", model: "gpt-4.1", input_tokens: 3600, cached_tokens: 1500, output_tokens: 890, latency_ms: 1580, passed: false },
]
  .map((row) => JSON.stringify(row))
  .join("\n");
