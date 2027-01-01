import { addMonths, isMonth, toMonthKey } from '../core/utils.js';

export const PRICE_FIELDS = Object.freeze(['electricPrice', 'waterPrice', 'electricSurcharge']);
const MAX_MONTHS_AHEAD = 12;

/** Bảng giá theo tháng hiệu lực. Giá trên văn phòng là giá gốc, áp dụng trước mốc đầu tiên. */
export class TariffManager {
  static forOffice(tariffs, officeId) {
    return tariffs.filter(tariff => tariff.officeId === officeId)
      .sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth));
  }

  static #pick(source) { return Object.fromEntries(PRICE_FIELDS.map(field => [field, source[field]])); }

  static at(office, tariffs, month) {
    const active = this.forOffice(tariffs, office.id).filter(tariff => tariff.effectiveMonth <= month).at(-1);
    return this.#pick(active || office);
  }

  static latest(office, tariffs) { return this.#pick(this.forOffice(tariffs, office.id).at(-1) || office); }

  static same(a, b) { return PRICE_FIELDS.every(field => a[field] === b[field]); }

  /** Tháng sớm nhất hợp lý để áp dụng giá mới. */
  static suggestMonth(billMonths) {
    const last = [...billMonths].sort().at(-1);
    const next = last ? addMonths(last, 1) : '';
    const current = toMonthKey();
    return next > current ? next : current;
  }

  /** Các mốc giá sẽ bị thay khi đặt giá mới từ `month`. */
  static from(tariffs, officeId, month) {
    return this.forOffice(tariffs, officeId).filter(tariff => tariff.effectiveMonth >= month);
  }

  /**
   * Kế hoạch đổi giá: giá mới áp dụng từ `month` trở đi và thay mọi mốc từ tháng đó.
   * Nhờ vậy mốc nhập nhầm luôn sửa lại được, miễn là chưa lập hóa đơn.
   */
  static plan(office, tariffs, bills, prices, month) {
    if (!isMonth(month)) throw Error('Chọn tháng bắt đầu áp dụng giá mới.');
    if (month > addMonths(toMonthKey(), MAX_MONTHS_AHEAD)) {
      throw Error('Tháng áp dụng giá quá xa so với hiện tại. Kiểm tra lại tháng và năm.');
    }
    if (bills.some(bill => bill.officeId === office.id && bill.month >= month)) {
      throw Error(`${office.code}: giá mới phải áp dụng sau kỳ đã lập hóa đơn.`);
    }
    const remove = this.from(tariffs, office.id, month);
    const kept = tariffs.filter(tariff => !remove.includes(tariff));
    const unchanged = this.same(prices, this.at(office, kept, month));
    return { remove, add: unchanged ? null : { officeId: office.id, effectiveMonth: month, ...this.#pick(prices) } };
  }
}
