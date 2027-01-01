import { formatDate, formatMoney, formatMonth, formatQuantity } from '../core/utils.js';
import { paidAmount, paymentStatus, paymentsOf, remainingAmount } from '../domain/payments.js';

const STYLE = `@page{size:A4;margin:18mm}
body{font:15px Arial,sans-serif;color:#102a43;max-width:720px;margin:24px auto;padding:0 12px}
header{text-align:center}h1{font-size:24px}
table{border-collapse:collapse;width:100%;margin:20px 0}
td{padding:9px;border-bottom:1px solid #ccd5df;text-align:left}td:last-child{text-align:right}
.total{font-size:20px;font-weight:bold}
button{padding:12px;background:#102a43;color:white;border:0;border-radius:6px}
@media print{button{display:none}body{margin:0;padding:0}}`;

function invoiceRows(bill, prior) {
  const meterRow = (label, meter) => meter
    ? [[`Thay đồng hồ ${label}`, `cuối đồng hồ cũ ${formatQuantity(meter.end)}, đầu đồng hồ mới ${formatQuantity(meter.start)}`]] : [];
  return [
    ['Nội dung', 'Giá trị'],
    ...(bill.rent ? [['Tiền thuê', formatMoney(bill.rent)]] : []),
    ...(bill.usesElectric === false ? [] : [
      ['Chỉ số điện cũ / mới', `${formatQuantity(bill.oldElectric)} / ${formatQuantity(bill.newElectric)}`],
      ...meterRow('điện', bill.meters?.electric),
      ['Điện tiêu thụ', `${formatQuantity(bill.electricUsed)} kWh`],
      ['Đơn giá điện', `${formatMoney(bill.electricPrice)}/kWh`],
      ['Tiền điện', formatMoney(bill.electricBase)],
      [`Phụ phí điện (${bill.electricSurcharge}%)`, formatMoney(bill.surcharge)],
      ['Tổng tiền điện', formatMoney(bill.electricTotal)],
    ]),
    ...(bill.usesWater === false ? [] : [
      ['Chỉ số nước cũ / mới', `${formatQuantity(bill.oldWater)} / ${formatQuantity(bill.newWater)}`],
      ...meterRow('nước', bill.meters?.water),
      ['Nước tiêu thụ', `${formatQuantity(bill.waterUsed)} m³`],
      ['Đơn giá nước', `${formatMoney(bill.waterPrice)}/m³`],
      ['Tổng tiền nước', formatMoney(bill.waterTotal)],
    ]),
    ['Tổng hóa đơn kỳ này', formatMoney(bill.total)],
    ['Công nợ kỳ trước', formatMoney(prior)],
    ...paymentsOf(bill).map(payment => [`Đã trả${payment.date ? ` ngày ${formatDate(payment.date)}` : ''}`, formatMoney(payment.amount)]),
    ['Đã thanh toán kỳ này', formatMoney(paidAmount(bill))],
    ['Còn lại kỳ này', formatMoney(remainingAmount(bill))],
  ];
}

/** Mở thông báo thanh toán để in hoặc lưu PDF. `debts` chỉ gồm nợ của đợt thuê hiện tại. */
export function printInvoice(office, bill, debts) {
  const view = window.open('', '_blank');
  if (!view) throw Error('Vui lòng cho phép mở cửa sổ in.');
  const doc = view.document;
  doc.open();
  doc.write('<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Thông báo thanh toán</title></head><body></body></html>');
  doc.close();
  const add = (parent, tag, text = '', props = {}) => {
    const node = Object.assign(doc.createElement(tag), props);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  add(doc.head, 'style', STYLE);
  const header = add(doc.body, 'header');
  add(header, 'h1', 'THÔNG BÁO THANH TOÁN');
  add(header, 'p', `Tháng ${formatMonth(bill.month)}`);
  add(doc.body, 'p', `Văn phòng: ${bill.officeCode || office.code} · ${bill.officeName || office.name}`);

  const prior = debts.filter(debt => debt.month < bill.month).reduce((total, debt) => total + remainingAmount(debt), 0);
  const table = add(doc.body, 'table');
  for (const [label, value] of invoiceRows(bill, prior)) {
    const row = add(table, 'tr');
    add(row, 'td', label);
    add(row, 'td', value);
  }
  add(doc.body, 'p', `TỔNG CÒN PHẢI THANH TOÁN: ${formatMoney(prior + remainingAmount(bill))}`, { className: 'total' });
  add(doc.body, 'p', `Hóa đơn kỳ này: ${paymentStatus(bill)}`);
  add(doc.body, 'p', 'Xin chân thành cảm ơn Quý khách!');
  add(doc.body, 'button', 'In / Lưu PDF', { onclick: () => view.print() });
  view.focus();
}
