import { createClient } from '@supabase/supabase-js';
import { account, identity, sessionId } from './context.mjs';
import { authInput, otp, RequestError, uuid, validated } from './contracts.ts';
import { z } from 'zod';

const emailCooldown = 60;
const sent = {
  message: 'Se o endereço estiver apto a receber a mensagem, você poderá usar o link ou o código do e-mail.',
  retryAfter: emailCooldown,
};
const invalidLink = '/?auth=link-expired';
const hiddenDeliveryErrors = new Set(['user_not_found', 'user_already_exists', 'email_exists']);

function authError(error, message) {
  if (!error) return;
  if (error.status === 429) throw new RequestError(429, 'Muitas tentativas. Aguarde e tente novamente.');
  if (!Number.isInteger(error.status) || error.status < 400 || error.status >= 500) {
    throw new RequestError(503, 'Serviço de acesso temporariamente indisponível.');
  }
  throw new RequestError(400, message);
}

function deliveryError(ctx, error) {
  if (!error || hiddenDeliveryErrors.has(error.code)) return;
  if (error.status === 429) {
    const seconds = Number(error.message?.match(/after (\d+) seconds?/i)?.[1]) || 0;
    const retryAfter = Math.max(emailCooldown, seconds, ctx.retryAfter());
    throw new RequestError(429, 'O serviço limitou os envios. Aguarde antes de solicitar outra mensagem.', retryAfter);
  }
  throw new RequestError(503, 'O serviço de e-mail está indisponível agora. Tente novamente em alguns minutos.');
}

export async function authPost(ctx, request, action) {
  if (!Object.hasOwn(authInput, action)) throw new RequestError(404, 'Rota inexistente.');
  const input = await validated(request, authInput[action]);
  const client = ctx.supabase();
  switch (action) {
    case 'register': {
      // Email confirmation is mandatory at the provider. Fail closed if it was disabled.
      const { data, error } = await client.auth.signUp({
        email: input.email, password: input.password,
        options: { data: { name: input.name }, emailRedirectTo: `${ctx.origin}/auth/callback` },
      });
      if (data?.session) {
        await client.auth.signOut({ scope: 'local' });
        ctx.clearSession();
        throw new RequestError(503, 'Cadastro temporariamente indisponível.');
      }
      deliveryError(ctx, error);
      return ctx.json(sent);
    }
    case 'resend': {
      const { error } = await client.auth.resend({
        type: 'signup', email: input.email, options: { emailRedirectTo: `${ctx.origin}/auth/callback` },
      });
      deliveryError(ctx, error);
      return ctx.json(sent);
    }
    case 'recover': {
      if ((process.env.RECOVERY_COOKIE_SECRET?.length ?? 0) < 32) {
        throw new RequestError(503, 'Recuperação temporariamente indisponível.');
      }
      const { error } = await client.auth.resetPasswordForEmail(input.email, {
        redirectTo: `${ctx.origin}/auth/callback`,
      });
      deliveryError(ctx, error);
      return ctx.json(sent);
    }
    case 'confirm':
    case 'confirm-link': {
      // Check configuration before consuming a recovery code.
      if (input.type === 'recovery' && (process.env.RECOVERY_COOKIE_SECRET?.length ?? 0) < 32) {
        throw new RequestError(503, 'Recuperação temporariamente indisponível.');
      }
      ctx.remember(false);
      ctx.clearRecovery();
      const { data, error } = await client.auth.verifyOtp(input);
      authError(error, action === 'confirm' ? 'Código inválido, expirado ou já usado.' : 'Link inválido, expirado ou já usado.');
      if (!data.session || !data.user?.email_confirmed_at) {
        ctx.clearSession();
        throw new RequestError(400, 'Não foi possível verificar o e-mail. Solicite outra mensagem.');
      }
      if (input.type === 'recovery') {
        if (!ctx.recovery(await sessionId(client), true)) throw new RequestError(503, 'Recuperação indisponível.');
        return ctx.json({ next: '/?view=reset' });
      }
      return ctx.json({ next: '/acesso' });
    }
    case 'login': {
      ctx.remember(input.remember);
      ctx.clearRecovery();
      const { error } = await client.auth.signInWithPassword({ email: input.email, password: input.password });
      authError(error, 'E-mail ou senha inválidos. Confira os dados ou recupere sua senha.');
      return ctx.json({ next: '/acesso' });
    }
    case 'logout': {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error && ![401, 403, 404].includes(error.status) && error.name !== 'AuthSessionMissingError') {
        throw new RequestError(503, 'Não foi possível encerrar a sessão. Tente novamente.');
      }
      ctx.clearSession();
      ctx.remember(false);
      return ctx.json({ next: '/' });
    }
    case 'change':
    case 'reset': {
      const user = await identity(client);
      if (!user) throw new RequestError(401, 'Entre novamente.');
      if (action === 'reset') {
        if (!ctx.recovery(await sessionId(client))) throw new RequestError(403, 'Solicite um novo código de recuperação.');
      } else {
        const info = await account(client, user);
        if (info?.status !== 'approved' || (info.admin && !info.mfa)) {
          throw new RequestError(403, 'A alteração exige uma sessão autorizada.');
        }
        const verifier = createClient(ctx.url, ctx.key, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        const { error } = await verifier.auth.signInWithPassword({ email: user.email, password: input.old });
        authError(error, 'Confira a senha atual.');
        await verifier.auth.signOut({ scope: 'local' });
      }
      const { error } = await client.auth.updateUser({
        password: input.password,
        ...(action === 'change' ? { current_password: input.old } : {}),
      });
      authError(error, 'Não foi possível alterar a senha. Confira os requisitos e use uma senha diferente.');
      const result = await client.auth.signOut({ scope: 'global' });
      ctx.clearSession();
      return ctx.json({
        next: '/',
        message: result.error ? 'Senha alterada. Caso necessário, encerre outras sessões no serviço de acesso.' : 'Senha alterada. Entre com a nova senha.',
      });
    }
  }
}

