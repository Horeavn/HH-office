import { equal, fails, ok, test } from './harness.js';
import { FORM, setup } from './fixtures.js';
import { DatabaseManager } from '../js/core/DatabaseManager.js';
import { addMonths, formatQuantity, toMonthKey } from '../js/core/utils.js';
import { BillingManager } from '../js/domain/BillingManager.js';
import { ConsumptionManager } from '../js/domain/ConsumptionManager.js';
import { RentalHistory } from '../js/domain/RentalHistory.js';
import { formatMoneyText, parseMoneyText, readMoney, showMoney } from '../js/ui/money.js';
import { parseQuantityText, readQuantity, showQuantity } from '../js/ui/quantity.js';

const reading = (electric, water, more = {}) => ({ electric: String(electric), water: String(water), ...more });

test('Cộng tháng qua năm', () => {
  equal([addMonths('2026-12', 1), addMonths('2026-01', -1), addMonths('2026-05', 0)], ['2027-01', '2025-12', '2026-05']);
});

test('Đọc số tiền viết kiểu Việt Nam', () => {
  const cases = { '3.500': 3500, '3500': 3500, '5.000.000': 5000000, '3,5': 3.5, '3.333,25': 3333.25, '3,500': 3500, '5,000,000': 5000000, '500.000 đ': 500000, '0': 0 };
  for (const [input, expected] of Object.entries(cases)) equal(parseMoneyText(input), expected, input);
  ok(Number.isNaN(parseMoneyText('')) && Number.isNaN(parseMoneyText('abc')), 'ô trống');
  equal(['35000', '3.5000', '12,', '12,5', ''].map(formatMoneyText), ['35.000', '35.000', '12,', '12,5', '']);
  const input = document.createElement('input');
  showMoney(input, 3333.333);
  equal([input.value, readMoney(input)], ['3.333,333', '3333.333'], 'giữ phần lẻ của dữ liệu cũ');
});

test('Đọc chỉ số viết kiểu Việt Nam', () => {
  const cases = { '1500': 1500, '1.500': 1500, '1.234.567,8': 1234567.8, '150,7': 150.7, '150.7': 150.7, '1500.5': 1500.5, '12,345': 12.345, '0.125': 0.125, '0': 0, ' 7 ': 7, '12,': 12 };
  for (const [input, expected] of Object.entries(cases)) equal(parseQuantityText(input), expected, input);
  for (const input of ['', '-5', 'abc', '1e5', '1,500.5', '1.50.000', ',5', '1,2,3']) ok(Number.isNaN(parseQuantityText(input)), input);
  const input = document.createElement('input');
  equal(readQuantity(input), '');
  for (const value of [0, 150.7, 12.345, 0.001, 1234567.891, 99999.999]) {
    showQuantity(input, value);
    equal(readQuantity(input), String(value), 'mở rồi lưu không đổi số');
  }
  equal([1500, 150.7, 0.1 + 0.2].map(formatQuantity), ['1.500', '150,7', '0,3']);
});

test('Tính tiền hóa đơn chuẩn', async () => {
  const { offices, billing } = setup();
  const office = await offices.save({ ...FORM, code: 'a1' });
  const bill = await billing.save(office.id, '2026-01', reading(150, 15));
  equal([bill.electricBase, bill.surcharge, bill.waterTotal, bill.rent, bill.total], [150000, 15000, 50000, 5000000, 5215000]);
  equal([bill.officeCode, bill.officeName], ['A1', 'Khách A']);
});

test('Chặn trùng kỳ, cách kỳ, chỉ số lùi và kỳ quá xa', async () => {
  const { offices, billing } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  await fails(() => billing.save(office.id, '2099-01', reading(150, 15)), /quá xa/);
  await billing.save(office.id, '2026-01', reading(150, 15));
  await fails(() => billing.save(office.id, '2026-01', reading(160, 16)), /đã có hóa đơn/);
  await fails(() => billing.save(office.id, '2026-03', reading(160, 16)), /2026-02/);
  await fails(() => billing.save(office.id, '2026-02', reading(140, 16)), /nhỏ hơn/);
  await fails(() => billing.save(office.id, '2026-02', reading('', 16)), /Nhập chỉ số điện/);
  const next = addMonths(toMonthKey(), 1);
  const other = await offices.save({ ...FORM, code: 'B' });
  equal((await billing.save(other.id, next, reading(150, 15))).month, next);
});

