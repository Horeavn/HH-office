import { parseNonNegative, parseRent } from '../core/utils.js';
import { RentalHistory } from './RentalHistory.js';
import { PRICE_FIELDS, TariffManager } from './TariffManager.js';

const INITIAL_FIELDS = ['initialElectric', 'initialWater'];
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
      tariffs: TariffManager.forOffice(tariffs, office.id),
    }));
  }

  /**
   * Lưu văn phòng. Khi đã có hóa đơn, chỉ số ban đầu bị khóa,
   * còn thay đổi giá được ghi thành mốc giá mới theo `priceMonth`.
   */
  save(data, id = null) {
    const code = data.code.trim().toUpperCase();
    const name = data.name.trim();
    if (!code || !name) throw Error('Nhập mã và tên văn phòng.');
    const initial = readNumbers(data, INITIAL_FIELDS);
    const prices = readNumbers(data, PRICE_FIELDS);
    const rent = parseRent(data.rent);

    return this.database.write(['offices', 'bills', 'tariffs'], async tx => {
      const offices = await tx.all('offices');
      const bills = await tx.all('bills');
      const tariffs = await tx.all('tariffs');
      const old = offices.find(office => office.id === id);
      if (id && !old) throw Error('Không tìm thấy văn phòng.');
      if (offices.some(office => office.code === code && office.id !== id)) throw Error('Mã văn phòng đã tồn tại.');

      const ownBills = old ? bills.filter(bill => bill.officeId === id) : [];
      if (ownBills.length && INITIAL_FIELDS.some(field => initial[field] !== old[field])) {
        throw Error('Văn phòng đã có hóa đơn. Không thể sửa chỉ số ban đầu.');
      }
      const rentalHistory = RentalHistory.change(old,
        { status: data.rentalStatus, month: data.rentalMonth, newTenant: data.newTenant === 'on' },
        ownBills.map(bill => bill.month));
      const office = { ...old, id: old?.id || crypto.randomUUID(), code, name, ...initial, rent, rentalHistory };

      const applyAll = data.priceForAll === 'on';
      const changed = !old || !TariffManager.same(prices, TariffManager.latest(old, tariffs));
      if (!ownBills.length && !applyAll) {
        if (changed) {
          Object.assign(office, prices);
          for (const tariff of TariffManager.forOffice(tariffs, office.id)) {
            await tx.remove('tariffs', [tariff.officeId, tariff.effectiveMonth]);
          }
        }
      } else {
        if (!old) Object.assign(office, prices);
        const targets = applyAll ? [...offices.filter(item => item.id !== office.id), office] : [office];
        for (const target of targets) {
          if (TariffManager.same(prices, TariffManager.latest(target, tariffs))) continue;
          await tx.put('tariffs', TariffManager.create(target, tariffs, bills, prices, data.priceMonth));
        }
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
