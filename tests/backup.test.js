import { equal, fails, ok, test, wait } from './harness.js';
import { FORM, setup } from './fixtures.js';
import { BackupManager, LAST_DRIVE } from '../js/backup/BackupManager.js';
import { DriveManager } from '../js/backup/DriveManager.js';
import { SyncManager } from '../js/backup/SyncManager.js';

class MemoryStorage {
  #items = new Map();
  getItem(key) { return this.#items.get(key) ?? null; }
  setItem(key, value) { this.#items.set(key, String(value)); }
  removeItem(key) { this.#items.delete(key); }
}

async function sample() {
  const env = setup();
  const office = await env.offices.save({ ...FORM, code: 'A' });
  await env.billing.save(office.id, '2026-01', { electric: '20', water: '15', meters: { electric: { end: '130', start: '0' } } });
  return { ...env, office, backup: new BackupManager(env.database) };
}

/** Drive giả lập: lưu file trong bộ nhớ. */
function fakeDrive({ connected = true } = {}) {
  const storage = new MemoryStorage();
  storage.setItem('hhDriveWanted', '1');
  if (connected) storage.setItem('hhDriveSession', JSON.stringify({ token: 't', expires: Date.now() + 3600000 }));
  const server = { files: new Map(), calls: [], status: 200, online: true };
  const fetcher = async (url, { method = 'GET', body } = {}) => {
    server.calls.push(method);
    if (server.status !== 200) return new Response('{}', { status: server.status });
    const id = decodeURIComponent(new URL(url).pathname.split('/files/')[1] || '') || `f${server.files.size + 1}`;
    if (method === 'PATCH' && !server.files.has(id)) return new Response('{}', { status: 404 });
    if (method !== 'GET') server.files.set(id, body);
    return Response.json(method === 'GET' ? { files: [] } : { id });
  };
  return { storage, server, drive: new DriveManager({ storage, fetcher }) };
}

test('Sao lưu rồi phục hồi giữ nguyên dữ liệu', async () => {
  const { backup, database, billing, office } = await sample();
  const snapshot = JSON.parse(JSON.stringify(await backup.snapshot()));
  await billing.voidBill(office.id, '2026-01', 'thử');
  ok(backup.validate(JSON.parse(JSON.stringify(await backup.snapshot()))), 'bản có nhật ký hủy phải hợp lệ');
  await backup.restore(snapshot);
  equal(await database.all('bills'), snapshot.data.bills);
  equal(await database.all('offices'), snapshot.data.offices);
});

test('Chấp nhận file sao lưu của V1.0 và V1.1.1', async () => {
  const { backup } = await sample();
  const snapshot = await backup.snapshot();
  for (const bill of snapshot.data.bills) for (const key of ['chargeable', 'officeCode', 'officeName', 'paidDate', 'payments']) delete bill[key];
  ok(backup.validate(snapshot), 'V1.1.1');
  const [bill] = snapshot.data.bills;
  Object.assign(bill, { newElectric: 150 });
  for (const key of ['meters', 'alerts', 'reason', 'rentalStatus', 'rentalStart']) delete bill[key];
  delete snapshot.data.offices[0].rentalHistory;
  ok(backup.validate(snapshot), 'V1.0');
});

test('M3: từ chối file hỏng và giữ dữ liệu cũ', async () => {
  const { backup, database } = await sample();
  const original = await backup.snapshot();
  const broken = {
    'lịch sử thuê': data => { data.offices[0].rentalHistory = 'abc'; },
    'cảnh báo': data => { data.bills[0].alerts = 5; },
    'lượng tiêu thụ': data => { data.bills[0].electricUsed = 99; },
    'tổng tiền': data => { data.bills[0].total += 1; },
    'chỉ số': data => { data.bills[0].meters = {}; },
    'bảng giá': data => { data.tariffs.push({ officeId: data.offices[0].id, effectiveMonth: '2026-02' }); },
    'không có văn phòng nào': data => { data.offices = []; data.bills = []; },
  };
  for (const [detail, damage] of Object.entries(broken)) {
    const copy = structuredClone(original);
    damage(copy.data);
    await fails(() => backup.restore(copy), new RegExp(detail));
  }
  equal(await database.all('bills'), original.data.bills);
});

test('Sao lưu các lần trả; từ chối số tiền không khớp', async () => {
  const { backup, database, office, payment } = await sample();
  await payment.pay(office.id, '2026-01', { amount: 1000, date: '2026-01-20' });
  const snapshot = JSON.parse(JSON.stringify(await backup.snapshot()));
  await backup.restore(snapshot);
  equal((await database.all('bills'))[0].payments[0].amount, 1000);
  for (const damage of [
    bill => { bill.payments[0].amount = bill.total + 1; },
    bill => { bill.payments[0].amount = -1; }, bill => { bill.payments = 'x'; },
  ]) {
    const copy = structuredClone(snapshot);
    damage(copy.data.bills[0]);
    await fails(() => backup.validate(copy), /thanh toán/);
  }
});

test('Lưu dữ liệu là tự lên Drive, trong ngày chỉ một file', async () => {
  const { database, backup, office, payment } = await sample();
  const { drive, storage, server } = fakeDrive();
  const sync = new SyncManager({ database, backup, drive, storage, isOnline: () => server.online });
  await payment.pay(office.id, '2026-01', { date: '2026-01-20' });
  ok(await sync.flush(), 'phải lưu được');
  await payment.cancel(office.id, '2026-01', (await database.all('bills'))[0].payments[0].id);
  ok(await sync.flush(), 'phải lưu được lần hai');
  equal([server.files.size, sync.pending, sync.status().kind], [1, false, 'ok']);
  ok([...server.files.values()][0].includes('"paid":false'), 'file chứa thay đổi cuối cùng');
  ok(await database.getSetting(LAST_DRIVE), 'ghi mốc thời gian');
  drive.startNewDailyFile();
  sync.markChanged();
  await sync.flush();
  equal(server.files.size, 2, 'sau phục hồi dùng file mới');
});

test('Mất mạng, lỗi Drive, hết phiên: dữ liệu chờ và tự lên sau', async () => {
  const { database, backup, office, payment } = await sample();
  const { drive, storage, server } = fakeDrive();
  const sync = new SyncManager({ database, backup, drive, storage, isOnline: () => server.online });
  server.online = false;
  await payment.pay(office.id, '2026-01', { date: '2026-01-20' });
  equal([await sync.flush(), sync.pending], [false, true]);
  server.online = true;
  server.status = 500;
  equal([await sync.flush(), sync.pending], [false, true]);
  server.status = 200;
  equal([await sync.flush(), sync.pending], [true, false]);
  server.status = 401;
  await payment.cancel(office.id, '2026-01', (await database.all('bills'))[0].payments[0].id);
  await sync.flush();
  equal([sync.pending, drive.connected, sync.status().action], [true, false, 'Kết nối lại và lưu']);
});

test('File trong ngày bị xóa trên Drive thì tạo lại', async () => {
  const { database, backup } = await sample();
  const { drive, storage, server } = fakeDrive();
  const sync = new SyncManager({ database, backup, drive, storage, isOnline: () => true });
  sync.markChanged(); await sync.flush();
  server.files.clear();
  sync.markChanged();
  equal([await sync.flush(), server.files.size], [true, 1]);
});

/** Google giả lập: `actual` là tài khoản người dùng thật sự đăng nhập. */
async function withGoogle(run, { actual = () => 'a@gmail.com', delay = 0 } = {}) {
  const requests = [];
  globalThis.google = { accounts: { oauth2: {
    hasGrantedAllScopes: () => true, revoke: () => {},
    initTokenClient: config => ({ requestAccessToken: ({ prompt }) => {
      requests.push([config.login_hint, prompt]);
      setTimeout(() => config.callback({ access_token: actual(), expires_in: 3600 }), delay);
    } }),
  } } };
  const storage = new MemoryStorage();
  const drive = new DriveManager({ storage, connectTimeout: 100,
    fetcher: async (url, { headers }) => Response.json({ user: { emailAddress: headers.Authorization.slice(7) } }) });
  try { await run({ drive, storage, requests }); } finally { delete globalThis.google; }
}

test('Drive: nhập địa chỉ, đổi tài khoản, từ chối đăng nhập nhầm', async () => {
  let actual = 'ten.a@gmail.com';
  await withGoogle(async ({ drive, requests, storage }) => {
    await fails(() => drive.connect('khong-hop-le'), /không hợp lệ/);
    equal([await drive.connect('tena@gmail.com'), drive.account], [true, 'ten.a@gmail.com']);
    equal(await drive.connect(), false, 'gia hạn cùng tài khoản');
    storage.setItem('hhDriveDailyFile', '{"date":"x","id":"cũ"}');
    await fails(() => drive.connect('b@gmail.com'), /khác với địa chỉ/);
    equal([drive.account, drive.connected], ['ten.a@gmail.com', true], 'giữ tài khoản cũ khi đổi thất bại');
    actual = 'b@gmail.com';
    equal([await drive.connect('b@gmail.com'), drive.account, storage.getItem('hhDriveDailyFile')], [true, 'b@gmail.com', null]);
    equal(await drive.connect(''), false);
    equal(requests.at(-1), [null, 'select_account']);
  }, { actual: () => actual });
});

test('N-2: phản hồi Google đến sau khi hết giờ bị bỏ qua', async () => {
  await withGoogle(async ({ drive }) => {
    await fails(() => drive.connect(''), /không phản hồi/);
    await wait(150);
    equal([drive.connected, drive.remembered], [false, false]);
  }, { delay: 180 });
});

test('Sao lưu văn phòng chỉ dùng điện; từ chối cờ sai', async () => {
  const { offices, billing, backup } = await sample();
  const office = await offices.save({ ...FORM, code: 'B', usesWater: undefined });
  await billing.save(office.id, '2026-01', { electric: '150', water: '' });
  const snapshot = JSON.parse(JSON.stringify(await backup.snapshot()));
  ok(backup.validate(snapshot), 'hợp lệ');
  snapshot.data.bills[0].usesWater = 'x';
  await fails(() => backup.validate(snapshot), /loại sử dụng/);
});

test('M2, M7: dọn theo ngày, tháng và chỉ trên thiết bị này', () => {
  const { drive } = fakeDrive();
  const file = (day, device = drive.deviceId, hhAuto = '1') => ({
    id: day, createdTime: new Date(2026, 11, 31 - day, 12).toISOString(), appProperties: { hhAuto, hhDevice: device },
  });
  const days = Array.from({ length: 500 }, (_, index) => file(index));
  const expired = new Set(drive.expired(days).map(item => item.id));
  ok(days.slice(0, 30).every(item => !expired.has(item.id)), 'giữ 30 ngày gần nhất');
  equal(days.length - expired.size, 30 + 11, 'thêm một bản cho mỗi tháng trong 11 tháng trước đó');
  equal(drive.expired([...days.map(item => ({ ...item, appProperties: { hhAuto: '1', hhDevice: 'khac' } })), file(400, drive.deviceId, '0')]), []);
});
