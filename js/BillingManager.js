import {ConsumptionManager} from './ConsumptionManager.js';
export class BillingManager {
  constructor(database){this.database=database;}
  async context(id,month){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Chọn tháng hợp lệ.');
    const office=(await this.database.all('offices')).find(o=>o.id===id);
    if(!office)throw Error('Chọn văn phòng.');
    const bills=(await this.database.all('bills')).filter(b=>b.officeId===id).sort((a,b)=>a.month.localeCompare(b.month));
    const existing=bills.find(b=>b.month===month), previous=bills.filter(b=>b.month<month).at(-1);
    if(!existing&&bills.some(b=>b.month>month))throw Error('Không thể chèn kỳ trước hóa đơn đã lưu.');
    if(!existing&&previous){const [y,m]=previous.month.split('-').map(Number);const next=`${m===12?y+1:y}-${String(m===12?1:m+1).padStart(2,'0')}`;if(month!==next)throw Error('Nhập kỳ kế tiếp: '+next);}
    const rental=ConsumptionManager.status(office,month);
    return {rentalStatus:rental.status,rentalStart:rental.month,history:bills.filter(b=>b.month<month),rent:existing?(existing.rent??0):(office.rent??0),officeId:id,month,oldElectric:existing?.oldElectric??previous?.newElectric??office.initialElectric,oldWater:existing?.oldWater??previous?.newWater??office.initialWater,electricPrice:existing?.electricPrice??office.electricPrice,waterPrice:existing?.waterPrice??office.waterPrice,electricSurcharge:existing?.electricSurcharge??office.electricSurcharge,existing};
  }
  calculate(c,e,w,rent=c.rent??0,meters={},reason=""){
    rent=Number(rent);if(!Number.isSafeInteger(rent)||rent<0)throw Error("Tiền thuê phải là số nguyên không âm.");
    if(String(e).trim()===''||String(w).trim()==='')throw Error('Nhập đủ hai chỉ số mới.');
    e=Number(e);w=Number(w);if(!Number.isFinite(e)||!Number.isFinite(w)||e<0||w<0)throw Error('Chỉ số mới không được nhỏ hơn chỉ số cũ.');
    const electricUsed=ConsumptionManager.meter(c.oldElectric,e,meters.electric),waterUsed=ConsumptionManager.meter(c.oldWater,w,meters.water);
    const electricBase=Math.round(electricUsed*c.electricPrice),surcharge=Math.round(electricUsed*c.electricPrice*c.electricSurcharge/100),waterTotal=Math.round(waterUsed*c.waterPrice),electricTotal=electricBase+surcharge,total=electricTotal+waterTotal+rent;
    if(!Number.isSafeInteger(total))throw Error('Số tiền vượt giới hạn.');
    const {existing,history,...fields}=c;const alerts=ConsumptionManager.alerts(c,{electricUsed,waterUsed});return {...fields,meters,alerts,reason,rent,newElectric:e,newWater:w,electricUsed,waterUsed,electricBase,surcharge,electricTotal,waterTotal,total,paid:false,createdAt:new Date().toISOString()};
  }
  async save(id,month,e,w,rent,meters,reason){const c=await this.context(id,month);if(c.existing)throw Error('Kỳ này đã có hóa đơn.');const bill=this.calculate(c,e,w,rent,meters,reason);if(bill.alerts.length&&!bill.reason.trim())throw Error("Nhập lý do bất thường hoặc ghi chưa kiểm tra.");await this.database.add('bills',bill);return bill;}
}
