export class DatabaseManager {
  constructor(name = 'H_OFFICE') { this.name = name; this.db = null; }
  async open() {
    if (this.db) return this.db;
    this.db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(this.name, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('offices', {keyPath:'id'});
        const bills = db.createObjectStore('bills', {keyPath:['officeId','month']});
        bills.createIndex('month','month');
        db.createObjectStore('settings', {keyPath:'key'});
        db.createObjectStore('tariffs', {keyPath:['officeId','effectiveMonth']});
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Hãy đóng các cửa sổ ứng dụng khác.'));
    });
    this.db.onversionchange = () => { this.db.close(); this.db = null; };
    return this.db;
  }
  async all(store) {
    const db = await this.open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(store,'readonly');
      const req=tx.objectStore(store).getAll();
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }
  async add(store,value) {
    const db=await this.open();
    return new Promise((resolve,reject)=>{const tx=db.transaction(store,"readwrite");tx.objectStore(store).add(value);tx.oncomplete=()=>{if(store!=='settings')this.onChange?.();resolve(value);};tx.onabort=()=>reject(tx.error||Error("Không lưu được hóa đơn."));});
  }
  async put(store,value) {
    const db=await this.open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(store,'readwrite');
      tx.objectStore(store).put(value);
      tx.oncomplete=()=>{if(store!=='settings')this.onChange?.();resolve(value);};
      tx.onabort=()=>reject(tx.error||new Error('Không lưu được dữ liệu.'));
      tx.onerror=()=>reject(tx.error);
    });
  }
  async updateBill(officeId,month,update){
    const db=await this.open();
    return new Promise((resolve,reject)=>{const tx=db.transaction('bills','readwrite'),store=tx.objectStore('bills');let result,error;const req=store.get([officeId,month]);req.onsuccess=()=>{try{if(!req.result)throw Error('Không tìm thấy hóa đơn.');result=update(req.result);store.put(result);}catch(e){error=e;tx.abort();}};tx.oncomplete=()=>{this.onChange?.();resolve(result);};tx.onabort=()=>reject(error||tx.error||Error('Không lưu được thanh toán.'));});
  }
}
