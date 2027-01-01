import { runAll } from './harness.js';

const query = new URLSearchParams(location.search);
// Kiểm thử giao diện dùng database thật của origin, nên chỉ chạy qua tests/run.py với hồ sơ trình duyệt tạm.
const automated = location.hostname === '127.0.0.1' && query.has('runner');
const suites = automated ? [query.get('runner')] : ['domain', 'backup'];
for (const suite of suites) await import(`./${suite}.test.js`);

const result = await runAll();
document.getElementById('output').textContent = result.text;
if (automated) await fetch('/__result', { method: 'POST', body: JSON.stringify(result) });
