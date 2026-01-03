export type AnyTx = {
  amount_sol?: number | null;
  recipient_address?: string | null;
  details?: any;
};

export const filterOutSummaryIfBatched = <T extends AnyTx>(txs: T[]): T[] => {
  const hasBatches = txs.some((tx) => {
    const d = tx?.details as any;
    return d?.batch_index !== undefined && d?.batch_index !== null;
  });
  return hasBatches ? txs.filter((tx) => {
    const d = tx?.details as any;
    return d?.batch_index !== undefined && d?.batch_index !== null;
  }) : txs;
};

const splitRecipientAddress = (recipient_address: string | null | undefined): string[] => {
  if (!recipient_address) return [];
  return recipient_address
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
};

const extractCandidates = (tx: AnyTx): string[] => {
  const d = tx?.details as any;
  const out: string[] = [];

  if (Array.isArray(d?.successful_addresses)) {
    for (const a of d.successful_addresses) {
      if (typeof a === "string") out.push(a.trim());
    }
  }

  if (Array.isArray(d?.recipients)) {
    for (const r of d.recipients) {
      const addr = r?.address;
      if (typeof addr === "string") out.push(addr.trim());
    }
  }

  out.push(...splitRecipientAddress(tx.recipient_address));
  return out.filter(Boolean);
};

export const countUniqueRewardedHolders = (txs: AnyTx[]): number => {
  const filtered = filterOutSummaryIfBatched(txs);
  const allCandidates = filtered.flatMap(extractCandidates);

  // Count all addresses with minimum 6 chars (truncated format stored in DB)
  const unique = new Set<string>();
  for (const a of allCandidates) {
    if (a.length >= 6) unique.add(a);
  }
  return unique.size;
};

export const sumSolDistributed = (txs: AnyTx[]): number => {
  const filtered = filterOutSummaryIfBatched(txs);
  let total = 0;
  for (const tx of filtered) {
    const sol = Number(tx.amount_sol) || 0;
    const d = tx?.details as any;
    if (!sol && d?.amount_sol) {
      total += Number(d.amount_sol) || 0;
    } else {
      total += sol;
    }
  }
  return total;
};
