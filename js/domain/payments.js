/**
 * Các lần thanh toán của một hóa đơn: {id, amount, date}.
 * Danh sách này là căn cứ duy nhất. Khi chưa có lần trả nào mà `paid` đúng thì hóa đơn
 * được xác nhận bằng phiên bản cũ, hiểu là trả đủ trong một lần.
 */
export function paymentsOf(bill) {
  if (bill.payments?.length) return bill.payments;
  return bill.paid && bill.total > 0 ? [{ id: 'full', amount: bill.total, date: bill.paidDate ?? null }] : [];
}

export const paidAmount = bill => paymentsOf(bill).reduce((sum, payment) => sum + payment.amount, 0);
export const remainingAmount = bill => bill.total - paidAmount(bill);

export function paymentStatus(bill) {
  if (remainingAmount(bill) <= 0) return 'Đã thanh toán';
  return paidAmount(bill) > 0 ? 'Đã thanh toán một phần' : 'Chưa thanh toán';
}

/** Ghi lại danh sách thanh toán; `paid` và `paidDate` luôn được suy ra từ danh sách này. */
export function withPayments(bill, payments) {
  const updated = { ...bill, paid: false, payments: [...payments].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '')) };
  updated.paid = updated.total > 0 && paidAmount(updated) === updated.total;
  updated.paidDate = updated.paid ? updated.payments.at(-1).date : null;
  return updated;
}
