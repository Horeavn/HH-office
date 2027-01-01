import { addMonths, isDateKey, toDateKey } from '../core/utils.js';

export class PaymentManager {
  constructor(database) { this.database = database; }

  /** Cho phép trả trước tối đa một tháng so với kỳ hóa đơn. */
  static earliestDate(month) { return `${addMonths(month, -1)}-01`; }

  setPaid(officeId, month, paid, date = null) {
    if (typeof paid !== 'boolean') throw Error('Trạng thái không hợp lệ.');
    if (paid && (!isDateKey(date) || date > toDateKey() || date < PaymentManager.earliestDate(month))) {
      throw Error('Ngày thanh toán không hợp lệ hoặc không phù hợp với kỳ hóa đơn.');
    }
    return this.database.write(['bills'], async tx => {
      const bill = await tx.get('bills', [officeId, month]);
      if (!bill) throw Error('Không tìm thấy hóa đơn.');
      if (bill.chargeable === false) throw Error('Kỳ phòng trống không phát sinh tiền.');
      const updated = { ...bill, paid, paidDate: paid ? date : null };
      await tx.put('bills', updated);
      return updated;
    });
  }
}
