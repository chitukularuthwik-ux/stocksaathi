export function formatINR(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 2,
  }).format(safe);
}

export function formatQty(value: number, unit: string, isFractional = false): string {
  const rounded = isFractional ? Math.round(value * 1000) / 1000 : Math.round(value);
  return `${rounded} ${unit}`;
}

export function formatDateIST(dateInput: string, includeTime = false): string {
  if (!dateInput) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    const [year, month, day] = dateInput.split('-').map(Number);
    const utcDate = new Date(Date.UTC(year, month - 1, day, 6, 30));
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    }).format(utcDate);
  }
  const parsed = new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) return dateInput;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit', hour12: true } : {}),
    timeZone: 'Asia/Kolkata',
  }).format(parsed);
}

export function todayInIST(): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date());
}

export function isValidIndianPhone(phone: string): boolean {
  const digits = phone.replace(/[\s\-+]/g, '');
  const normalized = digits.startsWith('91') && digits.length === 12 ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(normalized);
}

export function isValidPincode(pincode: string): boolean {
  return /^[1-9]\d{5}$/.test(pincode.trim());
}

export function roundMoney(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function roundQty(qty: number): number {
  return Math.round((qty + Number.EPSILON) * 1000) / 1000;
}

export function isWholeNumberUnit(unit: string): boolean {
  return ['pcs', 'pack', 'dozen', 'box'].includes(unit);
}
