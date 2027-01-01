import { isMonth } from '../core/utils.js';
import { paidAmount, remainingAmount } from './payments.js';
import { RentalHistory } from './RentalHistory.js';

const sumBy = (items, value) => items.reduce((total, item) => total + value(item), 0);
const sum = (items, key) => sumBy(items, item => item[key] ?? 0);

export class ReportManager {
  constructor(database) { this.database = database; }

  async monthly(month) {
    if (!isMonth(month)) throw Error('Chọn tháng hợp lệ.');
    const [offices, bills] = await this.database.read(['offices', 'bills'],
      async tx => [await tx.all('offices'), await tx.all('bills')]);
    offices.sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
    const current = bills.filter(bill => bill.month === month);
    const outstanding = bills.filter(bill => bill.month <= month && remainingAmount(bill) > 0)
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
      total: sum(current, 'total'),
      electric: sum(current, 'electricTotal'),
      water: sum(current, 'waterTotal'),
      rent: sum(current, 'rent'),
      paid: sumBy(current, paidAmount),
      unpaid: sumBy(current, remainingAmount),
      prior: sumBy(outstanding.filter(bill => bill.month < month), remainingAmount),
      former: rows.reduce((total, row) => total + sumBy(row.formerDebts, remainingAmount), 0),
      debt: sumBy(outstanding, remainingAmount),
    };
  }
}
