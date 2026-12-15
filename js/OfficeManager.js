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
    const history=[...(old?.rentalHistory||[])];
    if(data.rentalStatus&&data.rentalStatus!=='UNKNOWN'){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(data.rentalMonth))throw Error("Chọn tháng hiệu lực.");const last=history.at(-1);if(!last||last.status!==data.rentalStatus||data.newTenant==='on'){if(bills.some(b=>b.officeId===id&&b.month>=data.rentalMonth))throw Error("Tháng hiệu lực phải sau kỳ đã lưu.");if(last&&data.rentalMonth<last.month)throw Error("Không thể đổi trạng thái về kỳ trước.");if(last?.month===data.rentalMonth)history.pop();history.push({month:data.rentalMonth,status:data.rentalStatus});}}
    const office={...old,rentalHistory:history,id:id||crypto.randomUUID(),code,name,...values,rent};
    await this.database.put('offices',office);return office;
  }
}
