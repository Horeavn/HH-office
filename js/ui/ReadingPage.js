import { formatMoney, formatMonth, formatQuantity, toMonthKey } from '../core/utils.js';
import { ConsumptionManager } from '../domain/ConsumptionManager.js';
import { RENTAL_LABEL } from '../domain/RentalHistory.js';
import { UTILITIES, usedUtilities, uses } from '../domain/utilities.js';
import { $, announceSaved, el, runAction, setMessage } from './dom.js';
import { bindMoney, readMoney, showMoney } from './money.js';
import { bindQuantity, readQuantity, showQuantity } from './quantity.js';

const METERS = UTILITIES.map(utility => utility.name);

export class ReadingPage {
  constructor({ offices, billing, sync }) {
    Object.assign(this, { offices, billing, sync });
    this.context = null;
    this.loadId = 0;
    $('billMonth').value = toMonthKey();
    for (const id of ['billMonth', 'billOffice']) $(id).onchange = () => this.load();
    for (const id of ['newElectric', 'newWater', 'endElectric', 'startElectric', 'endWater', 'startWater']) {
      bindQuantity($(id), () => this.preview());
    }
    bindMoney($('billRent'), () => this.preview());
    for (const meter of METERS) $(`replace${meter}`).onchange = () => { this.#toggleMeters(); this.preview(); };
    $('readingForm').onsubmit = event => { event.preventDefault(); void this.#save(); };
    $('voidBill').onclick = () => this.#void();
  }

  async show() {
    const select = $('billOffice');
    const selected = select.value;
    try {
      const list = await this.offices.list();
      select.replaceChildren(new Option('Chọn văn phòng', ''), ...list.map(office => new Option(`${office.code} · ${office.name}`, office.id)));
      select.value = list.some(office => office.id === selected) ? selected : '';
      await this.load();
    } catch (error) { setMessage($('billStatus'), error.message, true); }
  }

  async load() {
    const loadId = ++this.loadId;
    this.context = null;
    $('readingFields').hidden = true;
    setMessage($('billStatus'), '');
    const officeId = $('billOffice').value;
    const month = $('billMonth').value;
    if (!officeId || !month) return;
    try {
      const context = await this.billing.context(officeId, month);
      if (loadId !== this.loadId) return;
      this.context = context;
      this.#fill(context);
      if (context.existing) setMessage($('billStatus'), 'Kỳ này đã lưu hóa đơn.');
    } catch (error) {
      if (loadId === this.loadId) setMessage($('billStatus'), error.message, true);
    }
  }

  #fill(context) {
    const { existing } = context;
    $('rentalInfo').textContent = context.chargeable
      ? `Trạng thái thuê: ${RENTAL_LABEL[context.rentalStatus] || RENTAL_LABEL.UNKNOWN}`
      : 'Phòng đang trống: chỉ ghi chỉ số, không tính tiền.';
    showQuantity($('oldElectric'), context.oldElectric);
    showQuantity($('oldWater'), context.oldWater);
    $('electricInfo').textContent = `${formatMoney(context.electricPrice)}/kWh + ${context.electricSurcharge}% phụ phí`;
    $('waterInfo').textContent = `${formatMoney(context.waterPrice)}/m³`;
    for (const utility of UTILITIES) {
      $(`box${utility.name}`).hidden = !uses(context, utility);
      $(`new${utility.name}`).required = uses(context, utility);
    }
    $('rentLabel').hidden = !context.chargeable;
    this.#setInputs({ ...existing, rent: context.rent }, !!existing);
    $('saveBill').hidden = !!existing;
    $('voidBox').hidden = !context.canVoid;
    $('voidReason').value = '';
    $('readingFields').hidden = false;
    this.preview();
  }

  #setInputs(values, locked) {
    const set = (id, value, show = showQuantity) => { show($(id), value); $(id).readOnly = locked; };
    set('newElectric', values.newElectric);
    set('newWater', values.newWater);
    set('billRent', values.rent || '', showMoney);
    set('alertReason', values.reason, (input, value) => { input.value = value ?? ''; });
    for (const meter of METERS) {
      const change = values.meters?.[meter.toLowerCase()];
      $(`replace${meter}`).checked = !!change;
      $(`replace${meter}`).disabled = locked;
      set(`end${meter}`, change?.end);
      set(`start${meter}`, change?.start);
    }
    this.#toggleMeters();
  }

