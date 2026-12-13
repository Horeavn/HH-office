export class PdfManager {
  money(n){return Number(n??0).toLocaleString('vi-VN')+' đ';}
  month(m){return m.split('-').reverse().join('/');}
  print(office,bill,debts){
    const w=window.open('','_blank');if(!w)throw Error('Vui lòng cho phép mở cửa sổ in.');
    const d=w.document;d.open();d.write('<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Thông báo thanh toán</title><style>@page{size:A4;margin:18mm}body{font:15px Arial,sans-serif;color:#102a43;max-width:720px;margin:24px auto;padding:0 12px}header{text-align:center}h1{font-size:24px}h2{font-size:20px}table{border-collapse:collapse;width:100%;margin:20px 0}td,th{padding:9px;border-bottom:1px solid #ccd5df;text-align:left}td:last-child,th:last-child{text-align:right}.total{font-size:20px;font-weight:bold}button{padding:12px;background:#102a43;color:white;border:0;border-radius:6px}@media print{button{display:none}body{margin:0;padding:0}}</style></head><body></body></html>');d.close();
    const add=(tag,text,parent=d.body)=>{const el=d.createElement(tag);el.textContent=text;parent.append(el);return el;};
    const h=add('header','');add('h1','THÔNG BÁO THANH TOÁN',h);add('p','Tháng '+this.month(bill.month),h);
    add('p','Văn phòng: '+office.code+' · '+office.name);
    const t=add('table','');const row=(a,b)=>{const r=add('tr','',t);add('td',a,r);add('td',b,r);};
    row('Nội dung','Giá trị');if(bill.rent)row('Tiền thuê',this.money(bill.rent));
    row('Chỉ số điện cũ / mới',`${bill.oldElectric} / ${bill.newElectric}`);row('Điện tiêu thụ',`${Number(bill.electricUsed.toFixed(6))} kWh`);row('Đơn giá điện',this.money(bill.electricPrice)+'/kWh');row('Tiền điện',this.money(bill.electricBase));row(`Phụ phí điện (${bill.electricSurcharge}%)`,this.money(bill.surcharge));row('Tổng tiền điện',this.money(bill.electricTotal));
    row('Chỉ số nước cũ / mới',`${bill.oldWater} / ${bill.newWater}`);row('Nước tiêu thụ',`${Number(bill.waterUsed.toFixed(6))} m³`);row('Đơn giá nước',this.money(bill.waterPrice)+'/m³');row('Tổng tiền nước',this.money(bill.waterTotal));row('Tổng hóa đơn kỳ này',this.money(bill.total));
    const prior=debts.filter(b=>b.month<bill.month&&!b.paid).reduce((s,b)=>s+b.total,0);row('Công nợ kỳ trước',this.money(prior));row('Đã thanh toán kỳ này',this.money(bill.paid?bill.total:0));
    add('p','TỔNG CÒN PHẢI THANH TOÁN: '+this.money(prior+(bill.paid?0:bill.total))).className='total';add('p',bill.paid?'Hóa đơn kỳ này: Đã thanh toán'+(bill.paidDate?' ('+bill.paidDate+')':''):'Hóa đơn kỳ này: Chưa thanh toán');add('p','Xin chân thành cảm ơn Quý khách!');
    const button=add('button','In / Lưu PDF');button.onclick=()=>w.print();w.focus();
  }
}
