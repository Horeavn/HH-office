import { addMonths, formatMoney, formatMonth, toMonthKey } from '../core/utils.js';
import { RENTAL_LABEL, RENTAL_STATUS, RentalHistory } from '../domain/RentalHistory.js';
import { PRICE_FIELDS, TariffManager } from '../domain/TariffManager.js';
import { $, announceSaved, el, runAction, setMessage } from './dom.js';

const priceText = price => `Điện ${formatMoney(price.electricPrice)} + ${price.electricSurcharge}% · Nước ${formatMoney(price.waterPrice)}`;

export class CatalogPage {
  constructor({ offices, sync, onChange }) {
    Object.assign(this, { offices, sync, onChange });
    this.items = [];
    this.editing = null;
    this.form = $('officeForm');
    $('add').onclick = () => this.openEditor();
    $('cancel').onclick = () => $('editor').close();
    $('search').oninput = () => this.render();
    const { elements } = this.form;
    elements.priceForAll.onchange = () => { this.#togglePriceMonth(); this.#suggestPriceMonth(); };
    for (const name of PRICE_FIELDS) elements[name].oninput = () => this.#suggestPriceMonth();
    elements.rentalStatus.onchange = () => this.#toggleSameTenant();
    this.form.onsubmit = event => { event.preventDefault(); void this.#save(); };
  }

  async show() {
    try {
      this.items = await this.offices.overview();
      this.render();
    } catch (error) { setMessage($('status'), error.message, true); }
  }

  render() {
    const query = $('search').value.trim().toLocaleLowerCase('vi');
    const found = this.items.filter(({ office }) => `${office.code} ${office.name}`.toLocaleLowerCase('vi').includes(query));
    $('offices').replaceChildren(...(found.length ? found.map(item => this.#card(item)) : ['Không có văn phòng.']));
  }

  #card(item) {
    const { office, tariffs } = item;
    const month = toMonthKey();
    const upcoming = tariffs.filter(tariff => tariff.effectiveMonth > month);
    return el('button', { type: 'button', className: 'office', onclick: () => this.openEditor(item) },
      el('strong', { textContent: `${office.code} · ${office.name}` }),
      el('small', { textContent: priceText(TariffManager.at(office, tariffs, month)) }),
      ...upcoming.map(tariff => el('small', { textContent: `Từ ${formatMonth(tariff.effectiveMonth)}: ${priceText(tariff)}` })),
      el('small', { textContent: RENTAL_LABEL[RentalHistory.at(office, month).status] }));
  }

  openEditor(item = null) {
    this.editing = item;
    const { elements } = this.form;
    this.form.reset();
    setMessage($('error'), '');
    $('editorTitle').textContent = item ? 'Sửa văn phòng' : 'Thêm văn phòng';
    const billMonths = item?.billMonths || [];
    const last = item ? RentalHistory.entries(item.office).at(-1) : null;
    if (item) {
      for (const name of ['code', 'name', 'initialElectric', 'initialWater']) elements[name].value = item.office[name];
      elements.rent.value = item.office.rent || '';
      const latest = TariffManager.latest(item.office, item.tariffs);
      for (const name of PRICE_FIELDS) elements[name].value = latest[name];
    }
    const lastBill = billMonths.at(-1);
    elements.initialElectric.readOnly = elements.initialWater.readOnly = !!lastBill;
    elements.rentalStatus.querySelector(`[value=${RENTAL_STATUS.UNKNOWN}]`).disabled = !!last;
    elements.rentalStatus.value = last?.status || RENTAL_STATUS.UNKNOWN;
    elements.rentalMonth.value = last?.month || (lastBill ? addMonths(lastBill, 1) : toMonthKey());
    this.#togglePriceMonth();
    this.#toggleSameTenant();
    $('editor').showModal();
  }

  #togglePriceMonth() {
    const { billMonths = [], tariffs = [] } = this.editing || {};
    $('priceMonthLabel').hidden = !billMonths.length && !tariffs.length && !this.form.elements.priceForAll.checked;
  }

  /** Chỉ điền tháng khi người dùng thật sự đổi giá; để trống nghĩa là giữ nguyên giá. */
  #suggestPriceMonth() {
    const { priceMonth, priceForAll } = this.form.elements;
    if ($('priceMonthLabel').hidden) { priceMonth.value = ''; return; }
    const billMonths = priceForAll.checked ? this.items.flatMap(item => item.billMonths) : this.editing.billMonths;
    priceMonth.value ||= TariffManager.suggestMonth(billMonths);
  }

  #toggleSameTenant() {
    const last = this.editing ? RentalHistory.entries(this.editing.office).at(-1) : null;
    const { rentalStatus, sameTenant } = this.form.elements;
    $('sameTenantLabel').hidden = !(last?.status === RENTAL_STATUS.VACANT && rentalStatus.value === RENTAL_STATUS.RENTED);
    if ($('sameTenantLabel').hidden) sameTenant.checked = false;
  }

  /** Hỏi lại khi giá mới sẽ thay các mốc giá đã đặt trước đó. */
  #confirmPrices({ priceMonth, priceForAll }) {
    if (!priceMonth) return true;
    const targets = priceForAll ? this.items : [this.editing].filter(Boolean);
    const replaced = targets.flatMap(({ office, tariffs }) => TariffManager.from(tariffs, office.id, priceMonth)
      .map(tariff => `${office.code}: từ ${formatMonth(tariff.effectiveMonth)}, ${priceText(tariff)}`));
    return !replaced.length || confirm(`Giá mới áp dụng từ ${formatMonth(priceMonth)} sẽ thay các mốc giá đã đặt:\n${replaced.join('\n')}\n\nTiếp tục?`);
  }

  async #save() {
    const saved = await runAction(this.form.querySelector('[type=submit]'), $('error'), async () => {
      const data = Object.fromEntries(new FormData(this.form));
      if (!this.#confirmPrices(data)) return null;
      this.sync.authorizeFromClick();
      return this.offices.save(data, this.editing?.office.id ?? null);
    });
    if (!saved) return;
    $('editor').close();
    announceSaved($('status'), `Đã lưu văn phòng ${saved.code}.`, this.sync);
    await this.onChange();
  }
}
