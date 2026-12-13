export class OfficeManager {
  constructor(database){this.database=database;}
  async list(){return (await this.database.all('offices')).sort((a,b)=>a.code.localeCompare(b.code,'vi',{numeric:true}));}
  async save(data,id=null){
    const code=data.code.trim().toUpperCase(),name=data.name.trim();
    if(!code||!name)throw Error('Nhập mã và tên văn phòng.');
    const values={};
    for(const key of ['initialElectric','initialWater','electricPrice','waterPrice','electricSurcharge']){
      if(String(data[key]).trim()===''||!Number.isFinite(Number(data[key]))||Number(data[key])<0)throw Error('Chỉ số, đơn giá và phụ phí phải là số không âm.');
      values[key]=Number(data[key]);
    }
    const offices=await this.list(),old=offices.find(o=>o.id===id);
    if(id&&!old)throw Error('Không tìm thấy văn phòng.');
    if(offices.some(o=>o.code===code&&o.id!==id))throw Error('Mã văn phòng đã tồn tại.');
    const bills=await this.database.all('bills');
    if(old&&bills.some(b=>b.officeId===id)){
      for(const key of Object.keys(values))if(values[key]!==old[key])throw Error('Văn phòng đã có hóa đơn. Không thể sửa thông số gốc tại đây.');
    }
    const rent=Number(data.rent??0);if(!Number.isSafeInteger(rent)||rent<0)throw Error("Tiền thuê phải là số nguyên không âm.");
    const office={...old,id:id||crypto.randomUUID(),code,name,...values,rent};
    await this.database.put('offices',office);return office;
  }
}
