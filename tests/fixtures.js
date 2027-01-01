import { DatabaseManager } from '../js/core/DatabaseManager.js';
import { BillingManager } from '../js/domain/BillingManager.js';
import { OfficeManager } from '../js/domain/OfficeManager.js';
import { PaymentManager } from '../js/domain/PaymentManager.js';
import { ReportManager } from '../js/domain/ReportManager.js';

export const FORM = {
  name: 'Khách A', initialElectric: '100', initialWater: '10', electricPrice: '3000', waterPrice: '10000',
  electricSurcharge: '10', rent: '5000000', rentalStatus: 'RENTED', rentalMonth: '2026-01',
  usesElectric: 'on', usesWater: 'on',
};

export function setup() {
  const database = new DatabaseManager(`TEST_${crypto.randomUUID()}`);
  return {
    database, offices: new OfficeManager(database), billing: new BillingManager(database),
    payment: new PaymentManager(database), report: new ReportManager(database),
  };
}
