import { addMonths, isMonth, toMonthKey } from '../core/utils.js';

export const PRICE_FIELDS = Object.freeze(['electricPrice', 'waterPrice', 'electricSurcharge']);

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

  /** Kiểm tra và tạo bản ghi giá mới; không cho tác động tới kỳ đã lập hóa đơn. */
  static create(office, tariffs, bills, prices, effectiveMonth) {
    if (!isMonth(effectiveMonth)) throw Error('Chọn tháng bắt đầu áp dụng giá mới.');
    if (bills.some(bill => bill.officeId === office.id && bill.month >= effectiveMonth)) {
      throw Error(`${office.code}: giá mới phải áp dụng sau kỳ đã lập hóa đơn.`);
    }
    const last = this.forOffice(tariffs, office.id).at(-1);
    if (last && last.effectiveMonth > effectiveMonth) {
      throw Error(`${office.code}: đã có giá áp dụng từ ${last.effectiveMonth}. Chọn tháng đó hoặc muộn hơn.`);
    }
    return { officeId: office.id, effectiveMonth, ...this.#pick(prices) };
  }
}
