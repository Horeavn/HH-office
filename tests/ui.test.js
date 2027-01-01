import { equal, ok, test, until, wait } from './harness.js';
import { APP_VERSION } from '../js/core/version.js';
import { addMonths, toMonthKey } from '../js/core/utils.js';

const frame = document.createElement('iframe');
frame.style = 'width:400px;height:800px;border:0';
document.body.append(frame);
const $ = id => frame.contentDocument.getElementById(id);
const page = id => frame.contentDocument.querySelector(`[data-page=${id}]`).click();
const text = id => $(id).textContent;
const digits = value => value.replace(/\D/g, '');
const drive = { files: new Map(), popups: 0, account: 'test@example.com' };
const month = addMonths(toMonthKey(), -1);
const violations = [];

async function open() {
  frame.src = `/index.html?${crypto.randomUUID()}`;
  await new Promise(resolve => { frame.onload = resolve; });
  const view = frame.contentWindow;
  view.document.addEventListener('securitypolicyviolation', event => violations.push(event.blockedURI));
  view.confirm = () => true;
  view.google = { accounts: { oauth2: {
    hasGrantedAllScopes: () => true,
    revoke: () => {},
    initTokenClient: config => ({ requestAccessToken: () => {
      drive.popups += 1;
      drive.gesture = view.navigator.userActivation?.isActive;
      setTimeout(() => config.callback({ access_token: 'giả', expires_in: 3600 }), 20);
    } }),
  } } };
  view.fetch = async (url, { method = 'GET', body } = {}) => {
    const path = new URL(url).pathname;
    if (path.endsWith('/about')) return Response.json({ user: { emailAddress: drive.account } });
    const id = path.split('/files/')[1] || 'auto-1';
    if (method === 'GET' && path.includes('/files/')) return Response.json(JSON.parse(drive.files.get(id).match(/\{"format".*\}(?=\r\n)/)[0]));
    if (method === 'GET') return Response.json({ files: [...drive.files.keys()].map(key => ({ id: key, name: key, createdTime: new Date().toISOString(), modifiedTime: new Date().toISOString(), appProperties: { hhAuto: '1' } })) });
    drive.files.set(id, body);
    return Response.json({ id });
  };
  await wait(300);
}

test('Giao diện: thêm văn phòng, kết nối Drive từ thanh trạng thái', async () => {
  await open();
  equal([text('appVersion'), $('syncBanner').dataset.kind], [APP_VERSION, 'warning']);
  page('catalog');
  $('add').click();
  const { elements } = $('officeForm');
  const values = { code: 'p101', name: 'Khách A', initialElectric: 100, initialWater: 10, electricPrice: 3000, waterPrice: 10000, electricSurcharge: 10, rent: 5000000, rentalStatus: 'RENTED', rentalMonth: month };
  for (const [name, value] of Object.entries(values)) elements[name].value = value;
  $('officeForm').requestSubmit();
  await until(() => /P101/.test(text('offices')), 'danh mục có P101');
  ok(/chưa lên Google Drive/.test(text('status')), text('status'));
  $('syncAction').click();
  await until(() => drive.files.size === 1 && $('syncBanner').dataset.kind === 'ok', 'dữ liệu lên Drive');
});

async function choose() {
  page('reading');
  await until(() => $('billOffice').options.length > 1, 'danh sách văn phòng');
  $('billMonth').value = month;
  $('billOffice').selectedIndex = 1;
  $('billOffice').onchange();
  await until(() => !$('readingFields').hidden, 'form chỉ số');
}

test('Giao diện: bấm Lưu hóa đơn là ghi Google Drive', async () => {
  await choose();
  ok(!$('billPreview').classList.contains('warning-text'), 'chưa nhập thì không báo đỏ');
  $('newElectric').value = 1500; $('newWater').value = 15; $('newWater').oninput();
  $('saveBill').click();
  await until(() => /Đã lưu lên Google Drive/.test(text('billStatus')), text('billStatus'));
  ok(drive.files.get('auto-1').includes('"newElectric":1500'), 'Drive có hóa đơn mới');
});

