/**
 * Ô nhập chỉ số đồng hồ theo cách viết Việt Nam: "1.500" là một nghìn năm trăm, "150,7" có phần lẻ.
 * Khác ô tiền, dấu phẩy luôn là phần lẻ vì đồng hồ nước có thể có ba chữ số lẻ.
 */
const GROUPED = /^[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/;
const PLAIN = /^\d+([.,]\d*)?$/;

/**
 * Trả về NaN khi không đọc được. Dấu chấm không đúng vị trí hàng nghìn ("150.7") được hiểu là
 * phần lẻ, vì một số bàn phím điện thoại không có dấu phẩy.
 */
export function parseQuantityText(text) {
  const value = String(text).trim();
  if (GROUPED.test(value)) return Number(value.replaceAll('.', '').replace(',', '.'));
  return PLAIN.test(value) ? Number(value.replace(',', '.')) : NaN;
}

/** Trong ô nhập không thêm dấu chấm: sửa "1.500" thành "1.50" sẽ bị hiểu nhầm là 1,5. */
export function showQuantity(input, value) {
  const empty = value === '' || value === null || value === undefined;
  input.value = empty ? '' : Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 20, useGrouping: false });
}

/** Chuỗi số chuẩn để đưa vào nghiệp vụ; ô trống trả về chuỗi rỗng, chữ sai trả về "NaN" để bị từ chối. */
export const readQuantity = input => (input.value.trim() ? String(parseQuantityText(input.value)) : '');

/** Viết lại số khi rời ô để người dùng thấy đúng số app đã hiểu. */
export function bindQuantity(input, onInput = () => {}) {
  input.oninput = onInput;
  input.onchange = () => {
    const value = parseQuantityText(input.value);
    if (!Number.isNaN(value)) showQuantity(input, value);
  };
}
