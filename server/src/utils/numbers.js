// Small helpers that keep money and stock quantities tidy.
// Floating-point maths can turn 0.1 + 0.2 into 0.30000000000000004,
// so prices and quantities are rounded before they are saved.

const roundTo = (value, places) => {
  if (value === null || value === undefined || value === '') return value;
  const number = Number(value);
  if (Number.isNaN(number)) return value; // Mongoose will report it as an invalid number
  const factor = 10 ** places;
  return Math.round((number + Number.EPSILON) * factor) / factor;
};

// Rupees: 2 decimal places (paise).
export const roundMoney = (value) => roundTo(value, 2);

// Stock quantities: 3 decimal places, so loose items like 1.250 kg work.
export const roundQty = (value) => roundTo(value, 3);