  #toggleMeters() { for (const meter of METERS) $(`meter${meter}`).hidden = !$(`replace${meter}`).checked; }

  #input() {
    const meters = {};
    for (const meter of METERS) {
      if ($(`replace${meter}`).checked) meters[meter.toLowerCase()] = { end: readQuantity($(`end${meter}`)), start: readQuantity($(`start${meter}`)) };
    }
    return {
      electric: readQuantity($('newElectric')), water: readQuantity($('newWater')), rent: readMoney($('billRent')), meters, reason: $('alertReason').value,
    };
  }

  preview() {
    const box = $('billPreview');
    setMessage(box, '');
    $('reasonLabel').hidden = true;
    if (!this.context) return;
    const input = this.#input();
    if (!this.context.existing && usedUtilities(this.context).some(({ key }) => !input[key])) {
      box.textContent = 'Nhập đủ chỉ số mới để xem số tiền.';
      return;
    }
    try {
      const bill = this.context.existing || this.billing.calculate(this.context, input);
      $('reasonLabel').hidden = !ConsumptionManager.needsReason(bill.alerts) && !bill.reason;
      const lines = [
        ...(bill.usesElectric === false ? [] : [[`Điện (${formatQuantity(bill.electricUsed)} kWh)`, bill.electricBase], ['Phụ phí điện', bill.surcharge]]),
        ...(bill.usesWater === false ? [] : [[`Nước (${formatQuantity(bill.waterUsed)} m³)`, bill.waterTotal]]),
        ['Tiền thuê', bill.rent],
        ['Tổng thanh toán', bill.total],
      ];
      box.append(
        ...(bill.alerts || []).map(alert => el('p', { className: 'warning-text', textContent: alert.text })),
        ...lines.map(([label, value]) => el('p', { textContent: `${label}: ${formatMoney(value)}` })));
    } catch (error) { setMessage(box, error.message, true); }
  }

  async #save() {
    const bill = await runAction($('saveBill'), $('billStatus'), async () => {
      if (!this.context) throw Error('Chọn văn phòng và kỳ tháng.');
      const { officeId, month } = this.context;
      const input = this.#input();
      this.billing.calculate(this.context, input);
      this.sync.authorizeFromClick();
      return this.billing.save(officeId, month, input);
    });
    if (!bill) return;
    await this.load();
    announceSaved($('billStatus'), 'Đã lưu hóa đơn.', this.sync);
  }

  async #void() {
    const { officeId, month, existing } = this.context;
    const voided = await runAction($('voidBill'), $('billStatus'), async () => {
      const reason = $('voidReason').value;
      if (!reason.trim()) throw Error('Nhập lý do hủy hóa đơn.');
      if (!confirm(`Hủy hóa đơn kỳ ${formatMonth(month)}, tổng ${formatMoney(existing.total)}, để nhập lại?`)) return null;
      this.sync.authorizeFromClick();
      return this.billing.voidBill(officeId, month, reason);
    });
    if (!voided) return;
    await this.load();
    if (this.context && !this.context.existing) {
      // Điền lại số cũ để chỉ cần sửa chỗ sai.
      const unused = Object.fromEntries(UTILITIES.filter(utility => !uses(voided, utility)).map(({ name }) => [`new${name}`, '']));
      this.#setInputs({ ...voided, ...unused, rent: this.context.chargeable ? voided.rent : 0 }, false);
      this.preview();
    }
    announceSaved($('billStatus'), 'Đã hủy hóa đơn. Sửa số liệu rồi bấm Lưu.', this.sync);
  }
}
