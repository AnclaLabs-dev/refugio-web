import { apiFetch } from "./api";

export interface SummaryCompositionItem {
  currency: string;
  name: string;
  type: "fiat" | "crypto";
  amount: string;
  value_usd: string;
  value_ars: string;
  percent: string;
}

export interface WalletSummary {
  total_usd: string;
  total_ars: string;
  valued_at: string;
  stale: boolean;
  composition: SummaryCompositionItem[];
}

interface WalletSummaryResponse {
  summary: WalletSummary;
}

export async function getWalletSummary(
  signal?: AbortSignal,
): Promise<WalletSummaryResponse> {
  return apiFetch<WalletSummaryResponse>(
    "/wallet/summary?days=7",
    { signal },
  );
}