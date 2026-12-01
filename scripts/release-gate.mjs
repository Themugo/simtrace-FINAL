import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const gates = [];
function gate(name, ok, detail='') {
  gates.push({name, ok, detail});
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ` | ${detail}` : ''}`);
}
function run(name, cwd, command, args) {
  const r = spawnSync(command, args, {cwd, stdio:'inherit', shell:false});
  gate(name, r.status === 0, r.status === 0 ? '' : `exit ${r.status ?? 'unknown'}`);
  return r.status === 0;
}

const major = Number(process.versions.node.split('.')[0]);
gate('Node.js 22.x', major === 20, `detected ${process.versions.node}`);
gate('Root package-lock.json', existsSync(join(root,'package-lock.json')), 'required by npm ci');
gate('Backend package-lock.json', existsSync(join(root,'backend','package-lock.json')));
if (major !== 20 || !existsSync(join(root,'package-lock.json')) || !existsSync(join(root,'backend','package-lock.json'))) {
  console.error('\nEnvironment gate is not releasable. Fix the failed prerequisites before dependency-backed gates.');
  process.exit(2);
}

const web = run('Web npm ci', root, 'npm', ['ci','--no-audit','--no-fund']);
if (web) {
  run('Web type-check', root, 'npm', ['run','type-check']);
  run('Web tests', root, 'npm', ['test']);
  run('Vite production build', root, 'npm', ['run','build']);
}

const backend = run('Backend npm ci', join(root,'backend'), 'npm', ['ci','--no-audit','--no-fund']);
if (backend) {
  run('Backend type-check', join(root,'backend'), 'npm', ['run','type-check']);
  run('Backend tests', join(root,'backend'), 'npm', ['test']);
  run('Backend production build', join(root,'backend'), 'npm', ['run','build']);
}

const failed = gates.filter(g => !g.ok);
console.log(`\nRelease gate summary: ${gates.length - failed.length}/${gates.length} passed.`);
if (failed.length) {
  console.log('Remaining failures:');
  for (const f of failed) console.log(`- ${f.name}${f.detail ? ` (${f.detail})` : ''}`);
  process.exit(1);
}
