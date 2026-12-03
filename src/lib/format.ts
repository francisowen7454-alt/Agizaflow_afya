export function formatTzs(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return 'Inasubiri uthibitisho';
  }
  return `TZS ${Math.round(amount).toLocaleString('en-US')}`;
}

export function formatDateTime(iso: string): string {
  if (!iso) return '-';
  const normalized = iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const PAYMENT_STATUS_META: Record<
  string,
  { label: string; swahili: string; tone: string }
> = {
  AWAITING_PAYMENT: {
    label: 'Awaiting Payment',
    swahili: 'Inasubiri Malipo',
    tone: 'text-amber-800 bg-amber-50 border-amber-200',
  },
  AWAITING_VERIFICATION: {
    label: 'Awaiting Verification',
    swahili: 'Inasubiri Uhakiki wa Malipo',
    tone: 'text-sky-800 bg-sky-50 border-sky-200',
  },
  VERIFIED_PAID: {
    label: 'Verified / Paid',
    swahili: 'Malipo Yamethibitishwa',
    tone: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  },
  REJECTED: {
    label: 'Rejected',
    swahili: 'Malipo Yamekataliwa',
    tone: 'text-red-800 bg-red-50 border-red-200',
  },
  REFUNDED: {
    label: 'Refunded',
    swahili: 'Imerejeshwa',
    tone: 'text-stone-700 bg-stone-100 border-stone-300',
  },
};

export const ORDER_STATUS_META: Record<
  string,
  { label: string; swahili: string; tone: string }
> = {
  NEW: {
    label: 'New',
    swahili: 'Oda Mpya',
    tone: 'text-stone-800 bg-stone-100 border-stone-300',
  },
  CONFIRMED: {
    label: 'Confirmed',
    swahili: 'Imethibitishwa',
    tone: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  },
  PROCESSING: {
    label: 'Processing',
    swahili: 'Inaandaliwa',
    tone: 'text-sky-800 bg-sky-50 border-sky-200',
  },
  READY_FOR_PICKUP: {
    label: 'Ready for Pickup',
    swahili: 'Tayari Kuchukuliwa',
    tone: 'text-indigo-800 bg-indigo-50 border-indigo-200',
  },
  OUT_FOR_DELIVERY: {
    label: 'Out for Delivery',
    swahili: 'Ipo Njiani',
    tone: 'text-amber-800 bg-amber-50 border-amber-200',
  },
  DELIVERED: {
    label: 'Delivered',
    swahili: 'Imewasilishwa',
    tone: 'text-emerald-900 bg-emerald-100 border-emerald-300',
  },
  CANCELLED: {
    label: 'Cancelled',
    swahili: 'Imesitishwa',
    tone: 'text-red-800 bg-red-50 border-red-200',
  },
};
