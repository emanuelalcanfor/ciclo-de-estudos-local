import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { account, context, identity } from '../../server/context.mjs';
import { authPost, emailCallback, mfaPost } from '../../server/auth.mjs';
import {
  adminInput, adminQuery, isSameOrigin, maxBodyBytes, RequestError, saveInput, scriptJson, validated,
} from '../../server/contracts.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const readGenerated = name => readFile(join(process.cwd(), '.generated', name), 'utf8');
const templateCache = new Map();
async function template(name) {
  if (process.env.NODE_ENV !== 'production') return readGenerated(name);
  if (!templateCache.has(name)) templateCache.set(name, await readGenerated(name));
  return templateCache.get(name);
}

async function html(ctx, name, model = {}, status = 200) {
  const source = await template(name);
  return ctx.html(source.replaceAll('@@NONCE@@', ctx.nonce)
    .replace('@@MODEL@@', () => scriptJson(model)), status);
}

function studyRequired(info) {
  if (info?.status !== 'approved') throw new RequestError(403, 'Acesso aos estudos indisponível.');
}

function adminRequired(info) {
  studyRequired(info);
  if (!info.admin || !info.mfa) throw new RequestError(403, 'Acesso administrativo com segundo fator necessário.');
}

function dataError(error) {
  if (!error) return;
  if (error.code === '42501') throw new RequestError(403, 'Permissão insuficiente.');
  if (error.code === 'PT422') throw new RequestError(422, 'Confirme um código recente do autenticador e tente novamente.');
  if (error.code === 'PT409') throw new RequestError(409, 'Os dados mudaram em outra sessão.');
  if (error.code === '22023' || error.code === '23514') throw new RequestError(400, 'Os dados ou a operação são inválidos.');
  throw new RequestError(503, 'Não foi possível consultar ou atualizar os dados.');
}

async function document(client, id) {
  const { data, error } = await client.from('study_documents').select('revision, body, mutation_id')
    .eq('user_id', id).maybeSingle();
  dataError(error);
  return data ?? { revision: 0, body: { state: null, preferences: {} } };
}

