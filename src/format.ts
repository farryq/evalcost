import { EvalCostReport } from "./analyzer.js";

function usd(v: number | null): string {
  if (v === null) return "N/A";
  return `$${v.toFixed(v < 0.01 ? 6 : 4)}`;
}

function ms(v: number | null): string {
  if (v === null) return "-";
  return `${Math.round(v)}ms`;
}

export function formatReportText(report: EvalCostReport): string {
  const lines: string[] = [];
  lines.push("evalcost — LLM Eval Cost Report");
  lines.push("================================");
  lines.push(
    `Cases:      ${report.totalCases} (${report.passedCases} passed / ${report.failedCases} failed, ${report.passRate.toFixed(1)}%)`,
  );
  lines.push(
    `Tokens:     in=${report.totalInputTokens.toLocaleString()} (cached=${report.totalCachedTokens.toLocaleString()}, ${report.cacheHitPct.toFixed(1)}%) | out=${report.totalOutputTokens.toLocaleString()}`,
  );
  lines.push(
    `Cost:       total=${usd(report.totalCostUsd)} | per-case=${usd(report.costPerCaseUsd)} | per-pass=${usd(report.costPerPassUsd)}`,
  );
  lines.push(`Latency:    avg=${ms(report.avgLatencyMs)} | p95=${ms(report.p95LatencyMs)}`);

  if (report.baseline) {
    const sign = report.baseline.costDeltaUsd >= 0 ? "+" : "";
    const pSign = report.baseline.passRateDeltaPts >= 0 ? "+" : "";
    lines.push(
      `Baseline:   ${usd(report.baseline.baselineCostUsd)} -> ${usd(report.totalCostUsd)} (${sign}${report.baseline.costDeltaPct.toFixed(1)}%) | pass ${pSign}${report.baseline.passRateDeltaPts.toFixed(1)} pts`,
    );
  }

  lines.push("");
  lines.push("Model Breakdown:");
  for (const m of report.byModel) {
    const warn = m.matchedPrice ? "" : " [unpriced]";
    lines.push(
      `  - ${m.model}${warn}: ${m.passed}/${m.cases} pass | in=${m.inputTokens} out=${m.outputTokens} | ${usd(m.costUsd)} | p95=${ms(m.p95LatencyMs)}`,
    );
  }

  if (report.unknownModels.length > 0) {
    lines.push("");
    lines.push(`Note: Unpriced models (${report.unknownModels.join(", ")}). Use --price model=in:out[:cached].`);
  }

  if (report.violations.length > 0) {
    lines.push("");
    lines.push("FAILURES:");
    for (const v of report.violations) {
      lines.push(`  ✗ ${v}`);
    }
  } else {
    lines.push("");
    lines.push("Status: PASS");
  }

  return lines.join("\n");
}

export function formatReportMarkdown(report: EvalCostReport): string {
  const lines: string[] = [];
  const status = report.violations.length === 0 ? "PASS" : "FAIL";
  lines.push(`### evalcost Report — **${status}**`);
  lines.push("");
  lines.push("| Metric | Value |");
  lines.push("| --- | --- |");
  lines.push(`| Cases | ${report.passedCases}/${report.totalCases} passed (${report.passRate.toFixed(1)}%) |`);
  lines.push(`| Total Cost | **${usd(report.totalCostUsd)}** |`);
  lines.push(`| Cost / Pass | ${usd(report.costPerPassUsd)} |`);
  lines.push(`| Input / Output Tokens | ${report.totalInputTokens.toLocaleString()} / ${report.totalOutputTokens.toLocaleString()} |`);
  lines.push(`| Cache Hit Rate | ${report.cacheHitPct.toFixed(1)}% |`);
  lines.push(`| Latency (avg / P95) | ${ms(report.avgLatencyMs)} / ${ms(report.p95LatencyMs)} |`);

  if (report.baseline) {
    const sign = report.baseline.costDeltaPct >= 0 ? "+" : "";
    const pSign = report.baseline.passRateDeltaPts >= 0 ? "+" : "";
    lines.push(
      `| Baseline Delta | ${sign}${report.baseline.costDeltaPct.toFixed(1)}% cost / ${pSign}${report.baseline.passRateDeltaPts.toFixed(1)} pts pass |`,
    );
  }

  lines.push("");
  lines.push("| Model | Pass | Tokens (in/out) | Cost | P95 |");
  lines.push("| --- | --- | --- | --- | --- |");
  for (const m of report.byModel) {
    const tag = m.matchedPrice ? "" : " *(unpriced)*";
    lines.push(
      `| \`${m.model}\`${tag} | ${m.passed}/${m.cases} | ${m.inputTokens.toLocaleString()} / ${m.outputTokens.toLocaleString()} | ${usd(m.costUsd)} | ${ms(m.p95LatencyMs)} |`,
    );
  }

  if (report.violations.length > 0) {
    lines.push("");
    lines.push("**Violations:**");
    for (const v of report.violations) {
      lines.push(`- ${v}`);
    }
  }

  return lines.join("\n");
}
