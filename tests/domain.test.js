import { equal, fails, ok, test } from './harness.js';
import { FORM, setup } from './fixtures.js';
import { DatabaseManager } from '../js/core/DatabaseManager.js';
import { addMonths, toMonthKey } from '../js/core/utils.js';
import { BillingManager } from '../js/domain/BillingManager.js';
import { ConsumptionManager } from '../js/domain/ConsumptionManager.js';
import { RentalHistory } from '../js/domain/RentalHistory.js';

const reading = (electric, water, more = {}) => ({ electric: String(electric), water: String(water), ...more });

test('Cộng tháng qua năm', () => {
  equal([addMonths('2026-12', 1), addMonths('2026-01', -1), addMonths('2026-05', 0)], ['2027-01', '2025-12', '2026-05']);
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
  await fails(() => billing.save(office.id, '2026-02', reading('', 16)), /Nhập đủ/);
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
  await payment.setPaid(office.id, '2026-02', true, '2026-02-10');
  await fails(() => billing.voidBill(office.id, '2026-02', 'sai số'), /chưa thanh toán/);
  await payment.setPaid(office.id, '2026-02', false);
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
  await fails(() => payment.setPaid(office.id, '2026-01', true, '2026-01-05'), /phòng trống/);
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
    await fails(() => payment.setPaid(office.id, '2026-02', true, date), /không hợp lệ/);
  }
  equal((await payment.setPaid(office.id, '2026-02', true, '2026-01-28')).paidDate, '2026-01-28');
});

test('L12: hai cửa sổ cùng lưu một kỳ chỉ một bên thành công', async () => {
  const { database, offices, billing } = setup();
  const office = await offices.save({ ...FORM, code: 'A' });
  const second = new BillingManager(new DatabaseManager(database.name));
  const results = await Promise.allSettled([billing, second].map(item => item.save(office.id, '2026-01', reading(150, 15))));
  equal(results.map(item => item.status).sort(), ['fulfilled', 'rejected']);
  ok(/đã có hóa đơn/.test(results.find(item => item.reason).reason.message), 'thông báo tiếng Việt');
});
