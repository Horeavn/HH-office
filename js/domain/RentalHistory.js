import { isMonth } from '../core/utils.js';

export const RENTAL_STATUS = Object.freeze({ RENTED: 'RENTED', VACANT: 'VACANT', UNKNOWN: 'UNKNOWN' });
export const RENTAL_LABEL = Object.freeze({ RENTED: 'Đang cho thuê', VACANT: 'Đang trống', UNKNOWN: 'Chưa xác định' });

/** Lịch sử thuê của một văn phòng: danh sách {month, status, newTenant?, sameTenant?, afterNewTenant?}. */
export class RentalHistory {
  static entries(office) {
    const history = Array.isArray(office?.rentalHistory) ? office.rentalHistory : [];
    return [...history].sort((a, b) => a.month.localeCompare(b.month));
  }

  static at(office, month) {
    return this.entries(office).filter(entry => entry.month <= month).at(-1) || { status: RENTAL_STATUS.UNKNOWN, month: '' };
  }

  /**
   * Khóa đợt thuê, dùng để tách công nợ giữa các khách.
   * Lần khai báo đầu tiên không tách đợt: các kỳ trước đó vẫn là của cùng một khách.
   */
  static tenancyKey(office, month) {
    let tenant = 'tenant:';
    let key = tenant;
    this.entries(office).filter(entry => entry.month <= month).forEach((entry, index) => {
      if (entry.status === RENTAL_STATUS.VACANT) { key = `vacant:${entry.month}`; return; }
      if (!entry.sameTenant && (index > 0 || entry.newTenant)) tenant = `tenant:${entry.month}`;
      key = tenant;
    });
    return key;
  }

  /** Trả về lịch sử mới sau khi áp dụng trạng thái trong form. */
  static change(office, { status, month, newTenant, sameTenant }, billMonths) {
    const history = this.entries(office);
    const last = history.at(-1);
    if (!status || status === RENTAL_STATUS.UNKNOWN) {
      if (last) throw Error('Văn phòng đã có trạng thái thuê, không thể đổi về "Chưa xác định".');
      return history;
    }
    if (![RENTAL_STATUS.RENTED, RENTAL_STATUS.VACANT].includes(status)) throw Error('Trạng thái thuê không hợp lệ.');
    if (newTenant && status !== RENTAL_STATUS.RENTED) throw Error('Chỉ chọn "Khách thuê mới" khi văn phòng đang cho thuê.');
    if (newTenant && sameTenant) throw Error('Chỉ chọn một: khách thuê mới hoặc khách cũ quay lại.');
    if (!isMonth(month)) throw Error('Chọn tháng hiệu lực.');
    if (last && last.status === status && last.month === month && (!newTenant || last.newTenant)) return history;

    const hasBillFrom = start => billMonths.some(value => value >= start);
    if (last && last.status === status && !newTenant) {
      // Cùng trạng thái, khác tháng: hiểu là sửa lại tháng bắt đầu.
      const earliest = month < last.month ? month : last.month;
      if (hasBillFrom(earliest)) throw Error('Không thể đổi tháng hiệu lực vì đã có hóa đơn từ tháng đó.');
      const previous = history.at(-2);
      if (previous && month <= previous.month) throw Error('Tháng hiệu lực phải sau lần đổi trạng thái trước.');
      return [...history.slice(0, -1), { ...last, month }];
    }
    if (hasBillFrom(month)) throw Error('Tháng hiệu lực phải sau kỳ đã lưu.');
    if (last && month < last.month) throw Error('Không thể đổi trạng thái về kỳ trước.');
    // Nhớ rằng mốc trống này thay cho một khách mới, để "khách cũ quay lại" không nhầm sang khách trước nữa.
    const replacesNewTenant = last?.month === month && last.status === RENTAL_STATUS.RENTED
      && !last.sameTenant && (last.newTenant || history.length > 1);
    if (last?.month === month) history.pop();
    const fromVacant = status === RENTAL_STATUS.RENTED && last?.status === RENTAL_STATUS.VACANT;
    if (fromVacant && sameTenant && last.afterNewTenant) {
      history.push({ month, status, newTenant: true });
      return history;
    }
    if (fromVacant && sameTenant) {
      // Cùng tháng với lúc báo trống: coi như chưa từng trống.
      if (history.at(-1)?.status !== RENTAL_STATUS.RENTED) history.push({ month, status, sameTenant: true });
      return history;
    }
    // Từ trống sang cho thuê mặc định là khách mới, để không chuyển nhầm nợ.
    history.push({
      month, status,
      ...(newTenant || fromVacant ? { newTenant: true } : {}),
      ...(status === RENTAL_STATUS.VACANT && replacesNewTenant ? { afterNewTenant: true } : {}),
    });
    return history;
  }
}
