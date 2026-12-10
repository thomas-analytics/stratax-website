import { readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const configPath = resolve('wrangler.jsonc');
const config = JSON.parse(await readFile(configPath, 'utf8'));
const databaseName = 'stratax-enquiries';

const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const result = spawnSync(command, ['wrangler', 'd1', 'list', '--json'], {
  encoding: 'utf8',
  shell: process.platform === 'win32',
  windowsHide: true
});

if (result.error || result.status !== 0) {
  console.error('Could not read the D1 database list.');
  console.error('Run `npx wrangler login`, then run `npm run link-db` again.');
  if (result.stderr) console.error(result.stderr.trim());
  process.exit(1);
}

let parsed;
try {
  parsed = JSON.parse(result.stdout.trim());
} catch {
  console.error('Wrangler did not return valid JSON. Run `npx wrangler d1 list --json` and inspect its output.');
  console.error(result.stdout);
  process.exit(1);
}

const records = Array.isArray(parsed)
  ? parsed
  : Array.isArray(parsed?.result)
    ? parsed.result
    : Array.isArray(parsed?.databases)
      ? parsed.databases
      : Array.isArray(parsed?.d1_databases)
        ? parsed.d1_databases
        : [];

const match = records.find(item => (item.name || item.database_name) === databaseName);
const id = match?.uuid || match?.database_id || match?.id;

if (!id || !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(id)) {
  console.error(`No valid database ID was found for the existing D1 database "${databaseName}".`);
  console.error(`Do not deploy yet. In Cloudflare, confirm that this database exists, or run: npx wrangler d1 create ${databaseName}`);
  process.exit(1);
}

const binding = config.d1_databases?.find(item => item.binding === 'DB' && item.database_name === databaseName);
if (!binding) {
  console.error(`The expected D1 binding (${databaseName}) was not found in wrangler.jsonc.`);
  process.exit(1);
}

binding.database_id = id;
await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
console.log(`Linked the existing D1 database "${databaseName}" to the DB binding.`);
console.log('No database was created, deleted, or modified by this command.');
console.log('The database UUID was saved to wrangler.jsonc.');