async function handle(request, method) {
  const ctx = context(request);
  const location = new URL(request.url);
  const path = location.pathname.replace(/\/$/, '') || '/';
  try {
    if (method === 'POST' && !isSameOrigin(request, ctx.origin)) {
      throw new RequestError(403, 'Origem da requisição não autorizada.');
    }
    const entry = method === 'GET' && (path === '/' || path === '/index.html');
    if (entry && (location.search || !ctx.hasSession || !ctx.remembersSession)) return html(ctx, 'login.html');
    if (method === 'GET' && path === '/auth/callback') {
      if (!location.search) return html(ctx, 'login.html');
      return await emailCallback(ctx, location.searchParams);
    }
    if (method === 'POST' && path.startsWith('/api/auth/')) return await authPost(ctx, request, path.slice(10));
    const routes = ['/estudos', '/estudos.html', '/acesso', '/admin', '/admin/mfa', '/api/access',
      '/api/bootstrap.js', '/api/study', '/api/study/revisions', '/api/admin', '/api/mfa/prepare', '/api/mfa/verify'];
    if (!entry && !routes.includes(path)) throw new RequestError(404, 'Rota inexistente.');

    const client = ctx.hasSession ? ctx.supabase() : null;
    const user = client ? await identity(client) : null;
    const info = client ? await account(client, user) : null;

    if (method === 'GET') {
      if (entry) {
        if (info) return ctx.redirect(info.status === 'approved' ? '/estudos' : '/acesso');
        return html(ctx, 'login.html');
      }
      if (path === '/acesso') {
        if (!info) return ctx.redirect('/');
        if (info.status === 'approved') return ctx.redirect('/estudos');
        return html(ctx, 'account.html', { status: info.status });
      }
      if (path === '/estudos' || path === '/estudos.html') {
        if (!info) return ctx.redirect('/');
        if (info.status !== 'approved') return ctx.redirect('/acesso');
        return html(ctx, 'study.html');
      }
      if (path === '/admin' || path === '/admin/mfa') {
        if (!info) return ctx.redirect('/');
        if (info.status !== 'approved' || !info.admin) {
          return html(ctx, 'account.html', { status: 'forbidden' }, 403);
        }
        return ctx.redirect('/estudos?view=profile&tab=administracao');
      }
      if (path === '/api/access') return ctx.json({ id: info ? user.id : null, status: info?.status ?? null });
      if (path === '/api/bootstrap.js') {
        studyRequired(info);
        const study = await document(client, user.id);
        const remainingAccess = await account(client, user);
        studyRequired(remainingAccess);
        const bootstrap = await template('study-bootstrap.js');
        return ctx.respond(`(() => { const initial = ${scriptJson({
          user: { id: user.id, email: user.email, name: info.name },
          admin: remainingAccess.admin,
          mfa: remainingAccess.mfa,
          ...study,
        })};\n${bootstrap}\n})();`, 200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      }
      if (path === '/api/study/revisions') {
        studyRequired(info);
        const revision = location.searchParams.get('revision');
        if (revision !== null && (!/^\d{1,10}$/.test(revision) || Number(revision) > 2_147_483_647)) {
          throw new RequestError(400, 'Revisão inválida.');
        }
        const { data, error } = revision === null ? await client.rpc('study_previous_revisions') :
          await client.rpc('study_previous_document', { p_revision: Number(revision) });
        dataError(error);
        if (data === null) throw new RequestError(404, 'Versão não encontrada.');
        return ctx.json(data);
      }
      if (path === '/api/admin') {
        adminRequired(info);
        const query = adminQuery.parse(Object.fromEntries(location.searchParams));
        const { data, error } = await client.rpc('study_admin_list', {
          p_query: query.q, p_status: query.status ?? null,
          p_oldest: query.order === 'alphabetical' ? null : query.order === 'oldest',
          p_offset: query.offset,
        });
        dataError(error);
        return ctx.json(data);
      }
    }

    if (method === 'POST') {
      if (path === '/api/study') {
        studyRequired(info);
        const input = await validated(request, saveInput, maxBodyBytes);
        if (input.account !== user.id) throw new RequestError(403, 'A conta ativa mudou.');
        const { data, error } = await client.rpc('study_save', {
          p_revision: input.revision, p_mutation: input.mutation, p_body: input.document,
        });
        dataError(error);
        return ctx.json({ revision: data });
      }
      if (path === '/api/admin') {
        adminRequired(info);
        const input = await validated(request, adminInput);
        const target = { p_user: input.user, p_expected: input.expected, p_reason: input.reason ?? null };
        const { error } = 'action' in input ? await client.rpc('study_admin_account_action', {
          ...target, p_action: input.action, p_confirmation: input.confirmation ?? null,
        }) : await client.rpc('study_admin_decide', { ...target, p_status: input.status });
        dataError(error);
        return ctx.json({ updated: true });
      }
      if (path.startsWith('/api/mfa/')) return await mfaPost(ctx, request, client, info, path.slice(9));
    }
    throw new RequestError(405, 'Método não permitido.');
  } catch (error) {
    const status = error instanceof RequestError ? error.status : 503;
    const message = error instanceof RequestError ? error.message : 'Serviço temporariamente indisponível.';
    if (path.startsWith('/api/')) {
      const retryAfter = error instanceof RequestError ? error.retryAfter : undefined;
      return ctx.json({ message, retryAfter }, status, retryAfter ? { 'Retry-After': String(retryAfter) } : {});
    }
    return ctx.html(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Ciclo de Estudos</title><main><h1>${message}</h1><a href="/">Voltar à entrada</a></main></html>`, status);
  }
}

export const GET = request => handle(request, 'GET');
export const POST = request => handle(request, 'POST');
