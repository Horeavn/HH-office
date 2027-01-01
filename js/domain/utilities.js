/** Điện và nước: văn phòng có thể dùng cả hai hoặc chỉ một. */
export const UTILITIES = Object.freeze([
  { key: 'electric', name: 'Electric', label: 'Điện', unit: 'kWh', prices: ['electricPrice', 'electricSurcharge'] },
  { key: 'water', name: 'Water', label: 'Nước', unit: 'm³', prices: ['waterPrice'] },
].map(Object.freeze));

/** Dữ liệu từ phiên bản cũ không có cờ này nên được hiểu là có dùng. */
export const uses = (record, utility) => record[`uses${utility.name}`] !== false;

export const usedUtilities = record => UTILITIES.filter(utility => uses(record, utility));
