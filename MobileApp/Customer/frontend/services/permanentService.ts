// Permanent (monthly) customer service — subscription requests + ledger.
// Only SuperAdmin-verified customers may request; the backend enforces this
// (403 when verification_status != 'approved').
import { b2cGet, b2cPost } from '@shared/api/b2cClient';

export type Cycle = '15' | '30';

export interface PermanentRequest {
  id: string;
  customer_id: string;
  cycle: string;
  status: string;
  start_date?: string | null;
  end_date?: string | null;
  daily_quantity_l?: number | null;
  rejection_reason?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface LedgerEntry {
  id: string;
  entry_type: string;
  amount: number;
  ref?: string | null;
  created_at?: string | null;
}

export interface Ledger {
  entries: LedgerEntry[];
  balance: number;
}

// FIX: a payload without a status string normalizes to { status: 'none' }
// instead of falling through to the approved-subscription render with
// undefined cycle/dates (wrong data shown as an active subscription).
export function getPermanentStatus(): Promise<PermanentRequest | { status: 'none' }> {
  return b2cGet<PermanentRequest | { status: 'none' }>('/api/v1/permanent/status').then((s) => {
    if (s && typeof s === 'object' && typeof (s as { status?: unknown }).status === 'string') {
      return s;
    }
    return { status: 'none' };
  });
}

/** Request a 15- or 30-day permanent subscription. */
export function requestPermanent(
  cycle: Cycle,
  daily_quantity_l: number,
  start_date: string,
): Promise<PermanentRequest> {
  return b2cPost<PermanentRequest>('/api/v1/permanent/request', {
    cycle,
    daily_quantity_l,
    start_date,
  });
}

// FIX: a null ledger normalizes to empty entries and a 0 balance so the
// permanent screen's balance.toFixed / entries.length reads never crash.
export function getLedger(): Promise<Ledger> {
  return b2cGet<Ledger>('/api/v1/permanent/ledger').then((l) => {
    if (!l || typeof l !== 'object') return { entries: [], balance: 0 };
    return {
      ...l,
      entries: Array.isArray(l.entries) ? l.entries : [],
      balance: typeof l.balance === 'number' && Number.isFinite(l.balance) ? l.balance : 0,
    };
  });
}
