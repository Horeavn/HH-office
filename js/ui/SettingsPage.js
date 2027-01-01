import { formatDateTime, formatMoney, formatMonth } from '../core/utils.js';
import { LAST_DRIVE, LAST_EXPORT } from '../backup/BackupManager.js';
import { $, el, runAction, setMessage } from './dom.js';

export class SettingsPage {
  constructor({ database, backup, drive, sync, billing, onRestored }) {
    Object.assign(this, { database, backup, drive, sync, billing, onRestored });
    this.busy = false;
    $('backupExport').onclick = () => this.#run('backupStatus', () => this.#export());
    $('backupRestore').onclick = () => this.#run('backupStatus', () => this.#restoreFile());
    $('driveConnect').onclick = () => this.#run('driveStatus', () => this.#connect());
    $('driveEmail').oninput = () => this.#renderDrive();
    $('driveUpload').onclick = () => this.#run('driveStatus', async () => {
      await sync.uploadManual();
      await this.#listFiles();
      return 'Đã tạo một bản sao lưu riêng trên Google Drive.';
    });
    $('driveList').onclick = () => this.#run('driveStatus', () => this.#listFiles());
    $('driveRestore').onclick = () => this.#run('driveStatus', () => this.#restoreDrive());
    $('driveDisconnect').onclick = () => {
      drive.disconnect();
      $('driveFiles').replaceChildren();
      this.#renderDrive();
      setMessage($('driveStatus'), 'Đã ngắt kết nối. Dữ liệu sẽ không tự lưu lên Drive nữa.');
    };
    $('driveFiles').onchange = () => this.#renderDrive();
    sync.subscribe(() => this.#renderDrive());
  }

  async show() {
    try {
      const [exported, uploaded, voided, persisted] = await Promise.all([
        this.database.getSetting(LAST_EXPORT), this.database.getSetting(LAST_DRIVE),
        this.billing.voidedBills(), navigator.storage?.persisted?.() ?? false,
      ]);
      $('backupLast').textContent = exported ? `Lần xuất file gần nhất: ${formatDateTime(exported)}` : 'Chưa xuất file sao lưu lần nào.';
      $('driveLast').textContent = uploaded ? `Lưu lên Drive gần nhất: ${formatDateTime(uploaded)}` : 'Chưa lưu lên Drive lần nào.';
      $('storageInfo').textContent = persisted
        ? 'Trình duyệt đã đồng ý giữ dữ liệu lâu dài trên máy.'
        : 'Trình duyệt có thể tự dọn dữ liệu khi máy đầy. Hãy luôn bật Google Drive.';
      $('voidedList').replaceChildren(...(voided.length ? voided.map(item => el('p', {
        textContent: `${item.officeCode || '?'} · kỳ ${formatMonth(item.bill.month)} · ${formatMoney(item.bill.total)} · hủy ${formatDateTime(item.voidedAt)} · ${item.reason}`,
      })) : ['Chưa có hóa đơn nào bị hủy.']));
    } catch (error) { setMessage($('backupStatus'), error.message, true); }
  }

  /** Mỗi lúc chỉ chạy một thao tác sao lưu hoặc phục hồi. */
  async #run(statusId, action) {
    if (this.busy) return;
    this.busy = true;
    this.#renderDrive();
    try {
      const message = await runAction([$('backupExport'), $('backupRestore'), $('backupFile')], $(statusId), action);
      if (message) setMessage($(statusId), message);
    } finally {
      this.busy = false;
      this.#renderDrive();
      await this.show();
    }
  }

  #renderDrive() {
    const { connected, remembered, connecting, account } = this.drive;
    const locked = this.busy || this.sync.working || !!connecting;
    $('driveConnection').textContent = connected ? 'Đang kết nối. Mọi thay đổi sẽ tự lưu lên Drive.'
      : remembered ? 'Đã bật tự động lưu. Phiên Google sẽ được gia hạn khi bấm Lưu hoặc Kết nối lại.' : 'Chưa kết nối Google Drive.';
    if (this.shownAccount !== account) { $('driveEmail').value = account; this.shownAccount = account; }
    const changed = remembered && $('driveEmail').value.trim().toLowerCase() !== account.toLowerCase();
    $('driveConnect').textContent = changed ? 'Đổi sang tài khoản này' : remembered ? 'Kết nối lại Google Drive' : 'Đăng nhập Google Drive';
    $('driveConnect').hidden = connected && !changed;
    $('driveEmail').disabled = $('driveConnect').disabled = locked;
    $('driveDisconnect').disabled = locked || !remembered;
    for (const id of ['driveUpload', 'driveList', 'driveFiles']) $(id).disabled = locked || !connected;
    $('driveRestore').disabled = locked || !connected || !$('driveFiles').value;
  }

  async #connect() {
    await this.sync.connect($('driveEmail').value);
    $('driveEmail').value = this.drive.account;
    return `Đang dùng ${this.drive.account}. ${await this.#listFiles()}`;
  }

  async #listFiles() {
    const files = await this.sync.exclusive(() => this.drive.list());
    $('driveFiles').replaceChildren(new Option('Chọn bản sao lưu', ''), ...files.map(file => {
      const { hhAuto, hhDevice } = file.appProperties || {};
      const device = !hhDevice ? 'bản cũ' : hhDevice === this.drive.deviceId ? 'máy này' : `máy khác ${hhDevice}`;
      return new Option(`${formatDateTime(file.modifiedTime || file.createdTime)} · ${hhAuto === '1' ? 'tự động' : 'thủ công'} · ${device}`, file.id);
    }));
    return files.length ? `Có ${files.length} bản sao lưu.` : 'Chưa có bản sao lưu trên Drive.';
  }

  async #export() {
    await this.backup.exportFile();
    return 'Đã yêu cầu tải file sao lưu. Hãy kiểm tra thư mục tải xuống.';
  }

  async #restoreFile() {
    const [file] = $('backupFile').files;
    if (!file) throw Error('Chọn file sao lưu JSON.');
    let content;
    try { content = JSON.parse(await file.text()); } catch { throw Error('Không đọc được file JSON.'); }
    const message = await this.#restore(content);
    $('backupFile').value = '';
    return message;
  }

  async #restoreDrive() {
    const id = $('driveFiles').value;
    return this.#restore(await this.sync.exclusive(() => this.drive.download(id)));
  }

  async #restore(content) {
    const { createdAt, data } = this.backup.validate(content);
    const question = `Bản sao lưu lúc ${formatDateTime(createdAt)} có ${data.offices.length} văn phòng, ${data.bills.length} hóa đơn.\n\n`
      + 'Phục hồi sẽ thay thế toàn bộ dữ liệu trên máy này. Ứng dụng sẽ tải dữ liệu hiện tại xuống máy trước. Tiếp tục?';
    if (!confirm(question)) return 'Đã hủy phục hồi. Dữ liệu không thay đổi.';
    if ((await this.database.all('offices')).length) await this.backup.exportFile('HUYEN_HUNG_TRUOC_PHUC_HOI');
    await this.sync.exclusive(async () => {
      this.drive.startNewDailyFile();
      await this.backup.restore(content);
    });
    await this.onRestored();
    return 'Phục hồi dữ liệu thành công. Dữ liệu trước đó đã được tải xuống máy.';
  }
}