test('H1: hủy hóa đơn mới nhất rồi nhập lại, có nhật ký', async () => {
  const { offices, billing, payment } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  await billing.save(office.id, '2026-01', reading(150, 15));
  await billing.save(office.id, '2026-02', reading(1500, 20));
  await fails(() => billing.voidBill(office.id, '2026-01', 'x'), /mới nhất/);
  await fails(() => billing.voidBill(office.id, '2026-02', ' '), /lý do/);
  const { payments } = await payment.pay(office.id, '2026-02', { amount: 1000, date: '2026-02-10' });
  await fails(() => billing.voidBill(office.id, '2026-02', 'sai số'), /chưa thanh toán/);
  await payment.cancel(office.id, '2026-02', payments[0].id);
  await billing.voidBill(office.id, '2026-02', 'sai số');
  equal((await billing.save(office.id, '2026-02', reading(200, 20))).electricUsed, 50);
  const [log] = await billing.voidedBills();
  equal([log.reason, log.bill.newElectric], ['sai số', 1500]);
});

test('H2: đổi giá nhiều lần, hóa đơn cũ giữ giá cũ', async () => {
  const { offices, billing } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  const change = more => offices.save({ ...FORM, code: 'A', ...more }, office.id);
  await billing.save(office.id, '2026-01', reading(150, 15));
  await fails(() => change({ electricPrice: '3500', priceMonth: '2026-01' }), /sau kỳ đã lập/);
  await change({ electricPrice: '3500', priceMonth: '2026-03' });
  await change({ electricPrice: '4000', waterPrice: '12000', priceMonth: '2026-04' });
  await fails(() => change({ electricPrice: '5000', waterPrice: '12000' }), /Chọn tháng/);
  await change({ name: 'Chỉ đổi tên', electricPrice: '4000', waterPrice: '12000' });
  const prices = [];
  for (const [month, electric] of [['2026-02', 200], ['2026-03', 250], ['2026-04', 300]]) {
    const bill = await billing.save(office.id, month, reading(electric, electric / 10));
    prices.push([bill.electricPrice, bill.waterPrice]);
  }
  equal(prices, [[3000, 10000], [3500, 10000], [4000, 12000]]);
  equal((await billing.context(office.id, '2026-01')).electricPrice, 3000);
  await fails(() => offices.save({ ...FORM, code: 'A', electricPrice: '4000', waterPrice: '12000', initialElectric: '1' }, office.id), /chỉ số ban đầu/);
});

test('H2: áp dụng giá mới cho tất cả; một nơi lỗi thì không nơi nào đổi', async () => {
  const { database, offices, billing } = setup();
  const a = await offices.save({ ...FORM, code: 'A' });
  const b = await offices.save({ ...FORM, code: 'B' });
  await billing.save(b.id, '2026-01', reading(150, 15));
  const all = { ...FORM, code: 'A', electricPrice: '3500', priceForAll: 'on' };
  await fails(() => offices.save({ ...all, priceMonth: '2026-01' }, a.id), /B: /);
  equal((await database.all('tariffs')).length, 0);
  await offices.save({ ...all, priceMonth: '2026-02' }, a.id);
  equal([(await billing.context(a.id, '2026-02')).electricPrice, (await billing.context(b.id, '2026-02')).electricPrice], [3500, 3500]);
  equal((await billing.context(a.id, '2026-01')).electricPrice, 3000);
});

test('Chưa có hóa đơn thì sửa giá gốc trực tiếp', async () => {
  const { database, offices, billing } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  await offices.save({ ...FORM, code: 'A', electricPrice: '3500' }, office.id);
  equal([(await billing.context(office.id, '2026-01')).electricPrice, (await database.all('tariffs')).length], [3500, 0]);
});

