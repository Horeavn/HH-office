import { RENTAL_STATUS } from './RentalHistory.js';
import { parseNonNegative } from '../core/utils.js';
import { usedUtilities, uses } from './utilities.js';

const METER_ERROR = 'Kiểm tra chỉ số thay đồng hồ: cuối đồng hồ cũ phải ≥ chỉ số kỳ trước; đầu đồng hồ mới phải ≥ 0 và không vượt chỉ số hiện tại.';

export class ConsumptionManager {
  /** Lượng tiêu thụ; `change` là {end, start} khi có thay đồng hồ trong kỳ. */
  static used(oldReading, newReading, change) {
    if (!change) {
      if (newReading < oldReading) throw Error('Chỉ số mới không được nhỏ hơn chỉ số cũ.');
      return newReading - oldReading;
    }
    const end = parseNonNegative(change.end, METER_ERROR);
    const start = parseNonNegative(change.start, METER_ERROR);
    if (end < oldReading || newReading < start) throw Error(METER_ERROR);
    return end - oldReading + newReading - start;
  }

  /** Cảnh báo so với trung bình ba kỳ gần nhất của cùng đợt thuê. */
  static alerts(context, usage) {
    if (context.rentalStatus === RENTAL_STATUS.VACANT) {
      return usedUtilities(context).filter(({ key }) => usage[`${key}Used`] > 0)
        .map(({ label }) => ({ level: 'info', text: `${label}: phòng trống nhưng vẫn có tiêu thụ` }));
    }
    if (context.rentalStatus !== RENTAL_STATUS.RENTED) return [];
    const tenancy = context.history
      .filter(bill => bill.rentalStatus === RENTAL_STATUS.RENTED && bill.rentalStart === context.rentalStart);
    return usedUtilities(context).flatMap(utility => {
      const { label } = utility;
      const field = `${utility.key}Used`;
      const history = tenancy.filter(bill => uses(bill, utility)).slice(-3);
      const average = history.length === 3 ? history.reduce((sum, bill) => sum + bill[field], 0) / 3 : 0;
      const change = average > 0 ? (usage[field] - average) / average : null;
      if (usage[field] === 0 || (change !== null && change <= -0.5)) {
        return [{ level: 'red', text: `${label}: tiêu thụ bằng 0 hoặc giảm mạnh` }];
      }
      if (change !== null && (change <= -0.3 || change >= 0.5)) {
        return [{ level: 'orange', text: `${label}: biến động ${Math.round(change * 100)}%` }];
      }
      return [];
    });
  }

  static needsReason(alerts) { return (alerts || []).some(alert => alert.level !== 'info'); }
}
