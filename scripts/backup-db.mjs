import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';

const { PGSERVICE: service, CICLO_BACKUP_DIR: directory, CICLO_BACKUP_RECIPIENT: recipient } = process.env;
if (!service || !directory || !recipient?.startsWith('age1')) {
  throw new Error('Configure PGSERVICE, CICLO_BACKUP_DIR e CICLO_BACKUP_RECIPIENT.');
}

const root = resolve(directory);
await mkdir(root, { recursive: true, mode: 0o700 });
const stamp = new Date().toISOString().replaceAll(':', '-');
const file = join(root, `ciclo-postgres-${stamp}.dump.age`);
const temporary = file + '.partial';

function exited(child, tool) {
  return new Promise((done, failed) => {
    child.on('error', () => failed(new Error(`Não foi possível iniciar ${tool}.`)));
    child.on('close', code => code === 0 ? done() : failed(new Error(`${tool} terminou com código ${code}.`)));
  });
}

try {
  const dump = spawn('pg_dump', ['--format=custom', '--no-password'], { stdio: ['ignore', 'pipe', 'ignore'] });
  const age = spawn('age', ['--encrypt', '--recipient', recipient], { stdio: ['pipe', 'pipe', 'ignore'] });
  const results = await Promise.allSettled([
    exited(dump, 'pg_dump'),
    exited(age, 'age'),
    pipeline(dump.stdout, age.stdin),
    pipeline(age.stdout, createWriteStream(temporary, { flags: 'wx', mode: 0o600 })),
  ]);
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;

  const hash = createHash('sha256');
  for await (const chunk of createReadStream(temporary)) hash.update(chunk);
  await rename(temporary, file);
  await writeFile(file + '.sha256', `${hash.digest('hex')}  ${file.split(/[\\/]/).at(-1)}\n`,
    { flag: 'wx', mode: 0o600 });
  console.log('Backup criptografado e manifesto SHA-256 gravados.');
} finally {
  await rm(temporary, { force: true });
}