test('H3, M6: khách mới không gánh nợ và không đổi tên hóa đơn khách cũ', async () => {
  const { offices, billing, report } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  await billing.save(office.id, '2026-01', reading(150, 15));
  await offices.save({ ...FORM, code: 'A', name: 'Khách B', rentalMonth: '2026-02', newTenant: 'on' }, office.id);
  await billing.save(office.id, '2026-02', reading(200, 20));
  const february = await report.monthly('2026-02');
  const [row] = february.rows;
  equal(row.debts.map(bill => bill.month), ['2026-02']);
  equal(row.formerDebts.map(bill => [bill.month, bill.officeName]), [['2026-01', 'Khách A']]);
  equal([february.prior, february.former, february.debt], [5215000, 5215000, 10430000]);
});

test('Cùng một khách thì nợ kỳ trước vẫn cộng dồn', async () => {
  const { offices, billing, report } = setup();
  // Văn phòng cũ chưa khai báo trạng thái, sau mới khai "Đang cho thuê".
  const office = await offices.save({ ...FORM, code: 'A', rentalStatus: 'UNKNOWN' });
  await billing.save(office.id, '2026-01', reading(150, 15));
  await offices.save({ ...FORM, code: 'A', rentalMonth: '2026-02' }, office.id);
  await billing.save(office.id, '2026-02', reading(200, 20));
  equal((await report.monthly('2026-02')).rows[0].debts.length, 2);
});

test('M6: hóa đơn từ phiên bản cũ giữ tên khi đổi tên văn phòng', async () => {
  const { database, offices, billing } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  const { officeName, officeCode, ...legacy } = await billing.save(office.id, '2026-01', reading(150, 15));
  await database.write(['bills'], tx => tx.put('bills', legacy));
  await offices.save({ ...FORM, code: 'A', name: 'Tên mới' }, office.id);
  equal((await database.all('bills'))[0].officeName, 'Khách A');
});

test('H4, L3: phòng trống chỉ ghi chỉ số, có cảnh báo tiêu thụ', async () => {
  const { offices, billing, report, payment } = setup();
  const office = await offices.save({ ...FORM, code: 'V', rentalStatus: 'VACANT' });
  const bill = await billing.save(office.id, '2026-01', reading(600, 15, { rent: '5000000' }));
  equal([bill.total, bill.rent, bill.electricUsed, bill.alerts.length], [0, 0, 500, 2]);
  equal((await report.monthly('2026-01')).debt, 0);
  await fails(() => payment.pay(office.id, '2026-01', { date: '2026-01-05' }), /phòng trống/);
});

test('L1: trạng thái thuê không bị bỏ qua âm thầm', () => {
  const office = { rentalHistory: [{ month: '2026-01', status: 'RENTED' }] };
  const change = (input, bills = []) => RentalHistory.change(office, input, bills);
  let message = '';
  try { change({ status: 'UNKNOWN' }); } catch (error) { message = error.message; }
  ok(/không thể đổi/.test(message), 'phải báo lỗi UNKNOWN');
  equal(change({ status: 'RENTED', month: '2026-03' }), [{ month: '2026-03', status: 'RENTED' }]);
  equal(change({ status: 'VACANT', month: '2026-03' }, ['2026-02']).length, 2);
  const mistaken = { rentalHistory: [...office.rentalHistory, { month: '2026-03', status: 'VACANT' }] };
  equal(RentalHistory.change(mistaken, { status: 'RENTED', month: '2026-03', sameTenant: true }, []), office.rentalHistory);
});

