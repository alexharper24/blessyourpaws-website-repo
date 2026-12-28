#!/usr/bin/env node
// Say where failure emails go (admin/worker/alerts.js, worker/problem.js). Run once, by the person
// they are for:
//
//     $env:ALERT_TO = 'you@example.com'; node C:\Git_Repos\blessyourpaws-website-repo\admin\setup-alerts.mjs
//
// It asks Cloudflare to verify the address, which emails it a link to press, and stores it as the
// ALERT_TO secret on both Workers. The address is never written to this public repository.

import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const to = String(process.env.ALERT_TO || '').trim();
if (!/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(to)) { console.error("Set $env:ALERT_TO to the address first."); process.exit(1); }
const HERE = dirname(fileURLToPath(import.meta.url));
const run = (args, input) => spawnSync('npx', ['-y', 'wrangler', ...args], { cwd: HERE, input, encoding: 'utf8', shell: true,
  env: { ...process.env, PATH: `C:\\Program Files\\nodejs;${process.env.PATH}` } });

const list = run(['email', 'routing', 'addresses', 'list']).stdout || '';
if (list.toLowerCase().includes(to.toLowerCase())) console.log('Cloudflare already has this address.');
else {
  const r = run(['email', 'routing', 'addresses', 'create', to]);
  if (r.status) { console.error(r.stdout, r.stderr); process.exit(1); }
  console.log('Cloudflare has emailed a link to that address. Press it, or no alert can arrive.');
}
for (const name of ['blessyourpaws-admin', 'blessyourpaws']) {
  const r = run(['secret', 'put', 'ALERT_TO', '--name', name], `${to}\n`);
  if (r.status) { console.error(r.stdout, r.stderr); process.exit(1); }
  console.log(`Stored on ${name}.`);
}
