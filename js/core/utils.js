const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const pad = value => String(value).padStart(2, '0');

export const isMonth = value => typeof value === 'string' && MONTH_PATTERN.test(value);

/** Cộng (hoặc trừ) số tháng vào chuỗi YYYY-MM. */
export function addMonths(month, count) {
  const [year, number] = month.split('-').map(Number);
  const index = year * 12 + (number - 1) + count;
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${pad((index % 12) + 1)}`;
}

export function toDateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const toMonthKey = (date = new Date()) => toDateKey(date).slice(0, 7);

export function isDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const formatMonth = month => month.split('-').reverse().join('/');
export const formatDate = date => date.split('-').reverse().join('/');
export const formatMoney = value => `${Number(value ?? 0).toLocaleString('vi-VN')} ₫`;
export const formatQuantity = value => Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 6 });
export const formatDateTime = value => new Date(value).toLocaleString('vi-VN');

export function parseNonNegative(value, message) {
  const number = Number(value);
  if (String(value ?? '').trim() === '' || !Number.isFinite(number) || number < 0) throw Error(message);
  return number;
}

/** Tiền thuê: để trống được hiểu là 0. */
export function parseRent(value) {
  const rent = Number(value ?? 0);
  if (!Number.isSafeInteger(rent) || rent < 0) throw Error('Tiền thuê phải là số nguyên không âm.');
  return rent;
}
