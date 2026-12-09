export function formatVND(amount: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount)) + ' đ';
}

export function formatShortVND(amount: number): string {
  if (amount >= 1_000_000) {
    const val = amount / 1_000_000;
    return `${Number.isInteger(val) ? val : val.toFixed(1)} tr`;
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)}k`;
  }
  return `${amount} đ`;
}

export function formatDateTimeVN(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatTimeVN(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDateVN(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function getDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function isSameDay(isoA: string, dateB: Date): boolean {
  const a = new Date(isoA);
  return getDateKey(a) === getDateKey(dateB);
}

export function getExpectedCheckOutDate(checkInIso: string, nights: number): Date {
  return addDays(new Date(checkInIso), nights);
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function generateInvoiceCode(existingCount: number): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const seq = String(existingCount + 1).padStart(4, '0');
  return `HD${yy}${mm}${dd}-${seq}`;
}

export function generateIngredientCode(existingCount: number): string {
  return `NL${String(existingCount + 1).padStart(3, '0')}`;
}

export function generateInventorySlipCode(
  type: 'import' | 'export',
  existingCount: number,
  dateRef = new Date()
): string {
  const yy = String(dateRef.getFullYear()).slice(-2);
  const mm = String(dateRef.getMonth() + 1).padStart(2, '0');
  const dd = String(dateRef.getDate()).padStart(2, '0');
  const seq = String(existingCount + 1).padStart(4, '0');
  return `${type === 'import' ? 'PN' : 'PX'}${yy}${mm}${dd}-${seq}`;
}

export function formatQuantity(value: number): string {
  const rounded = Math.round(value * 10000) / 10000;
  return new Intl.NumberFormat('vi-VN', {
    maximumFractionDigits: 4,
  }).format(rounded);
}
