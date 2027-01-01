import { LAST_DRIVE } from './BackupManager.js';

const PENDING_KEY = 'hhAutoPending';
const RETRY_INTERVAL = 60000;

/**
 * Tự động đưa dữ liệu lên Drive sau mỗi lần lưu.
 * Dấu "chờ sao lưu" nằm trong localStorage nên không mất khi đóng ứng dụng.
 */
export class SyncManager {
  constructor({ database, backup, drive, storage = localStorage, isOnline = () => navigator.onLine }) {
    Object.assign(this, { database, backup, drive, storage, isOnline });
    this.queue = Promise.resolve();
    this.flushing = null;
    this.working = false;
    this.error = '';
    this.savedAt = null;
    this.listeners = new Set();
    database.onChange = () => this.markChanged();
    drive.onChange = () => this.#emit();
  }

  get pending() { return !!this.storage.getItem(PENDING_KEY); }

  subscribe(listener) { this.listeners.add(listener); listener(this); }
  #emit() { this.listeners.forEach(listener => listener(this)); }

  start() {
    const retry = () => { this.#emit(); void this.flush(); };
    window.addEventListener('online', retry);
    window.addEventListener('offline', () => this.#emit());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) retry(); });
    setInterval(retry, RETRY_INTERVAL);
    retry();
  }

  markChanged() {
    this.storage.setItem(PENDING_KEY, crypto.randomUUID());
    this.#emit();
    void this.flush();
  }

  /** Gọi ngay khi bấm nút Lưu: gia hạn phiên Google trong lúc trình duyệt còn cho mở cửa sổ. */
  authorizeFromClick() {
    if (!this.drive.remembered || this.drive.connected || !this.drive.ready || !this.isOnline()) return;
    this.connect().catch(() => {});
  }

  async connect(email) {
    let isNewAccount;
    try {
      isNewAccount = await this.drive.connect(email);
      this.error = '';
    } catch (error) {
      this.error = error.message;
      throw error;
    } finally { this.#emit(); }
    // Vừa bật lại hoặc đổi tài khoản: Drive có thể chưa có gì, nên luôn gửi một bản.
    if (isNewAccount && (await this.database.all('offices')).length) {
      this.markChanged();
    } else void this.flush();
  }

  /** Các thao tác Drive chạy lần lượt để không chồng lên nhau. */
  exclusive(task) {
    const run = this.queue.then(async () => {
      this.working = true;
      this.#emit();
      try { return await task(); } finally { this.working = false; this.#emit(); }
    });
    this.queue = run.catch(() => {});
    return run;
  }

  /** Trả về true nếu mọi thay đổi đã có trên Drive. */
  flush() {
    this.flushing ??= this.#flush().finally(() => { this.flushing = null; });
    return this.flushing;
  }

  async #flush() {
    while (this.pending) {
      if (this.drive.connecting) await this.drive.connecting.catch(() => {});
      if (!this.isOnline() || !this.drive.connected) return false;
      try { await this.exclusive(() => this.#upload()); } catch (error) {
        this.error = error.message;
        this.#emit();
        return false;
      }
    }
    return true;
  }

  async #upload() {
    const marker = this.storage.getItem(PENDING_KEY);
    const snapshot = await this.backup.snapshot();
    const created = await this.drive.uploadAutomatic(snapshot);
    await this.#markSaved(snapshot.createdAt);
    if (this.storage.getItem(PENDING_KEY) === marker) this.storage.removeItem(PENDING_KEY);
    // Dọn bản cũ là việc phụ: lỗi ở đây không làm bản sao lưu vừa tạo thất bại.
    if (created) await this.drive.prune().catch(error => console.warn('Chưa dọn được bản cũ:', error));
  }

  async #markSaved(createdAt) {
    await this.database.setSetting(LAST_DRIVE, createdAt);
    this.savedAt = createdAt;
    this.error = '';
  }

  uploadManual() {
    return this.exclusive(async () => {
      const snapshot = await this.backup.snapshot();
      await this.drive.uploadManual(snapshot);
      await this.#markSaved(snapshot.createdAt);
    });
  }

  /** Trạng thái duy nhất mà giao diện hiển thị. */
  status() {
    if (this.drive.connecting) return { kind: 'working', text: 'Đang kết nối Google Drive…' };
    if (this.working) return { kind: 'working', text: 'Đang lưu lên Google Drive…' };
    if (!this.drive.remembered) {
      return { kind: 'warning', text: this.error || 'Chưa bật tự động lưu Google Drive. Dữ liệu chỉ nằm trên máy này.', action: 'Kết nối Google Drive' };
    }
    if (this.pending) {
      if (!this.isOnline()) return { kind: 'warning', text: 'Đang mất mạng. Dữ liệu đã lưu trên máy và sẽ tự lên Drive khi có mạng.' };
      if (!this.drive.connected) return { kind: 'warning', text: this.error || 'Có dữ liệu chưa lên Google Drive.', action: 'Kết nối lại và lưu' };
      return { kind: 'warning', text: `Chưa lưu được lên Drive, sẽ tự thử lại. ${this.error}`.trim() };
    }
    return { kind: 'ok', text: `Dữ liệu đã được lưu trên Google Drive${this.drive.account ? ` (${this.drive.account})` : ''}.` };
  }
}
