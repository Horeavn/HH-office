import { parseNonNegative, parseRent } from '../core/utils.js';
import { RentalHistory } from './RentalHistory.js';
import { PRICE_FIELDS, TariffManager } from './TariffManager.js';
import { UTILITIES, uses } from './utilities.js';

const INITIAL_FIELDS = UTILITIES.map(utility => `initial${utility.name}`);
const NUMBER_ERROR = 'Chỉ số, đơn giá và phụ phí phải là số không âm.';
const readNumbers = (data, fields) => Object.fromEntries(fields.map(field => [field, parseNonNegative(data[field], NUMBER_ERROR)]));

export class OfficeManager {
  constructor(database) { this.database = database; }

  async list() {
    return (await this.database.all('offices')).sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
  }

  /** Dữ liệu để hiển thị danh mục và form sửa. */
  async overview() {
    const offices = await this.list();
    const [bills, tariffs] = await Promise.all([this.database.all('bills'), this.database.all('tariffs')]);
    return offices.map(office => ({
      office,
      billMonths: bills.filter(bill => bill.officeId === office.id).map(bill => bill.month).sort(),
      // Loại đã có chỉ số trong hóa đơn thì không sửa chỉ số ban đầu được nữa.
      locked: OfficeManager.#billed(bills.filter(bill => bill.officeId === office.id)),
      tariffs: TariffManager.forOffice(tariffs, office.id),
    }));
  }

  static #billed(bills) { return UTILITIES.filter(utility => bills.some(bill => uses(bill, utility))).map(utility => utility.name); }

  /**
   * Lưu văn phòng. Khi đã có hóa đơn, chỉ số ban đầu bị khóa,
   * còn thay đổi giá được ghi thành mốc giá mới theo `priceMonth`. Để trống `priceMonth` là không đổi giá.
   */
  save(data, id = null) {
    const code = data.code.trim().toUpperCase();
    const name = data.name.trim();
    if (!code || !name) throw Error('Nhập mã và tên văn phòng.');
    const initial = readNumbers(data, INITIAL_FIELDS);
    const prices = readNumbers(data, PRICE_FIELDS);
    const rent = parseRent(data.rent);
    const usage = Object.fromEntries(UTILITIES.map(({ name: utility }) => [`uses${utility}`, data[`uses${utility}`] === 'on']));
    if (!Object.values(usage).some(Boolean)) throw Error('Chọn ít nhất một loại: dùng điện hoặc dùng nước.');
    const priceFields = TariffManager.fieldsFor(usage);

    return this.database.write(['offices', 'bills', 'tariffs'], async tx => {
      const offices = await tx.all('offices');
      const bills = await tx.all('bills');
      let tariffs = await tx.all('tariffs');
      const old = offices.find(office => office.id === id);
      if (id && !old) throw Error('Không tìm thấy văn phòng.');
      if (offices.some(office => office.code === code && office.id !== id)) throw Error('Mã văn phòng đã tồn tại.');

      const ownBills = old ? bills.filter(bill => bill.officeId === id) : [];
      if (OfficeManager.#billed(ownBills).some(utility => initial[`initial${utility}`] !== old[`initial${utility}`])) {
        throw Error('Văn phòng đã có hóa đơn. Không thể sửa chỉ số ban đầu.');
      }
      const rentalHistory = RentalHistory.change(old,
        { status: data.rentalStatus, month: data.rentalMonth, newTenant: data.newTenant === 'on', sameTenant: data.sameTenant === 'on' },
        ownBills.map(bill => bill.month));
      const office = { ...old, id: old?.id || crypto.randomUUID(), code, name, ...initial, ...usage, rent, rentalHistory };

      // Loại vừa bật và chưa từng lập hóa đơn: giá nhập vào là giá gốc, để không kỳ nào bị tính giá 0.
      const started = UTILITIES.filter(utility => old && !uses(old, utility) && uses(office, utility)
        && !OfficeManager.#billed(ownBills).includes(utility.name));
      if (started.length) {
        const startPrices = Object.fromEntries(started.flatMap(utility => utility.prices).map(field => [field, prices[field]]));
        Object.assign(office, startPrices);
        tariffs = tariffs.map(tariff => tariff.officeId === office.id ? { ...tariff, ...startPrices } : tariff);
        for (const tariff of TariffManager.forOffice(tariffs, office.id)) await tx.put('tariffs', tariff);
      }

      const applyAll = data.priceForAll === 'on';
      const ownTariffs = TariffManager.forOffice(tariffs, office.id);
      if (!old || (!ownBills.length && !ownTariffs.length && !applyAll)) {
        Object.assign(office, prices);
      } else if (!data.priceMonth && !TariffManager.same(prices, TariffManager.latest(office, tariffs), priceFields)) {
        throw Error('Chọn tháng bắt đầu áp dụng giá mới.');
      }
      const targets = applyAll ? [...offices.filter(item => item.id !== office.id), office]
        : old && data.priceMonth && (ownBills.length || ownTariffs.length) ? [office] : [];
      for (const target of targets) {
        const fields = TariffManager.applicable(target, priceFields);
        if (!fields.length) continue;
        const { remove, add } = TariffManager.plan(target, tariffs, bills, prices, data.priceMonth, fields);
        for (const tariff of remove) await tx.remove('tariffs', [tariff.officeId, tariff.effectiveMonth]);
        for (const tariff of add) await tx.put('tariffs', tariff);
      }

      if (old && (old.name !== name || old.code !== code)) {
        // Giữ tên tại thời điểm lập cho hóa đơn tạo bởi phiên bản cũ.
        for (const bill of ownBills.filter(item => !item.officeName)) {
          await tx.put('bills', { ...bill, officeCode: old.code, officeName: old.name });
        }
      }
      await tx.put('offices', office);
      return office;
    });
  }
}
