// Dates for an India-based shop. Expiry dates are plain calendar dates (no time
// of day), so "today" and "expired" are worked out in Indian time (UTC+5:30).
const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000;

// Today's date in India as "YYYY-MM-DD".
export const todayInIndia = () => new Date(Date.now() + INDIA_OFFSET_MS).toISOString().slice(0, 10);

// True once the expiry day has fully passed. A product that expires on 31 March
// can still be sold on 31 March.
export const isExpired = (expiryDate, today = todayInIndia()) =>
  Boolean(expiryDate) && new Date(expiryDate).toISOString().slice(0, 10) < today;
