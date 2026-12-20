export interface ModelPrice {
  model: string;
  inputPer1M: number;
  outputPer1M: number;
  cachedInputPer1M: number;
}

export const DEFAULT_PRICES: ModelPrice[] = [
  { model: "gpt-4o", inputPer1M: 2.5, outputPer1M: 10.0, cachedInputPer1M: 1.25 },
  { model: "gpt-4o-mini", inputPer1M: 0.15, outputPer1M: 0.6, cachedInputPer1M: 0.075 },
  { model: "gpt-4.1", inputPer1M: 2.0, outputPer1M: 8.0, cachedInputPer1M: 0.5 },
  { model: "gpt-4.1-mini", inputPer1M: 0.4, outputPer1M: 1.6, cachedInputPer1M: 0.1 },
  { model: "gpt-4.1-nano", inputPer1M: 0.1, outputPer1M: 0.4, cachedInputPer1M: 0.025 },
  { model: "o3-mini", inputPer1M: 1.1, outputPer1M: 4.4, cachedInputPer1M: 0.55 },
  { model: "claude-sonnet-4", inputPer1M: 3.0, outputPer1M: 15.0, cachedInputPer1M: 0.3 },
  { model: "claude-3-7-sonnet", inputPer1M: 3.0, outputPer1M: 15.0, cachedInputPer1M: 0.3 },
  { model: "claude-3-5-sonnet", inputPer1M: 3.0, outputPer1M: 15.0, cachedInputPer1M: 0.3 },
  { model: "claude-3-5-haiku", inputPer1M: 0.8, outputPer1M: 4.0, cachedInputPer1M: 0.08 },
  { model: "gemini-2.5-pro", inputPer1M: 1.25, outputPer1M: 10.0, cachedInputPer1M: 0.31 },
  { model: "gemini-2.5-flash", inputPer1M: 0.15, outputPer1M: 0.6, cachedInputPer1M: 0.0375 },
  { model: "deepseek-chat", inputPer1M: 0.27, outputPer1M: 1.1, cachedInputPer1M: 0.07 },
  { model: "deepseek-reasoner", inputPer1M: 0.55, outputPer1M: 2.19, cachedInputPer1M: 0.14 },
];

export function parsePriceOverrides(specs: string[]): Map<string, ModelPrice> {
  const map = new Map<string, ModelPrice>();
  for (const raw of specs) {
    const eq = raw.indexOf("=");
    if (eq === -1) {
      throw new Error(`Invalid --price "${raw}". Expected model=inputPer1M:outputPer1M[:cachedPer1M]`);
    }
    const model = raw.slice(0, eq).trim().toLowerCase();
    const parts = raw.slice(eq + 1).split(":").map((s) => Number(s.trim()));
    if (!model || parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
      throw new Error(`Invalid --price "${raw}". Expected model=inputPer1M:outputPer1M[:cachedPer1M]`);
    }
    const [inputPer1M, outputPer1M, cached] = parts;
    map.set(model, {
      model,
      inputPer1M,
      outputPer1M,
      cachedInputPer1M: cached !== undefined ? cached : inputPer1M * 0.5,
    });
  }
  return map;
}

export function resolveModelPrice(
  model: string,
  overrides: Map<string, ModelPrice> = new Map(),
): { price: ModelPrice; matched: boolean } {
  const normalized = model.trim().toLowerCase();

  // Exact override first
  const exactOverride = overrides.get(normalized);
  if (exactOverride) return { price: exactOverride, matched: true };

  // Longest prefix override
  let bestOverride: ModelPrice | undefined;
  for (const [key, val] of overrides.entries()) {
    if (normalized.startsWith(key) && (!bestOverride || key.length > bestOverride.model.length)) {
      bestOverride = val;
    }
  }
  if (bestOverride) return { price: bestOverride, matched: true };

  // Exact default match
  const exactDefault = DEFAULT_PRICES.find((p) => p.model === normalized);
  if (exactDefault) return { price: exactDefault, matched: true };

  // Longest prefix default match (so gpt-4o-mini beats gpt-4o)
  let bestDefault: ModelPrice | undefined;
  for (const p of DEFAULT_PRICES) {
    if (normalized.startsWith(p.model) && (!bestDefault || p.model.length > bestDefault.model.length)) {
      bestDefault = p;
    }
  }
  if (bestDefault) return { price: bestDefault, matched: true };

  return {
    price: { model: normalized || "unknown", inputPer1M: 0, outputPer1M: 0, cachedInputPer1M: 0 },
    matched: false,
  };
}
