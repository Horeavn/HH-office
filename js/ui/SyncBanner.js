import { $ } from './dom.js';

/** Thanh trạng thái Google Drive, hiện ở mọi trang. */
export class SyncBanner {
  constructor(sync) {
    this.sync = sync;
    $('syncAction').onclick = () => sync.connect().catch(() => {});
    sync.subscribe(() => this.render());
  }

  render() {
    const { kind, text, action } = this.sync.status();
    $('syncBanner').dataset.kind = kind;
    $('syncText').textContent = text;
    $('syncAction').hidden = !action;
    $('syncAction').textContent = action || '';
  }
}
