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
    this.form.elements.priceForAll.onchange = () => this.#togglePriceMonth();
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
    elements.priceMonth.value = TariffManager.suggestMonth(billMonths);
    this.#togglePriceMonth();
    $('editor').showModal();
  }

  #togglePriceMonth() {
    $('priceMonthLabel').hidden = !this.editing?.billMonths.length && !this.form.elements.priceForAll.checked;
  }

  async #save() {
    const saved = await runAction(this.form.querySelector('[type=submit]'), $('error'), async () => {
      this.sync.authorizeFromClick();
      return this.offices.save(Object.fromEntries(new FormData(this.form)), this.editing?.office.id ?? null);
    });
    if (!saved) return;
    $('editor').close();
    announceSaved($('status'), `Đã lưu văn phòng ${saved.code}.`, this.sync);
    await this.onChange();
  }
}