export async function emailCallback(ctx, params) {
  const code = params.get('code');
  const flowId = params.get('sb_flow_id');
  if (!uuid.safeParse(code).success || (flowId !== null && !/^[a-f0-9]{32}$/.test(flowId))) {
    return ctx.redirect(invalidLink);
  }
  ctx.remember(false);
  ctx.clearRecovery();
  const client = ctx.supabase();
  const result = await client.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
  if (result.error || !result.data.user?.email_confirmed_at) return ctx.redirect(invalidLink);
  if (result.data.redirectType === 'recovery') {
    if (ctx.recovery(await sessionId(client), true)) return ctx.redirect('/?view=reset');
    await client.auth.signOut({ scope: 'local' });
    ctx.clearSession();
    throw new RequestError(503, 'Recuperação temporariamente indisponível.');
  }
  return ctx.redirect('/acesso');
}

export async function mfaPost(ctx, request, client, info, action) {
  if (info?.status !== 'approved' || !info.admin) throw new RequestError(403, 'Acesso administrativo necessário.');
  const mfa = client.auth.mfa;
  if (action === 'prepare') {
    await validated(request, z.strictObject({}));
    const { data, error } = await mfa.listFactors();
    authError(error, 'Não foi possível carregar os fatores de autenticação.');
    const verified = data.totp.find(factor => factor.status === 'verified');
    if (verified) return ctx.json({ factor: verified.id });
    for (const factor of data.all.filter(item => item.factor_type === 'totp' && item.status === 'unverified')) {
      const removed = await mfa.unenroll({ factorId: factor.id });
      authError(removed.error, 'Não foi possível reiniciar a configuração do autenticador.');
    }
    const enrolled = await mfa.enroll({ factorType: 'totp', issuer: 'Ciclo de Estudos Privado' });
    authError(enrolled.error, 'Não foi possível preparar o autenticador.');
    return ctx.json({ factor: enrolled.data.id, qr: enrolled.data.totp.qr_code, secret: enrolled.data.totp.secret });
  }
  if (action === 'verify') {
    const input = await validated(request, z.strictObject({ factor: uuid, code: otp }));
    const { error } = await mfa.challengeAndVerify({ factorId: input.factor, code: input.code });
    authError(error, 'Código inválido ou expirado.');
    return ctx.json({ next: '/admin' });
  }
  throw new RequestError(404, 'Rota inexistente.');
}
