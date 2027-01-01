import { addMonths, isMonth, parseNonNegative, parseRent, toMonthKey } from '../core/utils.js';
import { ConsumptionManager } from './ConsumptionManager.js';
import { RENTAL_STATUS, RentalHistory } from './RentalHistory.js';
import { paidAmount } from './payments.js';
import { TariffManager } from './TariffManager.js';
import { UTILITIES, uses } from './utilities.js';

const STORES = ['offices', 'bills', 'tariffs'];
export const VOID_PREFIX = 'voidedBill:';

export class BillingManager {
  constructor(database) { this.database = database; }

  context(officeId, month) { return this.database.read(STORES, tx => this.#context(tx, officeId, month)); }

  async #context(tx, officeId, month) {
    if (!isMonth(month)) throw Error('Chọn tháng hợp lệ.');
    const office = (await tx.all('offices')).find(item => item.id === officeId);
    if (!office) throw Error('Chọn văn phòng.');
    const bills = (await tx.all('bills')).filter(bill => bill.officeId === officeId)
      .sort((a, b) => a.month.localeCompare(b.month));
    const existing = bills.find(bill => bill.month === month);
    const previous = bills.filter(bill => bill.month < month).at(-1);
    if (!existing) this.#checkSequence(bills, previous, month);

    const rental = RentalHistory.at(office, month);
    const vacant = rental.status === RENTAL_STATUS.VACANT;
    // Kỳ không dùng thì bỏ qua, nên dùng lại sau này vẫn nối đúng chỉ số cuối cùng.
    const [oldElectric, oldWater] = UTILITIES.map(utility => bills.filter(bill => bill.month < month && uses(bill, utility))
      .at(-1)?.[`new${utility.name}`] ?? office[`initial${utility.name}`]);
    const source = existing || {
      ...TariffManager.at(office, await tx.all('tariffs'), month),
      oldElectric,
      oldWater,
      usesElectric: office.usesElectric,
      usesWater: office.usesWater,
      rent: vacant ? 0 : office.rent,
      rentalStatus: rental.status,
      rentalStart: rental.month,
      chargeable: !vacant,
      officeCode: office.code,
      officeName: office.name,
    };
    return {
      officeId, month,
      officeCode: source.officeCode ?? office.code,
      officeName: source.officeName ?? office.name,
      rentalStatus: source.rentalStatus ?? RENTAL_STATUS.UNKNOWN,
      rentalStart: source.rentalStart ?? '',
      chargeable: source.chargeable !== false,
      usesElectric: source.usesElectric !== false,
      usesWater: source.usesWater !== false,
      rent: source.rent ?? 0,
      oldElectric: source.oldElectric,
      oldWater: source.oldWater,
      electricPrice: source.electricPrice,
      waterPrice: source.waterPrice,
      electricSurcharge: source.electricSurcharge,
      history: bills.filter(bill => bill.month < month),
      existing,
      canVoid: !!existing && bills.at(-1) === existing && paidAmount(existing) === 0,
    };
  }

  #checkSequence(bills, previous, month) {
    if (bills.some(bill => bill.month > month)) throw Error('Không thể chèn kỳ trước hóa đơn đã lưu. Nếu kỳ mới nhất bị nhập nhầm, hãy mở kỳ đó và hủy hóa đơn.');
    if (previous) {
      const next = addMonths(previous.month, 1);
      if (month !== next) throw Error(`Nhập kỳ kế tiếp: ${next}`);
    }
    if (month > addMonths(toMonthKey(), 1)) throw Error('Kỳ tháng quá xa so với hiện tại. Kiểm tra lại tháng và năm.');
  }

  /** Tính hóa đơn, không ghi dữ liệu. Phòng trống chỉ ghi chỉ số, không phát sinh tiền. */
  calculate(context, { electric, water, rent = context.rent, meters = {}, reason = '' }) {
    const changes = {};
    const read = (utility, value) => {
      const old = context[`old${utility.name}`];
      if (!uses(context, utility)) return [old, 0];
      const reading = parseNonNegative(value, `Nhập chỉ số ${utility.label.toLowerCase()} mới, là số không âm.`);
      if (meters[utility.key]) changes[utility.key] = meters[utility.key];
      return [reading, ConsumptionManager.used(old, reading, meters[utility.key])];
    };
    const [newElectric, electricUsed] = read(UTILITIES[0], electric);
    const [newWater, waterUsed] = read(UTILITIES[1], water);
    const amounts = BillingManager.amounts({ ...context, electricUsed, waterUsed, rent: context.chargeable ? parseRent(rent) : 0 });
    if (!Number.isSafeInteger(amounts.total)) throw Error('Số tiền vượt giới hạn.');
    const { existing, history, canVoid, ...fields } = context;
    return {
      ...fields, meters: changes, newElectric, newWater, electricUsed, waterUsed, ...amounts,
      alerts: ConsumptionManager.alerts(context, { electricUsed, waterUsed }),
      reason: String(reason).trim(), payments: [], paid: false, paidDate: null, createdAt: new Date().toISOString(),
    };
  }

  static amounts({ electricUsed, waterUsed, electricPrice, waterPrice, electricSurcharge, rent, chargeable }) {
    const rate = chargeable === false ? 0 : 1;
    const electricBase = Math.round(electricUsed * electricPrice) * rate;
    const surcharge = Math.round(electricUsed * electricPrice * electricSurcharge / 100) * rate;
    const waterTotal = Math.round(waterUsed * waterPrice) * rate;
    const electricTotal = electricBase + surcharge;
    return { rent, electricBase, surcharge, electricTotal, waterTotal, total: electricTotal + waterTotal + rent };
  }

  save(officeId, month, input) {
    return this.database.write(STORES, async tx => {
      const context = await this.#context(tx, officeId, month);
      if (context.existing) throw Error('Kỳ này đã có hóa đơn.');
      const bill = this.calculate(context, input);
      if (ConsumptionManager.needsReason(bill.alerts) && !bill.reason) {
        throw Error('Nhập lý do bất thường hoặc ghi "chưa kiểm tra".');
      }
      await tx.add('bills', bill);
      return bill;
    });
  }

  /** Hủy hóa đơn mới nhất, chưa thanh toán. Bản gốc được giữ trong nhật ký. */
  voidBill(officeId, month, reason) {
    const note = String(reason ?? '').trim();
    if (!note) throw Error('Nhập lý do hủy hóa đơn.');
    return this.database.write([...STORES, 'settings'], async tx => {
      const { existing, canVoid, officeCode } = await this.#context(tx, officeId, month);
      if (!existing) throw Error('Không tìm thấy hóa đơn.');
      if (!canVoid) throw Error('Chỉ hủy được hóa đơn mới nhất và chưa thanh toán. Nếu đã ghi nhận tiền, hãy hủy lần trả trước.');
      const voidedAt = new Date().toISOString();
      await tx.add('settings', {
        key: `${VOID_PREFIX}${voidedAt}:${crypto.randomUUID()}`,
        value: { voidedAt, reason: note, officeCode, bill: existing },
      });
      await tx.remove('bills', [officeId, month]);
      return existing;
    });
  }

  async voidedBills() {
    return (await this.database.all('settings')).filter(item => item.key.startsWith(VOID_PREFIX))
      .map(item => item.value).sort((a, b) => b.voidedAt.localeCompare(a.voidedAt));
  }
}
