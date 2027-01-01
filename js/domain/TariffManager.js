import { addMonths, isMonth, toMonthKey } from '../core/utils.js';
import { usedUtilities } from './utilities.js';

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

  /** Các loại giá mà văn phòng thực sự dùng. */
  static fieldsFor(office) { return usedUtilities(office).flatMap(utility => utility.prices); }

  /** Các loại giá trong `fields` mà văn phòng này có dùng. */
  static applicable(office, fields) { return this.fieldsFor(office).filter(field => fields.includes(field)); }

  static same(a, b, fields = PRICE_FIELDS) { return fields.every(field => a[field] === b[field]); }

  /** Tháng sớm nhất hợp lý để áp dụng giá mới. */
  static suggestMonth(billMonths) {
    const last = [...billMonths].sort().at(-1);
    const next = last ? addMonths(last, 1) : '';
    const current = toMonthKey();
    return next > current ? next : current;
  }

  /**
   * Giá của loại vừa bật mà chưa từng lập hóa đơn, áp vào giá gốc hoặc một mốc giá.
   * Nhập giá khác giá đang lưu: dùng giá đó cho mọi kỳ. Giữ nguyên: giữ lịch giá, chỉ lấp chỗ còn giá 0.
   */
  static start(source, utility, prices, latest) {
    const kept = this.same(prices, latest, utility.prices);
    if (kept && source[utility.prices[0]] > 0) return source;
    return { ...source, ...Object.fromEntries(utility.prices.map(field => [field, prices[field]])) };
  }

  /**
   * Nơi đang không dùng các loại giá được đổi vẫn nhận giá để dùng khi bật lại.
   * Nếu nơi đó đã lập hóa đơn qua tháng áp dụng thì ghi từ kỳ kế tiếp.
   */
  static startMonth(office, bills, month, fields) {
    if (!isMonth(month) || this.applicable(office, fields).length) return month;
    const last = bills.filter(bill => bill.officeId === office.id).map(bill => bill.month).sort().at(-1);
    return last && last >= month ? addMonths(last, 1) : month;
  }

  /** Các mốc giá bị ảnh hưởng khi đặt giá mới từ `month`. */
  static from(tariffs, officeId, month) {
    return this.forOffice(tariffs, officeId).filter(tariff => tariff.effectiveMonth >= month);
  }

  /**
   * Kế hoạch đổi giá: các loại giá trong `fields` áp dụng từ `month` trở đi, kể cả ở những mốc đã đặt sau đó.
   * Loại giá không nằm trong `fields` (ví dụ nước, khi nơi đổi giá chỉ dùng điện) được giữ nguyên.
   * Nhờ vậy mốc nhập nhầm luôn sửa lại được, miễn là chưa lập hóa đơn.
   */
  static plan(office, tariffs, bills, prices, month, fields = PRICE_FIELDS) {
    if (!isMonth(month)) throw Error('Chọn tháng bắt đầu áp dụng giá mới.');
    if (month > addMonths(toMonthKey(), MAX_MONTHS_AHEAD)) {
      throw Error('Tháng áp dụng giá quá xa so với hiện tại. Kiểm tra lại tháng và năm.');
    }
    if (bills.some(bill => bill.officeId === office.id && bill.month >= month)) {
      throw Error(`${office.code}: giá mới phải áp dụng sau kỳ đã lập hóa đơn.`);
    }
    const remove = this.from(tariffs, office.id, month);
    const kept = tariffs.filter(tariff => !remove.includes(tariff));
    const changes = Object.fromEntries(fields.map(field => [field, prices[field]]));
    let previous = this.at(office, kept, month);
    const add = [];
    for (const effectiveMonth of new Set([month, ...remove.map(tariff => tariff.effectiveMonth)])) {
      const next = { ...this.at(office, tariffs, effectiveMonth), ...changes };
      if (!this.same(next, previous)) add.push({ officeId: office.id, effectiveMonth, ...next });
      previous = next;
    }
    return { remove, add };
  }
}