test('Kiểm toán H-1: mốc giá nhập nhầm tháng kéo sớm lại và hủy được', async () => {
  const { database, offices, billing } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  await billing.save(office.id, '2026-01', reading(150, 15));
  const change = more => offices.save({ ...FORM, code: 'A', ...more }, office.id);
  await fails(() => change({ electricPrice: '3500', priceMonth: '2072-01' }), /quá xa/);
  await change({ electricPrice: '3500', priceMonth: '2026-10' });
  await change({ electricPrice: '3500', priceMonth: '2026-02' });
  equal((await billing.context(office.id, '2026-02')).electricPrice, 3500);
  equal((await database.all('tariffs')).map(item => item.effectiveMonth), ['2026-02']);
  await change({ electricPrice: '3000', priceMonth: '2026-02' });
  equal([(await database.all('tariffs')).length, (await billing.context(office.id, '2026-02')).electricPrice], [0, 3000]);
});

test('Kiểm toán H-2: áp dụng cho tất cả không bỏ sót nơi đã có mốc tương lai', async () => {
  const { offices, billing } = setup();
  const a = await offices.save({ ...FORM, code: 'A' });
  const b = await offices.save({ ...FORM, code: 'B' });
  await billing.save(b.id, '2026-01', reading(150, 15));
  await offices.save({ ...FORM, code: 'B', electricPrice: '3500', priceMonth: '2026-04' }, b.id);
  await offices.save({ ...FORM, code: 'A', electricPrice: '3500', priceMonth: '2026-02', priceForAll: 'on' }, a.id);
  equal((await billing.context(b.id, '2026-02')).electricPrice, 3500);
});

test('Kiểm toán L-1: văn phòng chưa có hóa đơn không mất mốc giá tương lai', async () => {
  const { database, offices } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  await offices.save({ ...FORM, code: 'A', electricPrice: '3500', priceMonth: '2026-04', priceForAll: 'on' }, office.id);
  await fails(() => offices.save({ ...FORM, code: 'A', electricPrice: '3200' }, office.id), /Chọn tháng/);
  equal((await database.all('tariffs')).length, 1);
});

test('Kiểm toán M-2: từ trống sang cho thuê mặc định là khách mới', () => {
  const office = { rentalHistory: [{ month: '2026-01', status: 'RENTED' }, { month: '2026-03', status: 'VACANT' }] };
  const key = (input, month) => RentalHistory.tenancyKey({ rentalHistory: RentalHistory.change(office, input, []) }, month);
  equal(key({ status: 'RENTED', month: '2026-03' }, '2026-03'), 'tenant:2026-03');
  equal(key({ status: 'RENTED', month: '2026-05' }, '2026-05'), 'tenant:2026-05');
  equal(key({ status: 'RENTED', month: '2026-05', sameTenant: true }, '2026-05'), 'tenant:');
});

test('N-1: khách mới đổi nhầm sang trống rồi đổi lại không bị gộp với khách trước', () => {
  const start = { rentalHistory: [{ month: '2026-01', status: 'RENTED' }, { month: '2026-03', status: 'RENTED', newTenant: true }] };
  const vacant = { rentalHistory: RentalHistory.change(start, { status: 'VACANT', month: '2026-03' }, ['2026-02']) };
  for (const month of ['2026-03', '2026-05']) {
    const rentalHistory = RentalHistory.change(vacant, { status: 'RENTED', month, sameTenant: true }, ['2026-02']);
    equal(RentalHistory.tenancyKey({ rentalHistory }, month), `tenant:${month}`);
  }
});

test('Chỉ dùng điện: không cần chỉ số nước, không tính tiền và không cảnh báo nước', async () => {
  const { offices, billing } = setup();
  const office = await offices.save({ ...FORM, code: 'A', usesWater: undefined, initialWater: '0', waterPrice: '0' });
  const bill = await billing.save(office.id, '2026-01', reading(150, ''));
  equal([bill.waterUsed, bill.waterTotal, bill.total, bill.alerts], [0, 0, 5165000, []]);
  await fails(() => billing.save(office.id, '2026-02', reading('', '')), /chỉ số điện/);
});

