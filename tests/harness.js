const cases = [];
export const test = (name, run) => cases.push({ name, run });
export const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export function equal(actual, expected, label = '') {
  const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== b) throw Error(`${label} nhận ${a}, cần ${b}`);
}

export const ok = (value, label) => { if (!value) throw Error(label); };

export async function fails(run, pattern) {
  let message = null;
  try { await run(); } catch (error) { message = error.message; }
  if (message === null) throw Error(`Cần báo lỗi ${pattern}`);
  if (!pattern.test(message)) throw Error(`Lỗi "${message}" không khớp ${pattern}`);
}

export async function until(check, label) {
  for (let i = 0; i < 100; i += 1) {
    if (await check()) return;
    await wait(50);
  }
  throw Error(`Quá thời gian chờ: ${label}`);
}

export async function runAll() {
  const lines = [];
  let failed = 0;
  for (const { name, run } of cases) {
    try { await run(); lines.push(`PASS  ${name}`); } catch (error) {
      failed += 1;
      lines.push(`FAIL  ${name}: ${error.message}`);
    }
  }
  lines.push(`\n${cases.length - failed}/${cases.length} đạt`);
  return { failed, text: lines.join('\n') };
}
