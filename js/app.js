import { APP_VERSION } from './core/version.js';
import { DatabaseManager } from './core/DatabaseManager.js';
import { toDateKey, formatDate } from './core/utils.js';
import { BillingManager } from './domain/BillingManager.js';
import { OfficeManager } from './domain/OfficeManager.js';
import { PaymentManager } from './domain/PaymentManager.js';
import { ReportManager } from './domain/ReportManager.js';
import { BackupManager } from './backup/BackupManager.js';
import { DriveManager } from './backup/DriveManager.js';
import { SyncManager } from './backup/SyncManager.js';
import { CatalogPage } from './ui/CatalogPage.js';
import { ReadingPage } from './ui/ReadingPage.js';
import { ReportPage } from './ui/ReportPage.js';
import { SettingsPage } from './ui/SettingsPage.js';
import { SyncBanner } from './ui/SyncBanner.js';
import { $ } from './ui/dom.js';

/** Khởi tạo các thành phần và điều hướng giữa các trang. */
class App {
  constructor() {
    const database = new DatabaseManager();
    const offices = new OfficeManager(database);
    const billing = new BillingManager(database);
    const backup = new BackupManager(database);
    const drive = new DriveManager();
    this.sync = new SyncManager({ database, backup, drive });
    this.banner = new SyncBanner(this.sync);
    this.pages = {
      catalog: new CatalogPage({ offices, sync: this.sync, onChange: () => this.pages.catalog.show() }),
      reading: new ReadingPage({ offices, billing, sync: this.sync }),
      summary: new ReportPage({ report: new ReportManager(database), payment: new PaymentManager(database), sync: this.sync }),
      settings: new SettingsPage({ database, backup, drive, sync: this.sync, billing, onRestored: () => this.pages.catalog.show() }),
    };
  }

  start() {
    $('appVersion').textContent = APP_VERSION;
    document.querySelectorAll('[data-page]').forEach(button => { button.onclick = () => this.show(button.dataset.page); });
    this.#updateCalendar();
    setInterval(() => this.#updateCalendar(), 30000);
    this.sync.start();
    void navigator.storage?.persist?.().catch(() => {});
    navigator.serviceWorker?.register('./service-worker.js', { updateViaCache: 'none' })
      .then(registration => registration.update()).catch(console.warn);
  }

  show(id) {
    document.querySelectorAll('.page').forEach(page => { page.hidden = page.id !== id; });
    window.scrollTo(0, 0);
    void this.pages[id]?.show();
  }

  #updateCalendar() {
    const now = new Date();
    const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'long' }).format(now);
    $('calendarWeekday').textContent = weekday.charAt(0).toLocaleUpperCase('vi-VN') + weekday.slice(1);
    $('month').textContent = formatDate(toDateKey(now));
  }
}

new App().start();
