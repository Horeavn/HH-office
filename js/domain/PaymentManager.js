import { addMonths, formatMoney, isDateKey, toDateKey } from '../core/utils.js';
import { paidAmount, paymentsOf, remainingAmount, withPayments } from './payments.js';

export class PaymentManager {
  constructor(database) { this.database = database; }

  /** Cho phép trả trước tối đa một tháng so với kỳ hóa đơn. */
  static earliestDate(month) { return `${addMonths(month, -1)}-01`; }

  /**
   * Ghi nhận một lần trả. Bỏ trống `amount` nghĩa là trả hết phần còn lại.
   * `expectedPaid` là số đã trả mà màn hình đang hiện, để hai cửa sổ không ghi trùng một lần trả.
   */
  pay(officeId, month, { amount, date, expectedPaid }) {
    if (!isDateKey(date) || date > toDateKey() || date < PaymentManager.earliestDate(month)) {
      throw Error('Ngày thanh toán không hợp lệ hoặc không phù hợp với kỳ hóa đơn.');
    }
    return this.#update(officeId, month, bill => {
      if (expectedPaid !== undefined && expectedPaid !== paidAmount(bill)) {
        throw Object.assign(Error('Hóa đơn vừa được cập nhật ở cửa sổ khác. Đã tải lại số mới, hãy kiểm tra trước khi ghi.'), { stale: true });
      }
      const remaining = remainingAmount(bill);
      if (remaining <= 0) throw Error('Hóa đơn này đã thanh toán đủ.');
      const value = amount === undefined ? remaining : Number(amount);
      if (!Number.isSafeInteger(value) || value <= 0) throw Error('Số tiền trả phải là số nguyên lớn hơn 0.');
      if (value > remaining) throw Error(`Số tiền trả vượt quá phần còn lại (${formatMoney(remaining)}).`);
      return withPayments(bill, [...paymentsOf(bill), { id: crypto.randomUUID(), amount: value, date }]);
    });
  }

  /** Hủy một lần trả đã ghi nhầm. */
  cancel(officeId, month, paymentId) {
    return this.#update(officeId, month, bill => {
      const payments = paymentsOf(bill);
      if (!payments.some(payment => payment.id === paymentId)) throw Error('Không tìm thấy lần thanh toán này.');
      return withPayments(bill, payments.filter(payment => payment.id !== paymentId));
    });
  }

  #update(officeId, month, change) {
    return this.database.write(['bills'], async tx => {
      const bill = await tx.get('bills', [officeId, month]);
      if (!bill) throw Error('Không tìm thấy hóa đơn.');
      if (bill.chargeable === false) throw Error('Kỳ phòng trống không phát sinh tiền.');
      const updated = change(bill);
      await tx.put('bills', updated);
      return updated;
    });
  }
}