test('Chỉ dùng nước', async () => {
  const { offices, billing } = setup();
  const office = await offices.save({ ...FORM, code: 'A', usesElectric: undefined });
  const bill = await billing.save(office.id, '2026-01', reading('', 15));
  equal([bill.electricTotal, bill.waterTotal, bill.total], [0, 50000, 5050000]);
  await fails(() => offices.save({ ...FORM, code: 'B', usesElectric: undefined, usesWater: undefined }), /ít nhất một/);
});

test('Bật nước sau này: nhập được chỉ số ban đầu thật; tắt rồi bật lại nối đúng chỉ số', async () => {
  const { offices, billing } = setup();
  const off = { ...FORM, code: 'A', usesWater: undefined, initialWater: '0', waterPrice: '0' };
  const on = { ...FORM, code: 'A', initialWater: '500', waterPrice: '10000' };
  const office = await offices.save(off);
  await billing.save(office.id, '2026-01', reading(150, ''));
  await offices.save({ ...on, priceMonth: '2026-02' }, office.id);
  const second = await billing.save(office.id, '2026-02', reading(200, 505));
  equal([second.oldWater, second.waterTotal], [500, 50000]);
  await fails(() => offices.save({ ...on, initialWater: '1' }, office.id), /chỉ số ban đầu/);
  await offices.save({ ...on, usesWater: undefined }, office.id);
  await billing.save(office.id, '2026-03', reading(250, ''));
  await offices.save(on, office.id);
  equal((await billing.context(office.id, '2026-04')).oldWater, 505);
});

test('Kiểm toán V1.3.0 H-1: bật nước sau này thì mọi kỳ chưa lập đều có giá nước', async () => {
  const { offices, billing } = setup();
  const off = { ...FORM, code: 'A', usesWater: undefined, initialWater: '0', waterPrice: '0' };
  const office = await offices.save(off);
  await billing.save(office.id, '2026-01', reading(150, ''));
  await offices.save({ ...off, electricPrice: '3500', priceMonth: '2026-06' }, office.id);
  const on = { ...FORM, code: 'A', electricPrice: '3500', initialWater: '500', waterPrice: '10000' };
  await offices.save(on, office.id);
  const second = await billing.save(office.id, '2026-02', reading(200, 505));
  equal([second.electricPrice, second.waterTotal], [3000, 50000]);
  await offices.save({ ...on, waterPrice: '12000', priceMonth: '2026-08' }, office.id);
  equal((await billing.context(office.id, '2026-03')).waterPrice, 10000);
});

test('Kiểm toán V1.3.0 M-1: nơi không dùng điện không chặn đổi giá điện cho tất cả', async () => {
  const { database, offices, billing } = setup();
  const a = await offices.save({ ...FORM, code: 'A', usesWater: undefined });
  const b = await offices.save({ ...FORM, code: 'B', usesElectric: undefined });
  for (const [month, water] of [['2026-01', 15], ['2026-02', 20]]) await billing.save(b.id, month, reading('', water));
  await offices.save({ ...FORM, code: 'A', usesWater: undefined, electricPrice: '3500', priceForAll: 'on', priceMonth: '2026-02' }, a.id);
  equal((await billing.context(a.id, '2026-02')).electricPrice, 3500);
  const saved = (await database.all('tariffs')).find(item => item.officeId === b.id);
  equal([saved.effectiveMonth, saved.electricPrice, saved.waterPrice], ['2026-03', 3500, 10000], 'B nhận giá từ kỳ kế tiếp');
});

test('N-3: nơi tạm tắt điện vẫn nhận giá mới và dùng đúng khi bật lại', async () => {
  const { offices, billing } = setup();
  const a = await offices.save({ ...FORM, code: 'A' });
  const b = await offices.save({ ...FORM, code: 'B' });
  await billing.save(b.id, '2026-01', reading(150, 15));
  await offices.save({ ...FORM, code: 'B', usesElectric: undefined }, b.id);
  await billing.save(b.id, '2026-02', reading('', 20));
  await offices.save({ ...FORM, code: 'A', electricPrice: '3500', priceForAll: 'on', priceMonth: '2026-03' }, a.id);
  await offices.save({ ...FORM, code: 'B', electricPrice: '3500' }, b.id);
  equal((await billing.save(b.id, '2026-03', reading(200, 25))).electricBase, 175000);
});

