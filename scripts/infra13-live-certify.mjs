import { spawnSync } from 'node:child_process';
import process from 'node:process';

const root = process.cwd();
const required = ['STAGING_API_URL','WEB_BASE_URL','STAGING_ACCESS_TOKEN'];
const missing = required.filter(k => !process.env[k]);
if (missing.length) {
  console.error(`LIVE CERTIFICATION BLOCKED | missing operator inputs: ${missing.join(', ')}`);
  process.exit(2);
}
if (Number(process.versions.node.split('.')[0]) !== 20) {
  console.error(`LIVE CERTIFICATION BLOCKED | Node ${process.versions.node}; required 22.x`);
  process.exit(2);
}

function run(name, cwd, cmd, args, env={}) {
  console.log(`\n=== ${name} ===`);
  const r = spawnSync(cmd,args,{cwd,env:{...process.env,...env},stdio:'inherit',shell:false});
  if (r.status !== 0) {
    console.error(`${name} FAILED`);
    process.exit(r.status ?? 1);
  }
}

run('INFRA-13 reproducible build gate', root, process.execPath, ['scripts/infra13-reproducible-build-gate.mjs']);
run('API live staging gate', root, process.execPath, ['scripts/e2e/live-staging-gate.mjs']);
run('Browser acceptance — Chromium/Firefox/WebKit', root, 'npm', ['--prefix','e2e','run','test:staging'], { CI: 'true' });

console.log('\nLIVE STAGING CERTIFICATION COMPLETE: all configured gates passed.');
console.log('This is a staging certification only. Production deployment remains a separate approval gate.');
