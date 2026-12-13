export class ReportManager {
  constructor(database){this.database=database;}
  async monthly(month){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Chọn tháng hợp lệ.');
    const [offices,bills]=await Promise.all([this.database.all('offices'),this.database.all('bills')]);
    const current=bills.filter(b=>b.month===month), outstanding=bills.filter(b=>b.month<=month&&!b.paid);
    const sum=(items,key='total')=>items.reduce((n,b)=>n+(b[key]??0),0);
    const rows=offices.map(o=>({office:o,bill:current.find(b=>b.officeId===o.id),debts:outstanding.filter(b=>b.officeId===o.id).sort((a,b)=>a.month.localeCompare(b.month))}));
    return {rows,count:current.length,total:sum(current),electric:sum(current,'electricTotal'),water:sum(current,'waterTotal'),rent:sum(current,'rent'),paid:sum(current.filter(b=>b.paid)),unpaid:sum(current.filter(b=>!b.paid)),prior:sum(outstanding.filter(b=>b.month<month)),debt:sum(outstanding)};
  }
}
