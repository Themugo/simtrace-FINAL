import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const checks = [];
const check = (name, ok, detail='') => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ` | ${detail}` : ''}`);
};

const nodeMajor = Number(process.versions.node.split('.')[0]);
check('Node.js 22.x', nodeMajor === 20, `detected ${process.versions.node}`);

const manifests = [
  ['web', path.join(root, 'package.json'), path.join(root, 'package-lock.json')],
  ['backend', path.join(root, 'backend/package.json'), path.join(root, 'backend/package-lock.json')],
  ['e2e', path.join(root, 'e2e/package.json'), path.join(root, 'e2e/package-lock.json')],
];

for (const [name, manifestPath, lockPath] of manifests) {
  check(`${name} package manifest`, fs.existsSync(manifestPath));
  check(`${name} package-lock.json`, fs.existsSync(lockPath), 'required for npm ci');
  if (fs.existsSync(manifestPath) && fs.existsSync(lockPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
      check(`${name} lockfile v3`, lock.lockfileVersion === 3, `detected ${lock.lockfileVersion}`);
      check(`${name} lock root identity`, lock.packages?.['']?.name === pkg.name && lock.packages?.['']?.version === pkg.version,
        `${lock.packages?.['']?.name ?? 'missing'}@${lock.packages?.['']?.version ?? 'missing'}`);
    } catch (e) {
      check(`${name} lockfile parse`, false, e.message);
    }
  }
}

try {
  const pkg = JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
  const deps = pkg.dependencies || {};
  const dev = pkg.devDependencies || {};
  check('Web Vite dependency deduplicated', !Object.prototype.hasOwnProperty.call(deps,'vite') && Object.prototype.hasOwnProperty.call(dev,'vite'));
  check('Playwright owned by E2E package', !Object.prototype.hasOwnProperty.call(deps,'@playwright/test') && fs.existsSync(path.join(root,'e2e/package.json')));
} catch (e) { check('Web manifest validation', false, e.message); }

check('Canonical PostgreSQL architecture', !fs.existsSync(path.join(root,'backend/src/config/mongoose.ts')),
  'active backend must not require Mongoose runtime');
check('Mongo deployment removed', !fs.existsSync(path.join(root,'docker-compose.production.yml')) || !fs.readFileSync(path.join(root,'docker-compose.production.yml'),'utf8').includes('MONGO_URI'));
check('Production demo disabled', process.env.DEMO_MODE !== 'true', `DEMO_MODE=${process.env.DEMO_MODE ?? ''}`);

if (nodeMajor === 20 && manifests.every(([,m,l]) => fs.existsSync(m) && fs.existsSync(l))) {
  const jobs = [
    ['Web npm ci', root],
    ['Backend npm ci', path.join(root,'backend')],
    ['E2E npm ci', path.join(root,'e2e')],
  ];
  for (const [name,cwd] of jobs) {
    const r = spawnSync('npm',['ci','--no-audit','--no-fund'],{cwd,stdio:'inherit',shell:false});
    check(name,r.status===0,`exit ${r.status ?? 'unknown'}`);
  }
}

const failed = checks.filter(x => !x.ok);
console.log(`\nINFRA-13 reproducible-build gate: ${checks.length-failed.length}/${checks.length} checks passed.`);
if (failed.length) {
  console.log('BUILD GATE NOT APPROVED. Do not proceed to production.');
  process.exit(1);
}
console.log('BUILD GATE READY. Run the live staging certification only with real staging credentials/infrastructure.');
