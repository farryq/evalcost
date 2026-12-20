import { readFileSync, writeFileSync } from "node:fs";
import { analyzeRecords, DEMO_EVAL_JSONL, parseEvalJsonl } from "./analyzer.js";
import { formatReportMarkdown, formatReportText } from "./format.js";
import { parsePriceOverrides } from "./pricing.js";

function usage(): string {
  return [
    "evalcost — Zero-dependency LLM eval cost analyzer & CI regression gate",
    "",
    "Usage:",
    "  evalcost <evals.jsonl> [options]",
    "  evalcost --demo [options]",
    "",
    "Options:",
    "  --baseline <file>          Compare against a baseline eval JSONL file",
    "  --price <m=in:out[:cache]> Override model pricing per 1M tokens (repeatable)",
    "  --max-cost-usd <n>         Fail if total eval cost exceeds USD limit",
    "  --max-cost-per-pass <n>    Fail if cost per passing eval exceeds USD limit",
    "  --max-increase-pct <n>     Fail if cost rises > n% vs baseline",
    "  --format <text|json|markdown>  Output format (default: text)",
    "  --out <file>               Write report to file instead of stdout",
    "  --ci                       Exit 1 when any budget/regression gate fails",
    "  --demo                     Run built-in demo dataset",
    "  -h, --help                 Show this help",
  ].join("\n");
}

function parseNumberFlag(name: string, raw: string | undefined): number {
  const n = Number(raw);
  if (raw === undefined || !Number.isFinite(n) || n < 0) {
    throw new Error(`Invalid numeric value for ${name}: ${raw ?? "(missing)"}`);
  }
  return n;
}

function main(): void {
  const args = process.argv.slice(2);
  let filePath: string | undefined;
  let baselinePath: string | undefined;
  let format: "text" | "json" | "markdown" = "text";
  let outPath: string | undefined;
  let demo = false;
  let ci = false;
  let maxCostUsd: number | undefined;
  let maxCostPerPass: number | undefined;
  let maxIncreasePct: number | undefined;
  const priceSpecs: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-h" || a === "--help") {
      console.log(usage());
      return;
    } else if (a === "--demo") {
      demo = true;
    } else if (a === "--ci") {
      ci = true;
    } else if (a === "--baseline") {
      baselinePath = args[++i];
    } else if (a === "--price") {
      const spec = args[++i];
      if (!spec) throw new Error("Missing value for --price");
      priceSpecs.push(spec);
    } else if (a === "--max-cost-usd") {
      maxCostUsd = parseNumberFlag(a, args[++i]);
    } else if (a === "--max-cost-per-pass") {
      maxCostPerPass = parseNumberFlag(a, args[++i]);
    } else if (a === "--max-increase-pct") {
      maxIncreasePct = parseNumberFlag(a, args[++i]);
    } else if (a === "--format") {
      const f = args[++i];
      if (f !== "text" && f !== "json" && f !== "markdown") {
        throw new Error(`Unsupported --format: ${f ?? "(missing)"}`);
      }
      format = f;
    } else if (a === "--out") {
      outPath = args[++i];
    } else if (a.startsWith("-")) {
      throw new Error(`Unknown flag: ${a}`);
    } else {
      filePath = a;
    }
  }

  if (!demo && !filePath) {
    console.error(usage());
    process.exit(1);
  }

  const raw = demo ? DEMO_EVAL_JSONL : readFileSync(filePath!, "utf8");
  const records = parseEvalJsonl(raw);
  const baselineRecords = baselinePath ? parseEvalJsonl(readFileSync(baselinePath, "utf8")) : undefined;
  const priceOverrides = parsePriceOverrides(priceSpecs);

  const report = analyzeRecords(
    records,
    { priceOverrides, maxCostUsd, maxCostPerPass, maxIncreasePct },
    baselineRecords,
  );

  const output =
    format === "json"
      ? JSON.stringify(report, null, 2)
      : format === "markdown"
        ? formatReportMarkdown(report)
        : formatReportText(report);

  if (outPath) {
    writeFileSync(outPath, output + "\n", "utf8");
  } else {
    console.log(output);
  }

  if (ci && report.violations.length > 0) {
    process.exit(1);
  }
}

try {
  main();
} catch (err) {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
