export function firstNonZero(values: number[]): number {
  for (let i = 0; i < values.length; i++) {
    if (values[i] > 0) return i;
  }
  return -1;
}

export function calcReturn(values: number[]): number {
  const start = firstNonZero(values);
  if (start < 0 || start >= values.length - 1) return 0;
  return ((values[values.length - 1] - values[start]) / values[start]) * 100;
}

export function calcCAGR(values: number[], dates: string[]): number {
  const start = firstNonZero(values);
  if (start < 0 || start >= values.length - 1) return 0;
  const years =
    (new Date(dates[dates.length - 1]).getTime() - new Date(dates[start]).getTime()) /
    (365.25 * 24 * 60 * 60 * 1000);
  if (years < 0.01) return 0;
  return (Math.pow(values[values.length - 1] / values[start], 1 / years) - 1) * 100;
}

export function calcAnnualVol(values: number[]): number {
  const start = firstNonZero(values);
  if (start < 0) return 0;
  const rets: number[] = [];
  for (let i = start + 1; i < values.length; i++) {
    if (values[i - 1] > 0) rets.push((values[i] - values[i - 1]) / values[i - 1]);
  }
  if (rets.length < 2) return 0;
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((s, r) => s + (r - mean) ** 2, 0) / (rets.length - 1);
  return Math.sqrt(variance) * Math.sqrt(252) * 100;
}

export function calcMaxDrawdown(values: number[]): number {
  const start = firstNonZero(values);
  if (start < 0 || start >= values.length - 1) return 0;
  let peak = values[start];
  let maxDD = 0;
  for (let i = start; i < values.length; i++) {
    if (values[i] > peak) peak = values[i];
    const dd = ((values[i] - peak) / peak) * 100;
    if (dd < maxDD) maxDD = dd;
  }
  return maxDD;
}

/** Compute daily returns from a price series, skipping leading zeros. */
export function dailyReturns(values: number[]): number[] {
  const start = firstNonZero(values);
  if (start < 0) return [];
  const rets: number[] = [];
  for (let i = start + 1; i < values.length; i++) {
    if (values[i - 1] > 0) rets.push((values[i] - values[i - 1]) / values[i - 1]);
  }
  return rets;
}

/** Pearson correlation between two equal-length return arrays. */
export function pearsonCorrelation(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 2) return 0;
  const meanA = a.slice(0, n).reduce((s, v) => s + v, 0) / n;
  const meanB = b.slice(0, n).reduce((s, v) => s + v, 0) / n;
  let cov = 0;
  let varA = 0;
  let varB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
  }
  const denom = Math.sqrt(varA * varB);
  return denom > 0 ? cov / denom : 0;
}