test('Giao diện: phiên Google hết hạn thì bấm Lưu tự gia hạn rồi ghi Drive', async () => {
  localStorage.setItem('hhDriveSession', JSON.stringify({ token: 'cũ', expires: Date.now() - 1000 }));
  await open();
  await choose();
  const popups = drive.popups;
  $('voidReason').value = 'nhập nhầm';
  $('voidBill').click();
  await until(() => !$('saveBill').hidden, 'nhập lại');
  equal($('newElectric').value, '1500', 'điền lại số cũ');
  $('newElectric').value = 150; $('newElectric').oninput();
  $('saveBill').click();
  await until(() => /Đã lưu lên Google Drive/.test(text('billStatus')), text('billStatus'));
  equal(drive.popups, popups + 1);
  ok(drive.files.get('auto-1').includes('"total":5215000'), 'Drive có số đã sửa');
});

test('Giao diện: tổng hợp, thanh toán, in thông báo', async () => {
  page('summary');
  $('summaryMonth').value = month;
  $('summaryMonth').onchange();
  await until(() => digits(text('reportTotal')) === '5215000', 'tổng phải thu');
  const printed = document.createElement('iframe');
  document.body.append(printed);
  frame.contentWindow.open = () => printed.contentWindow;
  const button = label => [...$('reportRows').querySelectorAll('button')].find(item => item.textContent === label);
  button('Xuất PDF').click();
  ok(/TỔNG CÒN PHẢI THANH TOÁN: 5\.215\.000/.test(printed.contentDocument.body.textContent), 'nội dung in');
  button('Xác nhận thanh toán').click();
  await until(() => digits(text('reportPaid')) === '5215000', 'đã thanh toán');
  await until(() => /Đã lưu lên Google Drive/.test(text('reportStatus')), 'thanh toán lên Drive');
});

test('Giao diện: phục hồi từ Drive', async () => {
  page('settings');
  $('driveList').click();
  await until(() => $('driveFiles').options.length === 2 && !$('driveFiles').disabled, 'danh sách Drive');
  $('driveFiles').selectedIndex = 1; $('driveFiles').onchange();
  $('driveRestore').click();
  await until(() => /thành công/.test(text('driveStatus')), text('driveStatus'));
  ok(/P101 · kỳ/.test(text('voidedList')), 'nhật ký hủy');
});

test('Kiểm toán M-1: ngắt rồi kết nối lại thì gửi dữ liệu lên ngay', async () => {
  await until(() => !$('driveDisconnect').disabled, 'nút ngắt kết nối');
  $('driveDisconnect').click();
  drive.files.clear();
  equal($('syncBanner').dataset.kind, 'warning');
  $('syncAction').click();
  await until(() => drive.files.size === 1, 'dữ liệu lên tài khoản mới');
});

test('Giao diện: nhập địa chỉ khác để đổi tài khoản Drive', async () => {
  page('settings');
  await until(() => $('driveEmail').value === 'test@example.com' && !$('driveEmail').disabled, 'địa chỉ hiện tại');
  ok($('driveConnect').hidden, 'đang kết nối thì ẩn nút');
  $('driveEmail').value = 'moi@example.com'; $('driveEmail').oninput();
  ok(!$('driveConnect').hidden, 'hiện nút đổi tài khoản');
  $('driveConnect').click();
  await until(() => /khác với địa chỉ/.test(text('driveStatus')), 'từ chối đăng nhập nhầm');
  equal($('driveEmail').value, 'moi@example.com');
  drive.account = 'moi@example.com';
  drive.files.clear();
  await until(() => !$('driveConnect').disabled, 'nút đổi tài khoản');
  $('driveConnect').click();
  await until(() => /Đang dùng moi@example.com/.test(text('driveStatus')), text('driveStatus'));
  await until(() => drive.files.size === 1 && /moi@example.com/.test(text('syncText')), 'dữ liệu lên tài khoản mới');
});