test('N-4: tắt rồi bật lại loại chưa lập hóa đơn giữ nguyên lịch giá', async () => {
  const { offices, billing } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  const save = more => offices.save({ ...FORM, code: 'A', waterPrice: '12000', ...more }, office.id);
  await save({ priceForAll: 'on', priceMonth: '2026-06' });
  await save({ usesWater: undefined });
  await save({});
  const water = async month => (await billing.context(office.id, month)).waterPrice;
  equal([await water('2026-01'), await water('2026-06')], [10000, 12000]);
  await save({ usesWater: undefined });
  await save({ waterPrice: '11000' });
  equal([await water('2026-01'), await water('2026-06')], [11000, 11000], 'nhập giá khác thì dùng giá đó');
});

test('N-3, N-4: nơi chưa từng dùng nhận giá chung rồi mới bật thì không có kỳ giá 0', async () => {
  const { offices, billing } = setup();
  const a = await offices.save({ ...FORM, code: 'A' });
  const off = { ...FORM, code: 'B', usesElectric: undefined, electricPrice: '0', electricSurcharge: '0', initialElectric: '0' };
  const b = await offices.save(off);
  await billing.save(b.id, '2026-01', reading('', 15));
  await offices.save({ ...FORM, code: 'A', electricPrice: '3500', priceForAll: 'on', priceMonth: '2026-04' }, a.id);
  await offices.save({ ...FORM, code: 'B', electricPrice: '3500' }, b.id);
  const bill = await billing.save(b.id, '2026-02', reading(150, 20));
  equal([bill.electricPrice, bill.electricSurcharge, bill.electricTotal], [3500, 10, 192500]);
});

test('Áp dụng giá cho tất cả từ nơi chỉ dùng điện không làm đổi giá nước nơi khác', async () => {
  const { offices, billing } = setup();
  const a = await offices.save({ ...FORM, code: 'A', usesWater: undefined, waterPrice: '0' });
  const b = await offices.save({ ...FORM, code: 'B' });
  await billing.save(b.id, '2026-01', reading(150, 15));
  await offices.save({ ...FORM, code: 'B', waterPrice: '12000', priceMonth: '2026-04' }, b.id);
  await offices.save({ ...FORM, code: 'A', usesWater: undefined, waterPrice: '0', electricPrice: '3500', priceForAll: 'on', priceMonth: '2026-02' }, a.id);
  const at = async month => { const c = await billing.context(b.id, month); return [c.electricPrice, c.waterPrice]; };
  equal(await at('2026-02'), [3500, 10000]);
  await billing.save(b.id, '2026-02', reading(200, 20));
  await billing.save(b.id, '2026-03', reading(250, 25));
  equal(await at('2026-04'), [3500, 12000]);
});

test('Thay đồng hồ', async () => {
  equal(ConsumptionManager.used(100, 20, { end: '130', start: '0' }), 50);
  await fails(() => ConsumptionManager.used(100, 20, { end: '90', start: '0' }), /thay đồng hồ/);
  await fails(() => ConsumptionManager.used(100, 20, { end: '', start: '0' }), /thay đồng hồ/);
});

test('Biến động bất thường phải có lý do', async () => {
  const { offices, billing } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  for (const [month, electric, water] of [['2026-01', 200, 20], ['2026-02', 300, 30], ['2026-03', 400, 40]]) {
    await billing.save(office.id, month, reading(electric, water));
  }
  await fails(() => billing.save(office.id, '2026-04', reading(600, 50)), /lý do/);
  equal((await billing.save(office.id, '2026-04', reading(600, 50, { reason: 'máy lạnh mới' }))).alerts[0].level, 'orange');
});

