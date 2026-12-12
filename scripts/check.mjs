import { readdir, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { Script } from 'node:vm';
import './prepare.mjs';

const folders = ['app', 'client', 'scripts', 'server', 'tests'];
for (const folder of folders) {
  for (const candidate of await readdir(folder, { recursive: true })) {
    if (!/\.(js|mjs)$/.test(candidate)) continue;
    const file = folder + '/' + candidate;
    const checked = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' });
    if (checked.status !== 0) process.exit(1);
  }
}

for (const file of ['login', 'study', 'account']) {
  const markup = await readFile('.generated/' + file + '.html', 'utf8');
  if (/\son(?:click|input|change|submit|keydown)="[^"]*"/i.test(markup)) {
    throw new Error(`Manipulador inline remanescente em ${file}`);
  }
  for (const match of markup.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (!match[1].includes('nonce="@@NONCE@@"')) throw new Error(`Script sem nonce em ${file}`);
    new Script(match[2].replace('@@MODEL@@', '{}'), { filename: file });
  }
}

new Script(await readFile('.generated/study-bootstrap.js', 'utf8'), { filename: 'study-bootstrap.js' });
