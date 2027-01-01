import { isMonth } from '../core/utils.js';
import { RentalHistory } from './RentalHistory.js';

const sum = (items, key = 'total') => items.reduce((total, item) => total + (item[key] ?? 0), 0);

export class ReportManager {
  constructor(database) { this.database = database; }

  async monthly(month) {
    if (!isMonth(month)) throw Error('Chọn tháng hợp lệ.');
    const [offices, bills] = await this.database.read(['offices', 'bills'],
      async tx => [await tx.all('offices'), await tx.all('bills')]);
    offices.sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
    const current = bills.filter(bill => bill.month === month);
    const outstanding = bills.filter(bill => bill.month <= month && !bill.paid && bill.total > 0)
      .sort((a, b) => a.month.localeCompare(b.month));

    const rows = offices.map(office => {
      const tenancy = RentalHistory.tenancyKey(office, month);
      const debts = outstanding.filter(bill => bill.officeId === office.id);
      const isCurrent = bill => RentalHistory.tenancyKey(office, bill.month) === tenancy;
      return {
        office,
        bill: current.find(bill => bill.officeId === office.id),
        debts: debts.filter(isCurrent),
        formerDebts: debts.filter(bill => !isCurrent(bill)),
      };
    });
    return {
      rows,
      total: sum(current),
      electric: sum(current, 'electricTotal'),
      water: sum(current, 'waterTotal'),
      rent: sum(current, 'rent'),
      paid: sum(current.filter(bill => bill.paid)),
      unpaid: sum(current.filter(bill => !bill.paid)),
      prior: sum(outstanding.filter(bill => bill.month < month)),
      former: rows.reduce((total, row) => total + sum(row.formerDebts), 0),
      debt: sum(outstanding),
    };
  }
}
