const request = operation => new Promise((resolve, reject) => {
  operation.onsuccess = () => resolve(operation.result);
  operation.onerror = () => reject(operation.error);
});

/** Lớp truy cập IndexedDB. Mọi thao tác ghi đều đi qua một transaction. */
export class DatabaseManager {
  constructor(name = 'H_OFFICE') {
    this.name = name;
    this.opening = null;
    this.onChange = () => {};
  }

  open() {
    this.opening ??= this.#connect().catch(error => {
      this.opening = null;
      throw error;
    });
    return this.opening;
  }

  #connect() {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(this.name, 1);
      open.onupgradeneeded = () => this.#createStores(open.result);
      open.onerror = () => reject(open.error);
      open.onblocked = () => reject(Error('Hãy đóng các cửa sổ ứng dụng khác.'));
      open.onsuccess = () => {
        const db = open.result;
        const release = () => { this.opening = null; };
        db.onversionchange = () => { db.close(); release(); };
        db.onclose = release;
        resolve(db);
      };
    });
  }

  /** Chỉ tạo kho còn thiếu để lần nâng version sau không lỗi trên dữ liệu cũ. */
  #createStores(db) {
    const create = (name, keyPath) => db.objectStoreNames.contains(name) ? null : db.createObjectStore(name, { keyPath });
    create('offices', 'id');
    create('bills', ['officeId', 'month'])?.createIndex('month', 'month');
    create('settings', 'key');
    create('tariffs', ['officeId', 'effectiveMonth']);
  }

  /**
   * Chạy `work` trong một transaction; lỗi ở bất kỳ bước nào sẽ hoàn tác toàn bộ.
   * `work` chỉ được await các hàm của `api`, không await fetch hay timer.
   */
  async #transaction(stores, mode, work) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const store = name => tx.objectStore(name);
      const api = {
        all: name => request(store(name).getAll()),
        get: (name, key) => request(store(name).get(key)),
        put: (name, value) => request(store(name).put(value)),
        add: (name, value) => request(store(name).add(value)),
        remove: (name, key) => request(store(name).delete(key)),
        clear: name => request(store(name).clear()),
      };
      let result;
      let failure;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error || Error('Không lưu được dữ liệu.'));
      Promise.resolve().then(() => work(api)).then(value => { result = value; }, error => {
        failure = error;
        try { tx.abort(); } catch { reject(error); }
      });
    });
  }

  read(stores, work) { return this.#transaction(stores, 'readonly', work); }

  /** `notify: false` dùng cho dữ liệu kỹ thuật, không cần kích hoạt sao lưu. */
  async write(stores, work, { notify = true } = {}) {
    const result = await this.#transaction(stores, 'readwrite', work);
    if (notify) this.onChange();
    return result;
  }

  all(store) { return this.read([store], api => api.all(store)); }

  async getSetting(key) { return (await this.read(['settings'], api => api.get('settings', key)))?.value; }

  setSetting(key, value) {
    return this.write(['settings'], api => api.put('settings', { key, value }), { notify: false });
  }
}
