import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const ids = ['admin', 'alpha', 'beta', 'pending'].map((_, index) => `10000000-0000-4000-8000-00000000000${index + 1}`);
const sessions = ids.map(id => id.replace(/^1/, '2'));
const [admin, alpha, beta] = ids;
const document = { state: { version: 2, subjects: [], cycle: [], history: [] }, preferences: {} };

test('migrações PostgreSQL mantêm isolamento, revisão e revogação', async t => {
  const db = await PGlite.create();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb, email text, created_at timestamptz,
      email_confirmed_at timestamptz, last_sign_in_at timestamptz, banned_until timestamptz, deleted_at timestamptz);
    create table auth.sessions (id uuid primary key, user_id uuid references auth.users, not_after timestamptz);
    create table auth.refresh_tokens (session_id uuid references auth.sessions);
    create function auth.jwt() returns jsonb language sql as $$
      select nullif(current_setting('request.jwt.claims', true), '')::jsonb
    $$;
    create function auth.uid() returns uuid language sql as $$ select (auth.jwt()->>'sub')::uuid $$;
    grant usage on schema auth to authenticated;
  `);
  const directory = new URL('../supabase/migrations/', import.meta.url);
  for (const filename of (await readdir(directory)).filter(item => item.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(filename, directory), 'utf8'));
  }
  for (const [index, id] of ids.entries()) {
    await db.query('insert into auth.users(id,email,email_confirmed_at,created_at) values($1,$2, now(), now())',
      [id, `account-${index}@example.test`]);
    await db.query('insert into auth.sessions(id,user_id) values($1,$2)', [sessions[index], id]);
    await db.query('insert into auth.refresh_tokens values($1)', [sessions[index]]);
  }
  await db.query('select study_private.bootstrap_admin($1)', ['account-0@example.test']);
  async function authenticated(index, aal = 'aal1', session = sessions[index], amr = []) {
    await db.exec('reset role; set role authenticated');
    await db.query("select set_config('request.jwt.claims', $1, false)",
      [JSON.stringify({ sub: ids[index], session_id: session, aal, amr })]);
  }
  const save = (revision, mutation, body = document) =>
    db.query('select public.study_save($1,$2,$3::jsonb) as revision', [revision, mutation, JSON.stringify(body)]);
  const decide = (id, previous, next) => db.query('select public.study_admin_decide($1,$2,$3,null)', [id, previous, next]);
  const mutation = '30000000-0000-4000-8000-000000000001';

  await t.test('visitante e conta pendente têm permissões mínimas', async () => {
    await db.exec('set role anon');
    await assert.rejects(db.query('select * from public.study_documents'), { code: '42501' });
    await authenticated(3);
    assert.equal((await db.query('select public.study_access_status() as info')).rows[0].info.status, 'pending');
    await assert.rejects(save(0, mutation), { code: '42501' });
    await assert.rejects(db.query('update study_private.accounts set is_admin=true'), { code: '42501' });
    await assert.rejects(db.query('select study_private.bootstrap_admin($1)', ['account-3@example.test']),
      { code: '42501' });
  });

  await t.test('segundo fator, confirmação de e-mail e proteção do administrador', async () => {
    await authenticated(0);
    await assert.rejects(decide(alpha, 'pending', 'approved'), { code: '42501' });
    await authenticated(0, 'aal2');
    await assert.rejects(decide(admin, 'approved', 'revoked'), { code: '42501' });
    await assert.rejects(decide(admin, 'approved', 'suspended'), { code: '42501', message: 'admin_target_forbidden' });
    await decide(alpha, 'pending', 'approved');
    await decide(beta, 'pending', 'approved');
    const result = await db.query('select public.study_admin_list(null,null,false,0) as page');
    assert.equal(result.rows[0].page.counts.approved, 3);
    const filtered = (await db.query("select public.study_admin_list('account-0', 'approved', null, 1) as page")).rows[0].page;
    assert.equal(filtered.matchedCount, 1);
    assert.equal(filtered.administratorIndex, 0);
    assert.equal(filtered.accounts, null);
    const pending = (await db.query("select public.study_admin_list('', 'pending', null, 0) as page")).rows[0].page;
    assert.equal(pending.matchedCount, 1);
    assert.equal(pending.administratorIndex, null);
    assert.equal(pending.accounts[0].user_id, ids[3]);
  });

  await t.test('o banco protege a autorização e a identidade do administrador inicial', async () => {
    await db.exec('reset role');
    await assert.rejects(db.query('select study_private.bootstrap_admin($1)', ['account-3@example.test']),
      { message: 'An initial administrator already exists' });
    await assert.rejects(db.query('update study_private.accounts set is_admin=true where user_id=$1', [alpha]),
      { code: '23505' });
    for (const statement of [
      'update study_private.accounts set is_admin=false where user_id=$1',
      "update study_private.accounts set status='suspended', is_admin=false where user_id=$1",
      'delete from study_private.accounts where user_id=$1',
      "update auth.users set banned_until=now() + interval '1 day' where id=$1",
      'update auth.users set deleted_at=now() where id=$1',
      'delete from auth.users where id=$1',
    ]) {
      await assert.rejects(db.query(statement, [admin]), { code: '42501', message: 'admin_target_forbidden' });
    }
    await db.query('update auth.users set last_sign_in_at=now() where id=$1', [admin]);
  });

  await t.test('gravação idempotente, conflito e recuperação', async () => {
    await authenticated(1);
    assert.equal((await save(0, mutation)).rows[0].revision, 1);
    assert.equal((await save(0, mutation)).rows[0].revision, 1);
    await assert.rejects(save(0, sessions[0]), { code: 'PT409' });
    assert.equal((await save(1, sessions[0], { ...document, preferences: { theme: 'dark' } })).rows[0].revision, 2);
    const previous = await db.query('select public.study_previous_document(1) as body');
    assert.deepEqual(previous.rows[0].body, document);
  });

  await t.test('outra conta não lê, modifica, exclui nem administra', async () => {
    await authenticated(2);
    assert.equal((await db.query('select * from public.study_documents')).rows.length, 0);
    assert.equal((await db.query('select public.study_previous_document(1) as body')).rows[0].body, null);
    await assert.rejects(db.query('update public.study_documents set revision=8 where user_id=$1', [alpha]), { code: '42501' });
    await assert.rejects(db.query('delete from public.study_documents where user_id=$1', [alpha]), { code: '42501' });
    await assert.rejects(db.query('select public.study_admin_list(null,null,false,0)'), { code: '42501' });
  });

  await t.test('revogação invalida sessão anterior. Restauração exige nova sessão e mantém registros', async () => {
    await authenticated(0, 'aal2');
    assert.equal((await db.query('select * from public.study_documents')).rows.length, 0);
    await decide(alpha, 'approved', 'revoked');
    await authenticated(1);
    assert.equal((await db.query('select * from public.study_documents')).rows.length, 0);
    await assert.rejects(save(2, mutation), { code: '42501' });
    await authenticated(0, 'aal2');
    await decide(alpha, 'revoked', 'approved');
    await authenticated(1);
    assert.equal((await db.query('select * from public.study_documents')).rows.length, 0);
    await db.exec('reset role');
    const fresh = '30000000-0000-4000-8000-000000000002';
    await db.query('insert into auth.sessions(id,user_id) values($1,$2)', [fresh, alpha]);
    await authenticated(1, 'aal1', fresh);
    assert.equal((await db.query('select revision from public.study_documents')).rows[0].revision, 2);
  });

  await t.test('suspensão, encerramento de sessões e exclusão têm efeitos e auditoria próprios', async () => {
    const operation = (user, previous, action, confirmation = null) =>
      db.query('select public.study_admin_account_action($1,$2,$3,$4,null)', [user, previous, action, confirmation]);
    await authenticated(0);
    await assert.rejects(operation(beta, 'approved', 'revoke_sessions'), { code: '42501' });
    await authenticated(0, 'aal2');
    await assert.rejects(operation(admin, 'approved', 'revoke_sessions'), { code: '42501' });
    await assert.rejects(operation(admin, 'approved', 'delete_account'), { code: '42501', message: 'admin_target_forbidden' });
    await decide(beta, 'approved', 'suspended');
    await authenticated(2);
    await assert.rejects(save(0, mutation), { code: '42501' });
    await authenticated(0, 'aal2');
    await assert.rejects(operation(beta, 'approved', 'revoke_sessions'), { code: 'PT409' });
    await decide(beta, 'suspended', 'approved');
    const newSession = '30000000-0000-4000-8000-000000000003';
    await db.exec('reset role');
    await db.query('insert into auth.sessions(id,user_id) values($1,$2)', [newSession, beta]);
    await authenticated(0, 'aal2');
    await operation(beta, 'approved', 'revoke_sessions');
    await authenticated(2, 'aal1', newSession);
    await assert.rejects(save(0, mutation), { code: '42501' });
    await authenticated(0, 'aal2');
    await decide(beta, 'approved', 'revoked');
    await assert.rejects(operation(beta, 'revoked', 'delete_account', 'wrong@example.test'), { code: '22023' });
    await assert.rejects(operation(beta, 'revoked', 'delete_account', 'account-2@example.test'), { code: 'PT422' });
    await authenticated(0, 'aal2', sessions[0], [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) }]);
    await operation(beta, 'revoked', 'delete_account', 'account-2@example.test');
    const { rows: [{ page }] } = await db.query('select public.study_admin_list(null,null,null,0) as page');
    assert.ok(!page.accounts.some(account => account.user_id === beta));
    assert.deepEqual(page.history.slice(0, 3).map(item => item.operation), ['delete_account', 'decision', 'revoke_sessions']);
  });

  await t.test('histórico retorna somente as doze ações mais recentes pela data de ocorrência', async () => {
    await db.exec('reset role');
    await db.query(`insert into study_private.access_history(actor, target, previous, current, reason, created_at)
      select $1, $2, 'pending', 'approved', n::text, now() + interval '1 day' - n * interval '1 minute'
      from generate_series(1, 15) as n order by n`, [admin, alpha]);
    await authenticated(0, 'aal2');
    const { rows: [{ page }] } = await db.query('select public.study_admin_list(null,null,null,0) as page');
    assert.deepEqual(page.history.map(item => Number(item.reason)), Array.from({ length: 12 }, (_, i) => i + 1));
  });
});