test('L4: ngày thanh toán phải phù hợp với kỳ', async () => {
  const { offices, billing, payment } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  await billing.save(office.id, '2026-02', reading(150, 15));
  for (const date of ['2020-01-01', '2999-01-01', '2026-02-30', null]) {
    await fails(() => payment.pay(office.id, '2026-02', { date }), /không hợp lệ/);
  }
  equal((await payment.pay(office.id, '2026-02', { date: '2026-01-28' })).paidDate, '2026-01-28');
});

test('Thanh toán một phần: nhiều lần trả, công nợ và hủy một lần', async () => {
  const { offices, billing, payment, report } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  await billing.save(office.id, '2026-01', reading(150, 15));
  await billing.save(office.id, '2026-02', reading(200, 20));
  const pay = (amount, date) => payment.pay(office.id, '2026-01', { amount, date });
  for (const amount of ['0', '-5', '1.5', '', 'x']) await fails(() => pay(amount, '2026-01-10'), /lớn hơn 0/);
  await fails(() => pay(5215001, '2026-01-10'), /vượt quá/);
  await pay('2000000', '2026-01-20');
  const first = await pay(1000000, '2026-01-10');
  equal([first.paid, first.paidDate, first.payments.map(item => item.date)], [false, null, ['2026-01-10', '2026-01-20']]);
  const january = await report.monthly('2026-01');
  equal([january.total, january.paid, january.unpaid, january.debt], [5215000, 3000000, 2215000, 2215000]);
  const february = await report.monthly('2026-02');
  equal([february.prior, february.debt], [2215000, 7430000]);
  const full = await payment.pay(office.id, '2026-01', { date: '2026-02-05' });
  equal([full.paid, full.paidDate, full.payments.at(-1).amount], [true, '2026-02-05', 2215000]);
  await fails(() => pay(1, '2026-02-05'), /thanh toán đủ/);
  equal((await report.monthly('2026-02')).prior, 0);
  const undone = await payment.cancel(office.id, '2026-01', full.payments[1].id);
  equal([undone.paid, undone.payments.length], [false, 2]);
  equal((await report.monthly('2026-02')).prior, 2000000);
  await fails(() => payment.cancel(office.id, '2026-01', 'x'), /Không tìm thấy/);
});

test('Thanh toán từ phiên bản cũ được hiểu là trả đủ và hủy được', async () => {
  const { database, offices, billing, payment, report } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  const { payments, ...legacy } = await billing.save(office.id, '2026-01', reading(150, 15));
  await database.write(['bills'], tx => tx.put('bills', { ...legacy, paid: true, paidDate: '2026-01-20' }));
  const before = await report.monthly('2026-01');
  equal([before.paid, before.debt], [5215000, 0]);
  const undone = await payment.cancel(office.id, '2026-01', 'full');
  equal([undone.paid, undone.payments, (await report.monthly('2026-01')).debt], [false, [], 5215000]);
  // Cửa sổ phiên bản cũ còn mở xác nhận một hóa đơn đã có danh sách rỗng.
  await database.write(['bills'], tx => tx.put('bills', { ...undone, paid: true, paidDate: '2026-01-21' }));
  equal((await report.monthly('2026-01')).debt, 0);
});

test('Hai cửa sổ không ghi trùng một lần trả', async () => {
  const { offices, billing, payment } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  await billing.save(office.id, '2026-01', reading(150, 15));
  const pay = () => payment.pay(office.id, '2026-01', { amount: 2000000, date: '2026-01-20', expectedPaid: 0 });
  await pay();
  await fails(pay, /cửa sổ khác/);
});

test('L12: hai cửa sổ cùng lưu một kỳ chỉ một bên thành công', async () => {
  const { database, offices, billing } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  const second = new BillingManager(new DatabaseManager(database.name));
  const results = await Promise.allSettled([billing, second].map(item => item.save(office.id, '2026-01', reading(150, 15))));
  equal(results.map(item => item.status).sort(), ['fulfilled', 'rejected']);
  ok(/đã có hóa đơn/.test(results.find(item => item.reason).reason.message), 'thông báo tiếng Việt');
});
