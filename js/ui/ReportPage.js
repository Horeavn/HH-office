import { formatDate, formatMoney, formatMonth, toDateKey, toMonthKey } from '../core/utils.js';
import { PaymentManager } from '../domain/PaymentManager.js';
import { $, announceSaved, el, runAction, setMessage } from './dom.js';
import { printInvoice } from './InvoicePrinter.js';

const TOTALS = ['total', 'paid', 'unpaid', 'electric', 'water', 'rent', 'prior', 'former', 'debt'];
const line = (text, warning = false) => el('p', { textContent: text, className: warning ? 'warning-text' : '' });
const sum = bills => bills.reduce((total, bill) => total + bill.total, 0);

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
        .map(([key, meter]) => line(`Thay đồng hồ ${key === 'electric' ? 'điện' : 'nước'}: cuối cũ ${meter.end}, đầu mới ${meter.start}`)),
      ...(bill.usesElectric === false ? [line('Không dùng điện')] : [
        line(`Điện: ${bill.oldElectric} → ${bill.newElectric} kWh | ${formatMoney(bill.electricTotal)}`),
        line(`Trong đó phụ phí điện: ${formatMoney(bill.surcharge)}`)]),
      bill.usesWater === false ? line('Không dùng nước')
        : line(`Nước: ${bill.oldWater} → ${bill.newWater} m³ | ${formatMoney(bill.waterTotal)}`),
    ];
    if (bill.chargeable === false) return [...nodes, line('Phòng trống: chỉ ghi chỉ số, không tính tiền.')];
    return [...nodes,
      line(`Tiền thuê: ${formatMoney(bill.rent)}`),
      line(bill.paid ? 'Đã thanh toán' : 'Chưa thanh toán'),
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
      line(`${formatMonth(debt.month)}${debt.officeName ? ` (${debt.officeName})` : ''}: ${formatMoney(debt.total)}`),
      ...(debt.month === currentBill?.month ? [] : [this.#paymentControls(debt)]),
    ]);
  }

  #paymentControls(bill) {
    const date = el('input', { type: 'date', min: PaymentManager.earliestDate(bill.month), max: toDateKey(), value: toDateKey() });
    const button = el('button', {
      type: 'button',
      className: bill.paid ? 'secondary' : '',
      textContent: bill.paid ? 'Hủy xác nhận thanh toán' : 'Xác nhận thanh toán',
      onclick: () => this.#setPaid(button, bill, date.value),
    });
    return el('div', {}, bill.paid
      ? line(`Ngày thanh toán: ${bill.paidDate ? formatDate(bill.paidDate) : 'Chưa ghi nhận'}`)
      : el('label', {}, 'Ngày thanh toán', date), button);
  }

  async #setPaid(button, bill, date) {
    const saved = await runAction(button, $('reportStatus'), async () => {
      if (bill.paid && !confirm(`Hủy xác nhận thanh toán hóa đơn ${formatMonth(bill.month)}?`)) return null;
      this.sync.authorizeFromClick();
      return this.payment.setPaid(bill.officeId, bill.month, !bill.paid, date);
    });
    if (!saved) return;
    await this.show();
    announceSaved($('reportStatus'), 'Đã cập nhật thanh toán.', this.sync);
  }
}
