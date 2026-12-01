import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const requiredMajor = 20;
const nodeMajor = Number(process.versions.node.split('.')[0]);
const checks = [];

function check(name, ok, detail) {
  checks.push({ name, ok, detail });
}

check('Node.js major version', nodeMajor === requiredMajor, `Detected ${process.versions.node}; required 22.x`);
check('Root package-lock.json', fs.existsSync(path.join(root, 'package-lock.json')), 'Required for reproducible web installs (npm ci).');
check('Backend package-lock.json', fs.existsSync(path.join(root, 'backend', 'package-lock.json')), 'Backend lockfile must be committed.');
check('Canonical Vite entry', fs.existsSync(path.join(root, 'index.html')), 'index.html must exist.');
check('Canonical web entry', fs.existsSync(path.join(root, 'src', 'main.tsx')), 'src/main.tsx must exist.');
check('Canonical backend entry', fs.existsSync(path.join(root, 'backend', 'src', 'server.ts')), 'backend/src/server.ts must exist.');
check('Production demo boundary', process.env.DEMO_MODE !== 'true', 'DEMO_MODE must not be enabled for production validation.');

for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} | ${c.name} | ${c.detail}`);
const failed = checks.filter(c => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} environment checks passed.`);
if (failed.length) process.exit(1);
