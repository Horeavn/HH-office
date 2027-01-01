import { formatDate, formatMoney, formatMonth, formatQuantity, toDateKey, toMonthKey } from '../core/utils.js';
import { PaymentManager } from '../domain/PaymentManager.js';
import { paidAmount, paymentStatus, paymentsOf, remainingAmount } from '../domain/payments.js';
import { $, announceSaved, el, runAction, setMessage } from './dom.js';
import { bindMoney, readMoney, showMoney } from './money.js';
import { printInvoice } from './InvoicePrinter.js';

const TOTALS = ['total', 'paid', 'unpaid', 'electric', 'water', 'rent', 'prior', 'former', 'debt'];
const line = (text, warning = false) => el('p', { textContent: text, className: warning ? 'warning-text' : '' });
const sum = bills => bills.reduce((total, bill) => total + remainingAmount(bill), 0);

export class ReportPage {
  constructor({ report, payment, sync }) {
    Object.assign(this, { report, payment, sync });
    this.loadId = 0;
    this.opened = new Set();
    $('summaryMonth').value = toMonthKey();
    $('summaryMonth').onchange = () => this.show();
  }

  async show() {
    const loadId = ++this.loadId;
    setMessage($('reportStatus'), '');
    try {
      const report = await this.report.monthly($('summaryMonth').value);
      if (loadId !== this.loadId) return;
      for (const key of TOTALS) $(`report${key[0].toUpperCase()}${key.slice(1)}`).textContent = formatMoney(report[key]);
      $('reportRows').replaceChildren(...(report.rows.length ? report.rows.map(row => this.#row(row)) : ['Chưa có văn phòng.']));
      $('reportContent').hidden = false;
    } catch (error) {
      if (loadId !== this.loadId) return;
      $('reportContent').hidden = true;
      setMessage($('reportStatus'), error.message, true);
    }
  }

  #row({ office, bill, debts, formerDebts }) {
    const title = `${bill?.officeCode || office.code} · ${bill?.officeName || office.name} | ${bill ? formatMoney(bill.total) : 'Chưa nhập'}`;
    const box = el('details', { className: 'reportoffice', open: this.opened.has(office.id) }, el('summary', { textContent: title }));
    box.ontoggle = () => { if (box.open) this.opened.add(office.id); else this.opened.delete(office.id); };
    if (bill) box.append(...this.#billDetails(office, bill, debts));
    box.append(line(`Còn nợ đến kỳ: ${formatMoney(sum(debts))}`), ...this.#debtList(debts, bill));
    if (formerDebts.length) {
      box.append(line(`Nợ của đợt thuê khác (không tính cho khách kỳ này): ${formatMoney(sum(formerDebts))}`, true),
        ...this.#debtList(formerDebts, bill));
    }
    return box;
  }

  #billDetails(office, bill, debts) {
    const nodes = [
      ...(bill.alerts || []).map(alert => line(`⚠ ${alert.text}`, true)),
      ...(bill.reason ? [line(`Lý do: ${bill.reason}`)] : []),
      ...Object.entries(bill.meters || {}).filter(([, meter]) => meter)
        .map(([key, meter]) => line(`Thay đồng hồ ${key === 'electric' ? 'điện' : 'nước'}: cuối cũ ${formatQuantity(meter.end)}, đầu mới ${formatQuantity(meter.start)}`)),
      ...(bill.usesElectric === false ? [line('Không dùng điện')] : [
        line(`Điện: ${formatQuantity(bill.oldElectric)} → ${formatQuantity(bill.newElectric)} kWh | ${formatMoney(bill.electricTotal)}`),
        line(`Trong đó phụ phí điện: ${formatMoney(bill.surcharge)}`)]),
      bill.usesWater === false ? line('Không dùng nước')
        : line(`Nước: ${formatQuantity(bill.oldWater)} → ${formatQuantity(bill.newWater)} m³ | ${formatMoney(bill.waterTotal)}`),
    ];
    if (bill.chargeable === false) return [...nodes, line('Phòng trống: chỉ ghi chỉ số, không tính tiền.')];
    return [...nodes,
      line(`Tiền thuê: ${formatMoney(bill.rent)}`),
      line(paymentStatus(bill)),
      this.#paymentControls(bill),
      el('button', {
        type: 'button',
        textContent: 'Xuất PDF',
        onclick: () => {
          try { printInvoice(office, bill, debts); } catch (error) { setMessage($('reportStatus'), error.message, true); }
        },
      })];
  }

  #debtList(debts, currentBill) {
    return debts.flatMap(debt => [
      line(`${formatMonth(debt.month)}${debt.officeName ? ` (${debt.officeName})` : ''}: còn ${formatMoney(remainingAmount(debt))}`),
      ...(debt.month === currentBill?.month ? [] : [this.#paymentControls(debt)]),
    ]);
  }

  #paymentControls(bill) {
    const remaining = remainingAmount(bill);
    const box = el('div', { className: 'payments' });
    for (const payment of paymentsOf(bill)) {
      const cancel = el('button', { type: 'button', className: 'secondary', textContent: 'Hủy lần trả này', onclick: () => this.#cancel(cancel, bill, payment) });
      box.append(line(`Đã trả ${formatMoney(payment.amount)} · ${payment.date ? formatDate(payment.date) : 'chưa ghi ngày'}`), cancel);
    }
    if (remaining <= 0) return box;
    if (paidAmount(bill) > 0) box.append(line(`Còn lại: ${formatMoney(remaining)}`, true));
    const amount = el('input', { type: 'text', inputMode: 'numeric', autocomplete: 'off' });
    bindMoney(amount);
    showMoney(amount, remaining);
    const date = el('input', { type: 'date', min: PaymentManager.earliestDate(bill.month), max: toDateKey(), value: toDateKey() });
    const button = el('button', { type: 'button', textContent: 'Xác nhận thanh toán', onclick: () => this.#pay(button, bill, Number(readMoney(amount)), date.value) });
    box.append(el('label', {}, 'Số tiền khách trả (sửa lại nếu trả một phần)', amount), el('label', {}, 'Ngày thanh toán', date), button);
    return box;
  }

  #pay(button, bill, amount, date) {
    const question = `Ghi nhận khách trả ${formatMoney(amount)} cho hóa đơn ${formatMonth(bill.month)}?`;
    return this.#change(button, 'Đã ghi nhận thanh toán.', () => (!amount || confirm(question))
      && this.payment.pay(bill.officeId, bill.month, { amount, date, expectedPaid: paidAmount(bill) }));
  }

  #cancel(button, bill, payment) {
    const question = `Hủy lần trả ${formatMoney(payment.amount)} của hóa đơn ${formatMonth(bill.month)}?`;
    return this.#change(button, 'Đã hủy lần trả.', () => confirm(question) && this.payment.cancel(bill.officeId, bill.month, payment.id));
  }

  async #change(button, message, action) {
    const saved = await runAction(button, $('reportStatus'), async () => {
      const result = action();
      if (result) this.sync.authorizeFromClick();
      try { return await result; } catch (error) {
        if (error.stale) await this.show();
        throw error;
      }
    });
    if (!saved) return;
    await this.show();
    announceSaved($('reportStatus'), message, this.sync);
  }
}
