// ساخت src/schema.js از src/schema.sql (برای import داخل Worker)
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sqlPath = path.join(root, 'src/schema.sql');
const jsPath = path.join(root, 'src/schema.js');
const sql = readFileSync(sqlPath, 'utf8');
const escaped = sql.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
const out = `// این فایل به صورت خودکار از src/schema.sql ساخته می‌شود — دستی ویرایش نکنید\n// npm run build:schema\nconst SCHEMA = \`${escaped}\`;\nexport default SCHEMA;\n`;
writeFileSync(jsPath, out, 'utf8');
console.log('✅ src/schema.js ساخته شد (' + sql.length + ' کاراکتر)');