test('Giao diện: văn phòng chỉ dùng điện', async () => {
  page('catalog');
  $('add').click();
  const { elements } = $('officeForm');
  for (const [name, value] of Object.entries({ code: 'p102', name: 'Kho', initialElectric: 0, electricPrice: 3000 })) elements[name].value = value;
  elements.waterPrice.value = -5;
  elements.usesWater.click();
  ok(elements.waterPrice.closest('label').hidden, 'ẩn giá nước');
  $('officeForm').requestSubmit();
  await until(() => /Chỉ dùng điện/.test(text('offices')), 'danh mục ghi chỉ dùng điện');
  page('reading');
  await until(() => $('billOffice').options.length === 3, 'hai văn phòng');
  $('billMonth').value = month;
  $('billOffice').selectedIndex = 2;
  $('billOffice').onchange();
  await until(() => !$('readingFields').hidden, 'form');
  ok($('boxWater').hidden, 'ẩn phần nước');
  $('newElectric').value = 10; $('newElectric').oninput();
  $('saveBill').click();
  await until(() => /Đã lưu hóa đơn/.test(text('billStatus')), text('billStatus'));
  $('billOffice').selectedIndex = 1;
  $('billOffice').onchange();
  await until(() => !$('readingFields').hidden && !$('boxWater').hidden, 'nơi dùng cả hai vẫn hiện nước');
});

test('Giao diện: bật nước rồi hủy hóa đơn cũ thì ô nước để trống', async () => {
  page('catalog');
  const card = () => [...$('offices').querySelectorAll('.office')].find(item => /P102/.test(item.textContent));
  await until(card, 'P102');
  card().click();
  const { elements } = $('officeForm');
  elements.usesWater.click();
  equal([elements.waterPrice.value, elements.initialWater.value, elements.initialWater.readOnly], ['', '', false]);
  elements.waterPrice.value = 10000; elements.waterPrice.oninput();
  elements.initialWater.value = 500;
  equal(elements.priceMonth.value, '');
  $('officeForm').requestSubmit();
  await until(() => card() && !/Chỉ dùng/.test(card().textContent), 'P102 dùng cả hai');
  page('reading');
  await wait(300);
  $('billOffice').selectedIndex = 2; $('billOffice').onchange();
  await until(() => !$('voidBox').hidden && !$('readingFields').hidden, 'nút hủy');
  $('voidReason').value = 'nhập lại'; $('voidBill').click();
  await until(() => !$('saveBill').hidden && !$('boxWater').hidden, 'nhập lại');
  equal([$('newElectric').value, $('newWater').value, $('oldWater').value], ['10', '', '500']);
});

test('Giao diện: đổi giá tự gợi ý tháng; mở form không đổi gì thì giữ giá', async () => {
  page('catalog');
  await until(() => $('offices').querySelector('.office'), 'danh mục');
  $('offices').querySelector('.office').click();
  const { elements } = $('officeForm');
  equal([elements.priceMonth.value, $('priceMonthLabel').hidden], ['', false]);
  elements.electricPrice.value = 3500; elements.electricPrice.oninput();
  equal(elements.priceMonth.value, addMonths(month, 1));
  $('officeForm').requestSubmit();
  await until(() => /3\.500/.test(text('offices')), 'giá mới trong danh mục');
});

test('Không vi phạm CSP', () => equal(violations, []));

test('Service worker: đủ file, đúng phiên bản', async () => {
  const source = await (await fetch('/service-worker.js')).text();
  ok(source.includes(`VERSION = '${APP_VERSION}'`), 'VERSION phải khớp APP_VERSION');
  const files = await (await fetch('/__files')).json();
  equal(files.filter(file => !source.includes(`'./${file}'`)), [], 'file thiếu trong ASSETS');
  await until(async () => (await caches.keys()).includes(`h-office-shell-${APP_VERSION}`), 'bộ nhớ offline');
});

test('Mất máy chủ hoàn toàn vẫn mở được ứng dụng', async () => {
  await navigator.serviceWorker.getRegistration('/');
  await fetch('/__offline', { method: 'POST' });
  try {
    await open();
    equal(text('appVersion'), APP_VERSION);
    page('catalog');
    await until(() => /P101/.test(text('offices')), 'dữ liệu khi offline');
  } finally { await fetch('/__online', { method: 'POST' }); }
});
