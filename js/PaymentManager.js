export class PaymentManager {
  constructor(database){this.database=database;}
  today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
  async setPaid(officeId,month,paid,date=null){
    if(typeof paid!=='boolean')throw Error('Trạng thái không hợp lệ.');
    if(paid){const d=new Date(date+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date||date>this.today())throw Error('Ngày thanh toán không hợp lệ.');}
    return this.database.updateBill(officeId,month,b=>({...b,paid,paidDate:paid?date:null}));
  }
}
