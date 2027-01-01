/**
 * Ô nhập tiền theo cách viết Việt Nam: dấu chấm ngăn hàng nghìn, dấu phẩy là phần lẻ.
 * Dùng ô văn bản vì ô số của trình duyệt hiểu "3.500" là 3,5.
 */
const MAX_DIGITS = 15;

function normalize(text) {
  const [whole, ...rest] = String(text).replace(/[^\d,]/g, '').split(',');
  const fraction = rest.join('');
  // "3,500" cũng là ba nghìn năm trăm; phần lẻ của tiền không quá hai chữ số.
  if (rest.length > 1 || fraction.length > 2) return { whole: (whole + fraction).slice(0, MAX_DIGITS), fraction: '', comma: false };
  return { whole: whole.slice(0, MAX_DIGITS), fraction, comma: rest.length === 1 };
}

export function formatMoneyText(text) {
  const { whole, fraction, comma } = normalize(text);
  if (!whole) return '';
  return Number(whole).toLocaleString('vi-VN') + (comma ? `,${fraction}` : '');
}

/** Trả về NaN khi ô trống. */
export function parseMoneyText(text) {
  const { whole, fraction } = normalize(text);
  return whole ? Number(`${whole}.${fraction || 0}`) : NaN;
}

/** Hiện một số có sẵn; nhớ giá trị gốc để không làm mất phần lẻ dài của dữ liệu cũ. */
export function showMoney(input, value) {
  const empty = value === '' || value === null || value === undefined;
  input.value = empty ? '' : Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 20 });
  input.dataset.shown = input.value;
  input.dataset.amount = empty ? '' : String(value);
}

/** Chuỗi số chuẩn để đưa vào nghiệp vụ; ô trống trả về chuỗi rỗng. */
export function readMoney(input) {
  if (input.value && input.value === input.dataset.shown) return input.dataset.amount;
  const amount = parseMoneyText(input.value);
  return Number.isNaN(amount) ? '' : String(amount);
}

/** Tự định dạng khi gõ, giữ nguyên vị trí con trỏ tính từ cuối ô. */
export function bindMoney(input, onInput = () => {}) {
  input.oninput = () => {
    const fromEnd = input.value.length - (input.selectionEnd ?? input.value.length);
    input.value = formatMoneyText(input.value);
    const caret = Math.max(0, input.value.length - fromEnd);
    input.setSelectionRange(caret, caret);
    onInput();
  };
}
