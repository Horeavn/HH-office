import { toDateKey } from '../core/utils.js';

const CLIENT_ID = '363420846258-2e2vqcp7oiksn6eks06gc88lvmrvt663.apps.googleusercontent.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const KEYS = Object.freeze({
  session: 'hhDriveSession', wanted: 'hhDriveWanted', email: 'hhDriveEmail', device: 'hhDeviceId', daily: 'hhDriveDailyFile',
});
const KEEP_DAYS = 30;
const KEEP_MONTHS = 12;
const EXPIRY_MARGIN = 60000;
const CONNECT_TIMEOUT = 300000;
const REQUEST_TIMEOUT = 60000;
const CONNECT_ERRORS = {
  popup_failed_to_open: 'Trình duyệt đã chặn cửa sổ Google. Hãy cho phép cửa sổ bật lên rồi bấm Kết nối lại.',
  popup_closed: 'Cửa sổ Google đã đóng trước khi kết nối xong.',
  access_denied: 'Anh/chị chưa cấp quyền Google Drive.',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Gmail coi địa chỉ có và không có dấu chấm là một. */
function normalizeEmail(value) {
  const [name, domain = ''] = value.trim().toLowerCase().split('@');
  return ['gmail.com', 'googlemail.com'].includes(domain) ? `${name.replaceAll('.', '')}@gmail.com` : `${name}@${domain}`;
}

/** Đăng nhập Google và thao tác file sao lưu trên Drive. Chỉ thấy file do chính ứng dụng tạo. */
export class DriveManager {
  constructor({ storage = localStorage, fetcher = (...args) => fetch(...args), connectTimeout = CONNECT_TIMEOUT } = {}) {
    this.storage = storage;
    this.fetcher = fetcher;
    this.connectTimeout = connectTimeout;
    this.token = null;
    this.expires = 0;
    this.connecting = null;
    this.onChange = () => {};
    this.#restoreSession();
  }

  get ready() { return !!globalThis.google?.accounts?.oauth2; }
  get remembered() { return this.storage.getItem(KEYS.wanted) === '1'; }
  get connected() { return !!this.token && Date.now() < this.expires - EXPIRY_MARGIN; }

  /** Địa chỉ Google đang dùng để sao lưu. */
  get account() { return this.storage.getItem(KEYS.email) || ''; }

  get deviceId() {
    let id = this.storage.getItem(KEYS.device);
    if (!id) {
      id = crypto.randomUUID().slice(0, 8);
      this.storage.setItem(KEYS.device, id);
    }
    return id;
  }

  #restoreSession() {
    try {
      const session = JSON.parse(this.storage.getItem(KEYS.session) || 'null');
      if (this.remembered && session?.token && session.expires > Date.now()) {
        this.token = session.token;
        this.expires = session.expires;
      }
    } catch { this.storage.removeItem(KEYS.session); }
  }

  #clearSession() {
    this.token = null;
    this.expires = 0;
    this.storage.removeItem(KEYS.session);
    this.onChange();
  }

  /**
   * Đăng nhập Google. Phải được gọi trực tiếp từ thao tác bấm để trình duyệt không chặn cửa sổ.
   * `email` là tài khoản bắt buộc dùng; chuỗi rỗng nghĩa là cho chọn tài khoản bất kỳ.
   * Phiên cũ được giữ nguyên cho đến khi đăng nhập mới thành công.
   * Trả về true khi đây là tài khoản mới hoặc vừa bật lại, tức là Drive có thể chưa có dữ liệu.
   */
  connect(email = this.account) {
    if (this.connecting) return this.connecting;
    const wanted = email.trim();
    if (wanted && !EMAIL_PATTERN.test(wanted)) return Promise.reject(Error('Địa chỉ Google không hợp lệ.'));
    if (!this.ready) return Promise.reject(Error('Google chưa tải được. Kiểm tra Internet rồi thử lại.'));
    this.connecting = this.#authorize(wanted).then(response => this.#accept(response, wanted))
      .finally(() => { this.connecting = null; this.onChange(); });
    this.onChange();
    return this.connecting;
  }

  /** Phản hồi đến sau khi hết giờ bị bỏ qua vì chưa có gì được ghi lại ở bước này. */
  #authorize(email) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Google không phản hồi. Hãy thử kết nối lại.')), this.connectTimeout);
      const fail = code => { clearTimeout(timer); reject(Error(CONNECT_ERRORS[code] || `Không kết nối được Google (${code || 'unknown'}).`)); };
      const client = google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPE,
        ...(email ? { login_hint: email } : {}),
        callback: response => {
          if (response.error || !response.access_token) return fail(response.error);
          if (!google.accounts.oauth2.hasGrantedAllScopes(response, SCOPE)) return fail('access_denied');
          clearTimeout(timer);
          return resolve(response);
        },
        error_callback: error => fail(error?.type),
      });
      client.requestAccessToken({ prompt: email ? '' : 'select_account' });
    });
  }

  /** Chỉ nhận phiên mới khi đúng tài khoản đã nhập, để dữ liệu không lên nhầm Drive. */
  async #accept(response, wanted) {
    const actual = await this.#identify(response.access_token);
    if (wanted && normalizeEmail(actual) !== normalizeEmail(wanted)) {
      throw Error(`Anh/chị vừa đăng nhập ${actual}, khác với địa chỉ ${wanted}. Muốn đổi tài khoản, hãy nhập địa chỉ mới trong Cài đặt.`);
    }
    // Bản cũ chưa ghi nhớ địa chỉ: không biết trước đó là tài khoản nào nên coi như mới.
    const isNew = !this.remembered || !this.account || normalizeEmail(this.account) !== normalizeEmail(actual);
    if (isNew) this.storage.removeItem(KEYS.daily);
    this.token = response.access_token;
    this.expires = Date.now() + Number(response.expires_in) * 1000;
    this.storage.setItem(KEYS.session, JSON.stringify({ token: this.token, expires: this.expires }));
    this.storage.setItem(KEYS.wanted, '1');
    this.storage.setItem(KEYS.email, actual);
    return isNew;
  }

  async #identify(token) {
    try {
      const response = await this.fetcher(`${API}/about?fields=user(emailAddress)`, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT), headers: { Authorization: `Bearer ${token}` },
      });
      const { user } = await response.json();
      if (response.ok && user?.emailAddress) return user.emailAddress;
    } catch { /* Báo lỗi chung bên dưới. */ }
    throw Error('Không kiểm tra được tài khoản Google Drive. Hãy thử kết nối lại.');
  }

  disconnect() {
    const { token } = this;
    for (const key of [KEYS.wanted, KEYS.email, KEYS.daily]) this.storage.removeItem(key);
    this.#clearSession();
    if (token) globalThis.google?.accounts?.oauth2?.revoke(token, () => {});
  }

  async #request(url, options = {}) {
    if (!this.connected) throw Error('Hãy kết nối lại Google Drive.');
    let response;
    try {
      response = await this.fetcher(url, {
        ...options,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT),
        headers: { ...options.headers, Authorization: `Bearer ${this.token}` },
      });
    } catch { throw Error('Không kết nối được Google Drive. Kiểm tra Internet.'); }
    if (response.status === 401) {
      this.#clearSession();
      throw Error('Phiên Google đã hết hạn. Hãy kết nối lại.');
    }
    if (!response.ok) throw Object.assign(Error(`Google Drive: HTTP ${response.status}`), { status: response.status });
    return response.status === 204 ? null : response.json();
  }

  #send(method, url, metadata, backup) {
    const boundary = `hh_${crypto.randomUUID()}`;
    const body = [
      `--${boundary}`, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(metadata),
      `--${boundary}`, 'Content-Type: application/json', '', JSON.stringify(backup),
      `--${boundary}--`, '',
    ].join('\r\n');
    return this.#request(`${url}?uploadType=multipart&fields=id,name`, {
      method, body, headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    });
  }

  #create(backup, automatic) {
    const stamp = backup.createdAt.replace(/[:.]/g, '-');
    return this.#send('POST', UPLOAD_API, {
      name: `HUYEN_HUNG_${automatic ? 'AUTO' : 'BACKUP'}_${stamp}_${this.deviceId}.json`,
      mimeType: 'application/json',
      appProperties: { hhBackup: '1', hhAuto: automatic ? '1' : '0', hhDevice: this.deviceId },
    }, backup);
  }

  uploadManual(backup) { return this.#create(backup, false); }

  /**
   * Mỗi thiết bị có một file tự động mỗi ngày, cập nhật tại chỗ sau từng lần lưu.
   * Trả về true khi vừa tạo file mới.
   */
  async uploadAutomatic(backup) {
    const date = toDateKey();
    const daily = this.#dailyFile();
    if (daily?.date === date) {
      try {
        await this.#send('PATCH', `${UPLOAD_API}/${encodeURIComponent(daily.id)}`, { trashed: false }, backup);
        return false;
      } catch (error) {
        if (![403, 404].includes(error.status)) throw error;
      }
    }
    const { id } = await this.#create(backup, true);
    this.storage.setItem(KEYS.daily, JSON.stringify({ date, id }));
    return true;
  }

  #dailyFile() {
    try { return JSON.parse(this.storage.getItem(KEYS.daily) || 'null'); } catch { return null; }
  }

  /** Dùng trước khi phục hồi, để bản trong ngày không bị dữ liệu phục hồi ghi đè. */
  startNewDailyFile() { this.storage.removeItem(KEYS.daily); }

  async list() {
    const files = [];
    let pageToken = '';
    do {
      const query = new URLSearchParams({
        q: "trashed = false and appProperties has { key='hhBackup' and value='1' }",
        fields: 'nextPageToken,files(id,name,createdTime,modifiedTime,appProperties)',
        orderBy: 'modifiedTime desc',
        pageSize: '100',
        ...(pageToken ? { pageToken } : {}),
      });
      const page = await this.#request(`${API}/files?${query}`);
      files.push(...(page.files || []));
      pageToken = page.nextPageToken;
    } while (pageToken);
    return files;
  }

  /** File tự động quá hạn của riêng thiết bị này: giữ 30 ngày gần nhất và 12 tháng, mỗi tháng một bản. */
  expired(files) {
    const own = files.filter(file => file.appProperties?.hhAuto === '1' && file.appProperties.hhDevice === this.deviceId)
      .sort((a, b) => b.createdTime.localeCompare(a.createdTime));
    const days = new Set();
    const months = new Set();
    return own.filter(file => {
      const day = toDateKey(new Date(file.createdTime));
      const month = day.slice(0, 7);
      const firstOfMonth = !months.has(month);
      months.add(month);
      if (days.has(day) || days.size < KEEP_DAYS) { days.add(day); return false; }
      return !(firstOfMonth && months.size <= KEEP_MONTHS);
    });
  }

  async prune() {
    for (const file of this.expired(await this.list())) {
      await this.#request(`${API}/files/${encodeURIComponent(file.id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }),
      });
    }
  }

  download(id) { return this.#request(`${API}/files/${encodeURIComponent(id)}?alt=media`); }
}
