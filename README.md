# evalcost

[![npm version](https://img.shields.io/npm/v/@farryq/evalcost)](https://www.npmjs.com/package/@farryq/evalcost)
[![CI](https://github.com/farryq/evalcost/actions/workflows/ci.yml/badge.svg)](https://github.com/farryq/evalcost/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Zero-dependency LLM eval cost analyzer & CI regression gate. Read JSONL eval logs to track total spend, **cost per passing eval (`$/pass`)**, prompt-cache hit rate, P95 latency, and regressions against a baseline run.

## Install

```bash
npx @farryq/evalcost --demo
# or globally
npm install -g @farryq/evalcost
```

## Usage

```bash
# Analyze a JSONL eval run
evalcost eval-results.jsonl

# Compare against a baseline and enforce CI budget gates
evalcost candidate.jsonl \
  --baseline main.jsonl \
  --max-cost-usd 2.50 \
  --max-cost-per-pass 0.05 \
  --max-increase-pct 15 \
  --ci

# Output Markdown for $GITHUB_STEP_SUMMARY or JSON
evalcost eval-results.jsonl --format markdown --out summary.md
evalcost eval-results.jsonl --format json

# Override pricing (per 1M tokens: input:output[:cached])
evalcost eval-results.jsonl --price my-model=0.5:2.0:0.1
```

## GitHub Action

```yaml
- uses: farryq/evalcost@v0.2.0
  with:
    file: eval-results.jsonl
    baseline: baseline.jsonl
    max-cost-usd: "2.50"
    max-increase-pct: "15"
```

## Related Tools

- [`@farryq/llmbudget`](https://github.com/farryq/llmbudget) — Pre-launch LLM API spend estimator & CI budget gate
- [`@farryq/llmlog`](https://github.com/farryq/llmlog) — Local LLM API JSONL log analyzer (P50/P95/P99 & cost)
- [`@farryq/evalgate`](https://github.com/farryq/evalgate) — CI pass-rate & regression gate for LLM evals
- [`@farryq/evalcov`](https://github.com/farryq/evalcov) — Tool & skill eval coverage checker

## License

MIT © farryq
