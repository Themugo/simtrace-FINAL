import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('backend/src');
const violations = [];
let files = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.ts') && !full.includes(`${path.sep}legacy${path.sep}`)) {
      files++;
      const text = fs.readFileSync(full, 'utf8');
      if (text.includes('PostgresRepository')) violations.push(`${path.relative(process.cwd(), full)}: legacy repository reference`);
      if (/(?:from\s+|import\s*\()?["'].*(?:mongoose|mongodb)["']/.test(text)) violations.push(`${path.relative(process.cwd(), full)}: Mongo/Mongoose reference`);
      const isRepository = full.includes(`${path.sep}repositories${path.sep}`) || full.includes(`${path.sep}db${path.sep}`);
      if (!isRepository && /getPostgresPool\(\)\.query|new\s+Pool\s*\(/.test(text)) violations.push(`${path.relative(process.cwd(), full)}: direct PostgreSQL access outside persistence boundary`);
    }
  }
}
walk(root);
console.log(`INFRA-04 static scan: ${files} active TypeScript files`);
if (violations.length) { console.error(violations.join('\n')); process.exit(1); }
console.log('PASS: no legacy facade consumers, Mongo/Mongoose references, or direct DB access outside the persistence boundary.');
