import { BACKUP_FORMAT, BACKUP_STORES, BACKUP_VERSION, validateBackup } from './BackupValidator.js';

export const LAST_EXPORT = 'lastBackupExport';
export const LAST_DRIVE = 'lastDriveBackup';

export class BackupManager {
  constructor(database) { this.database = database; }

  async snapshot() {
    const data = await this.database.read([...BACKUP_STORES], async tx => {
      const result = {};
      for (const store of BACKUP_STORES) result[store] = await tx.all(store);
      return result;
    });
    return { format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: new Date().toISOString(), data };
  }

  /** Tải dữ liệu hiện tại xuống máy; trả về thời điểm tạo. */
  async exportFile(prefix = 'HUYEN_HUNG_BACKUP') {
    const backup = await this.snapshot();
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${prefix}_${backup.createdAt.replace(/[:.]/g, '-')}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    await this.database.setSetting(LAST_EXPORT, backup.createdAt);
    return backup.createdAt;
  }

  validate(backup) {
    validateBackup(backup);
    if (!backup.data.offices.length) throw Error('File sao lưu không có văn phòng nào nên không thể phục hồi.');
    return backup;
  }

  /** Thay toàn bộ dữ liệu trong một transaction; lỗi thì dữ liệu cũ được giữ nguyên. */
  async restore(backup) {
    this.validate(backup);
    await this.database.write([...BACKUP_STORES], async tx => {
      const settings = new Map(backup.data.settings.map(item => [item.key, item]));
      for (const key of [LAST_EXPORT, LAST_DRIVE]) {
        // Mốc sao lưu thuộc về thiết bị này, không lấy từ file.
        const own = await tx.get('settings', key);
        if (own) settings.set(key, own); else settings.delete(key);
      }
      for (const store of BACKUP_STORES) {
        await tx.clear(store);
        const values = store === 'settings' ? settings.values() : backup.data[store];
        for (const value of values) await tx.add(store, value);
      }
    });
  }
}
