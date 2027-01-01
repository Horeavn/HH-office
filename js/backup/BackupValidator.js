import { isDateKey, isMonth } from '../core/utils.js';
import { BillingManager, VOID_PREFIX } from '../domain/BillingManager.js';
import { ConsumptionManager } from '../domain/ConsumptionManager.js';
import { paidAmount } from '../domain/payments.js';
import { RENTAL_STATUS } from '../domain/RentalHistory.js';
import { PRICE_FIELDS } from '../domain/TariffManager.js';
import { UTILITIES, uses } from '../domain/utilities.js';

export const BACKUP_FORMAT = 'HUYEN_HUNG_BACKUP';
export const BACKUP_VERSION = 1;
export const BACKUP_STORES = Object.freeze(['offices', 'bills', 'settings', 'tariffs']);

const AMOUNTS = ['electricBase', 'surcharge', 'electricTotal', 'waterTotal', 'total'];
const BILL_NUMBERS = ['oldElectric', 'oldWater', 'newElectric', 'newWater', 'electricUsed', 'waterUsed', ...PRICE_FIELDS, ...AMOUNTS];

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string' && value.trim().length > 0;
const isAmount = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isRent = value => value === undefined || (Number.isSafeInteger(value) && value >= 0);
const isOptional = (value, check) => value === undefined || value === null || check(value);
const isUnique = (items, key) => new Set(items.map(item => JSON.stringify(key(item)))).size === items.length;
const isNear = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
const isFlag = value => typeof value === 'boolean';
const isString = value => typeof value === 'string';

function check(condition, detail) {
  if (!condition) throw Error(`File sao lưu không hợp lệ hoặc không tương thích (${detail}).`);
}

function isRentalEntry(entry) {
  return isObject(entry) && isMonth(entry.month) && [RENTAL_STATUS.RENTED, RENTAL_STATUS.VACANT].includes(entry.status);
}

function isPayment(payment) {
  return isObject(payment) && isText(payment.id) && Number.isSafeInteger(payment.amount) && payment.amount > 0
    && isOptional(payment.date, isDateKey);
}

/** Tổng các lần trả không được vượt hóa đơn; file từ phiên bản cũ không có danh sách này. */
function checkPayments(bill, label) {
  const { payments } = bill;
  if (payments === undefined) return;
  check(Array.isArray(payments) && payments.every(isPayment) && isUnique(payments, payment => payment.id), label);
  check(paidAmount(bill) <= bill.total, label);
}

function checkOffice(office) {
  const label = `văn phòng ${isText(office.code) ? office.code : '?'}`;
  check(isText(office.id) && isText(office.code) && isText(office.name), label);
  check(['initialElectric', 'initialWater', ...PRICE_FIELDS].every(key => isAmount(office[key])) && isRent(office.rent), label);
  check(UTILITIES.every(({ name }) => isOptional(office[`uses${name}`], isFlag)), label);
  check(isOptional(office.rentalHistory, value => Array.isArray(value) && value.every(isRentalEntry)), `${label}, lịch sử thuê`);
}

function checkBill(bill) {
  const label = `hóa đơn ${isText(bill.month) ? bill.month : '?'}`;
  check(isMonth(bill.month) && BILL_NUMBERS.every(key => isAmount(bill[key])) && isRent(bill.rent), label);
  check(typeof bill.paid === 'boolean' && isOptional(bill.paidDate, isDateKey), `${label}, thanh toán`);
  checkPayments(bill, `${label}, thanh toán`);
  check(['reason', 'officeCode', 'officeName', 'rentalStatus', 'rentalStart'].every(key => isOptional(bill[key], isString)), label);
  check(isOptional(bill.chargeable, isFlag), label);
  check(UTILITIES.every(utility => isOptional(bill[`uses${utility.name}`], isFlag)
    && (uses(bill, utility) || bill[`${utility.key}Used`] === 0)), `${label}, loại sử dụng`);
  check(isOptional(bill.alerts, value => Array.isArray(value) && value.every(alert => isObject(alert) && isText(alert.text))), `${label}, cảnh báo`);
  check(isOptional(bill.meters, value => isObject(value)
    && [value.electric, value.water].every(meter => isOptional(meter, isObject))), `${label}, thay đồng hồ`);

  let electricUsed;
  let waterUsed;
  try {
    electricUsed = ConsumptionManager.used(bill.oldElectric, bill.newElectric, bill.meters?.electric);
    waterUsed = ConsumptionManager.used(bill.oldWater, bill.newWater, bill.meters?.water);
  } catch { check(false, `${label}, chỉ số`); }
  check(isNear(electricUsed, bill.electricUsed, 1e-6) && isNear(waterUsed, bill.waterUsed, 1e-6), `${label}, lượng tiêu thụ`);
  const expected = BillingManager.amounts({ ...bill, rent: bill.rent ?? 0 });
  // Dung sai 1 đồng cho làm tròn; các phép cộng phải khớp tuyệt đối.
  check(['electricBase', 'surcharge', 'waterTotal'].every(key => isNear(expected[key], bill[key], 1)), `${label}, số tiền`);
  check(bill.electricTotal === bill.electricBase + bill.surcharge
    && bill.total === bill.electricTotal + bill.waterTotal + (bill.rent ?? 0), `${label}, tổng tiền`);
}

function checkSetting(setting) {
  check(isText(setting.key), 'cài đặt');
  if (!setting.key.startsWith(VOID_PREFIX)) return;
  const { value } = setting;
  check(isObject(value) && isText(value.voidedAt) && isText(value.reason) && isObject(value.bill)
    && isMonth(value.bill.month) && isAmount(value.bill.total), 'nhật ký hủy hóa đơn');
}

/** Kiểm tra toàn bộ file sao lưu trước khi cho phép thay dữ liệu. */
export function validateBackup(backup) {
  check(isObject(backup) && backup.format === BACKUP_FORMAT && backup.version === BACKUP_VERSION, 'định dạng');
  check(Number.isFinite(Date.parse(backup.createdAt)) && isObject(backup.data), 'thông tin chung');
  const { data } = backup;
  for (const store of BACKUP_STORES) check(Array.isArray(data[store]) && data[store].every(isObject), store);
  const { offices, bills, settings, tariffs } = data;

  offices.forEach(checkOffice);
  check(isUnique(offices, office => office.id) && isUnique(offices, office => office.code), 'văn phòng trùng');
  const ids = new Set(offices.map(office => office.id));
  bills.forEach(bill => { check(ids.has(bill.officeId), 'hóa đơn không có văn phòng'); checkBill(bill); });
  check(isUnique(bills, bill => [bill.officeId, bill.month]), 'hóa đơn trùng');
  settings.forEach(checkSetting);
  check(isUnique(settings, setting => setting.key), 'cài đặt trùng');
  check(tariffs.every(tariff => ids.has(tariff.officeId) && isMonth(tariff.effectiveMonth)
    && PRICE_FIELDS.every(field => isAmount(tariff[field]))), 'bảng giá');
  check(isUnique(tariffs, tariff => [tariff.officeId, tariff.effectiveMonth]), 'bảng giá trùng');
  return backup;
}
