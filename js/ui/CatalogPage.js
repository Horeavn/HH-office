import { addMonths, formatMoney, formatMonth, toMonthKey } from '../core/utils.js';
import { RENTAL_LABEL, RENTAL_STATUS, RentalHistory } from '../domain/RentalHistory.js';
import { PRICE_FIELDS, TariffManager } from '../domain/TariffManager.js';
import { UTILITIES, usedUtilities, uses } from '../domain/utilities.js';
import { $, announceSaved, el, runAction, setMessage } from './dom.js';
import { bindMoney, readMoney, showMoney } from './money.js';
import { bindQuantity, readQuantity, showQuantity } from './quantity.js';

const MONEY_FIELDS = ['electricPrice', 'waterPrice', 'rent'];
const INITIAL_FIELDS = UTILITIES.map(({ name }) => `initial${name}`);

const priceText = (office, price) => usedUtilities(office).map(({ key }) => key === 'electric'
  ? `Điện ${formatMoney(price.electricPrice)} + ${price.electricSurcharge}%` : `Nước ${formatMoney(price.waterPrice)}`).join(' · ');
const usageText = office => usedUtilities(office).length === UTILITIES.length ? '' : ` · Chỉ dùng ${usedUtilities(office)[0].label.toLowerCase()}`;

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
    for (const name of MONEY_FIELDS) bindMoney(elements[name], () => { if (PRICE_FIELDS.includes(name)) this.#suggestPriceMonth(name); });
    for (const name of INITIAL_FIELDS) bindQuantity(elements[name]);
    elements.electricSurcharge.oninput = () => this.#suggestPriceMonth('electricSurcharge');
    for (const utility of UTILITIES) elements[`uses${utility.name}`].onchange = () => this.#toggleUtility(utility, true);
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
    // Mốc chỉ đổi giá của loại không dùng thì không cần hiện.
    const upcoming = tariffs.filter((tariff, index) => tariff.effectiveMonth > month
      && !TariffManager.same(tariff, tariffs[index - 1] || office, TariffManager.fieldsFor(office)));
    return el('button', { type: 'button', className: 'office', onclick: () => this.openEditor(item) },
      el('strong', { textContent: `${office.code} · ${office.name}` }),
      el('small', { textContent: priceText(office, TariffManager.at(office, tariffs, month)) }),
      ...upcoming.map(tariff => el('small', { textContent: `Từ ${formatMonth(tariff.effectiveMonth)}: ${priceText(office, tariff)}` })),
      el('small', { textContent: RENTAL_LABEL[RentalHistory.at(office, month).status] + usageText(office) }));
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
      for (const name of ['code', 'name']) elements[name].value = item.office[name];
      for (const name of INITIAL_FIELDS) showQuantity(elements[name], item.office[name]);
      showMoney(elements.rent, item.office.rent || '');
      const latest = TariffManager.latest(item.office, item.tariffs);
      elements.electricSurcharge.value = latest.electricSurcharge;
      for (const name of ['electricPrice', 'waterPrice']) showMoney(elements[name], latest[name]);
      for (const utility of UTILITIES) elements[`uses${utility.name}`].checked = uses(item.office, utility);
    }
    const lastBill = billMonths.at(-1);
    for (const utility of UTILITIES) {
      elements[`initial${utility.name}`].readOnly = !!item?.locked.includes(utility.name);
      this.#toggleUtility(utility);
    }
    elements.rentalStatus.querySelector(`[value=${RENTAL_STATUS.UNKNOWN}]`).disabled = !!last;
    elements.rentalStatus.value = last?.status || RENTAL_STATUS.UNKNOWN;
    elements.rentalMonth.value = last?.month || (lastBill ? addMonths(lastBill, 1) : toMonthKey());
    this.#togglePriceMonth();
    this.#toggleSameTenant();
    $('editor').showModal();
  }

  /** Loại không dùng thì ẩn và điền 0; bật lại thì bắt nhập số thật thay vì để 0. */
  #toggleUtility({ name, prices }, byUser = false) {
    const { elements } = this.form;
    const enabled = elements[`uses${name}`].checked;
    for (const field of [`initial${name}`, ...prices]) {
      const input = elements[field];
      input.closest('label').hidden = !enabled;
      const invalid = !input.validity.valid || (INITIAL_FIELDS.includes(field) && readQuantity(input) === 'NaN');
      if (!enabled && invalid) input.value = '0';
      if (enabled && byUser && input.value === '0' && !input.readOnly && field !== 'electricSurcharge') input.value = '';
    }
  }

  #togglePriceMonth() {
    const { billMonths = [], tariffs = [] } = this.editing || {};
    $('priceMonthLabel').hidden = !billMonths.length && !tariffs.length && !this.form.elements.priceForAll.checked;
  }

  /** Chỉ điền tháng khi người dùng thật sự đổi giá; để trống nghĩa là giữ nguyên giá. */
  #suggestPriceMonth(field) {
    // Giá của loại vừa bật là giá gốc, không cần tháng áp dụng.
    if (field && this.#isStarting(UTILITIES.find(utility => utility.prices.includes(field)))) return;
    const { priceMonth, priceForAll } = this.form.elements;
    if ($('priceMonthLabel').hidden) { priceMonth.value = ''; return; }
    const billMonths = priceForAll.checked ? this.items.flatMap(item => item.billMonths) : this.editing.billMonths;
    priceMonth.value ||= TariffManager.suggestMonth(billMonths);
  }

  #isStarting(utility) {
    return !!this.editing && !uses(this.editing.office, utility) && !this.editing.locked.includes(utility.name);
  }

  #toggleSameTenant() {
    const last = this.editing ? RentalHistory.entries(this.editing.office).at(-1) : null;
    const { rentalStatus, sameTenant } = this.form.elements;
    $('sameTenantLabel').hidden = !(last?.status === RENTAL_STATUS.VACANT && rentalStatus.value === RENTAL_STATUS.RENTED);
    if ($('sameTenantLabel').hidden) sameTenant.checked = false;
  }

  /** Hỏi lại khi giá vừa nhập sẽ thay các mốc giá đã đặt, kể cả ở nơi đang không dùng loại đó. */
  #confirmPrices(data) {
    const usage = Object.fromEntries(UTILITIES.map(({ name }) => [`uses${name}`, data[`uses${name}`] === 'on']));
    const prices = Object.fromEntries(PRICE_FIELDS.map(field => [field, Number(data[field])]));
    const replaced = new Map();
    const collect = ({ office }, tariffs, fields) => tariffs.filter(tariff => !TariffManager.same(tariff, prices, fields))
      .forEach(tariff => replaced.set(tariff, `${office.code}: từ ${formatMonth(tariff.effectiveMonth)}, ${priceText(usage, tariff)}`));

    if (data.priceMonth) {
      for (const item of data.priceForAll ? this.items : [this.editing].filter(Boolean)) {
        collect(item, TariffManager.from(item.tariffs, item.office.id, data.priceMonth), TariffManager.fieldsFor(usage));
      }
    }
    for (const utility of UTILITIES.filter(item => uses(usage, item) && this.#isStarting(item))) {
      // Loại vừa bật: nhập giá khác giá đang lưu thì giá đó thay toàn bộ lịch giá.
      const { office, tariffs } = this.editing;
      if (!TariffManager.same(prices, TariffManager.latest(office, tariffs), utility.prices)) collect(this.editing, tariffs, utility.prices);
    }
    return !replaced.size || confirm(`Giá vừa nhập sẽ thay đổi các mốc giá đã đặt:\n${[...replaced.values()].join('\n')}\n\nTiếp tục?`);
  }

  async #save() {
    const saved = await runAction(this.form.querySelector('[type=submit]'), $('error'), async () => {
      const data = Object.fromEntries(new FormData(this.form));
      for (const name of MONEY_FIELDS) data[name] = readMoney(this.form.elements[name]);
      for (const name of INITIAL_FIELDS) data[name] = readQuantity(this.form.elements[name]);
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
