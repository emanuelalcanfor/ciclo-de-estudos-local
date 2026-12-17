import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authInput, isSameOrigin, newPassword, readJson, saveInput, scriptJson } from '../server/contracts.ts';

test('confirmação por link aceita o formato entregue pelo Supabase e limita a finalidade', () => {
  const token_hash = 'pkce_' + 'a'.repeat(56);
  assert.ok(authInput['confirm-link'].safeParse({ token_hash, type: 'signup' }).success);
  assert.ok(authInput['confirm-link'].safeParse({ token_hash, type: 'recovery' }).success);
  assert.equal(authInput['confirm-link'].safeParse({ token_hash, type: 'magiclink' }).success, false);
  assert.equal(authInput['confirm-link'].safeParse({ token_hash, type: 'signup', redirect_to: '/estudos' }).success, false);
});

test('payload de estudo preserva a sequência de matérias e aceita uma preferência sem dados', () => {
  const base = { account: '10000000-0000-4000-8000-000000000001', mutation: '10000000-0000-4000-8000-000000000002', revision: 0 };
  assert.ok(saveInput.safeParse({ ...base, document: {
    state: { version: 2, subjects: [{ id: 'a', name: 'Direito' }], cycle: ['a'], history: [] },
    preferences: { theme: 'dark' },
  } }).success);
  assert.ok(saveInput.safeParse({ ...base, document: { state: null, preferences: { compact: '1' } } }).success);
  assert.equal(saveInput.safeParse({ ...base, role: 'admin' }).success, false);
});

test('senha exige os grupos de caracteres e respeita limite em bytes', () => {
  assert.ok(newPassword.safeParse('Uma-Senha-Longa-7!').success);
  assert.equal(newPassword.safeParse('minuscula123456!').success, false);
  assert.equal(newPassword.safeParse('Aa1!' + 'á'.repeat(35)).success, false);
});

test('escritas exigem a origem configurada', () => {
  const origin = 'https://private.example.test';
  assert.ok(isSameOrigin(new Request(origin, { headers: { Origin: origin } }), origin));
  assert.equal(isSameOrigin(new Request(origin), origin), false);
  assert.equal(isSameOrigin(new Request(origin, { headers: { Origin: 'https://other.example.test' } }), origin), false);
});

test('JSON emitido para JavaScript preserva os dados sem fechar a tag', () => {
  const original = { label: '</script>\u2028\u2029' };
  const encoded = scriptJson(original);
  assert.equal(encoded.includes('</script>'), false);
  assert.deepEqual(JSON.parse(encoded), original);
});

test('limite de corpo funciona sem Content-Length e conta os bytes UTF-8', async () => {
  const request = new Request('http://localhost', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '"ç"' });
  await assert.rejects(readJson(request, 3), { status: 413 });
});

test('um backup quase no limite é lido e um byte a mais é recusado', async () => {
  const { maxBodyBytes } = await import('../server/contracts.ts');
  const request = extra => new Request('http://localhost', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"value":"' + 'a'.repeat(maxBodyBytes - 12 + extra) + '"}',
  });
  assert.equal((await readJson(request(0), maxBodyBytes)).value.length, maxBodyBytes - 12);
  await assert.rejects(readJson(request(1), maxBodyBytes), { status: 413 });
});
