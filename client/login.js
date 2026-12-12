const authApp = document.querySelector('#app');
const views = new Set(['login', 'register', 'recover', 'confirm', 'reset']);
const url = new URL(location.href);
const fromEmail = url.pathname === '/auth/callback';
const fragment = new URLSearchParams(url.hash.slice(1));
let linkToken = fragment?.get('token_hash') ?? '';
let flow = (fragment?.get('type') ?? url.searchParams.get('flow')) === 'recovery' ? 'recovery' : 'signup';
const obsoleteFragment = !fromEmail && ['access_token', 'refresh_token', 'error_code'].some(key => fragment.has(key));
if ((fromEmail && url.hash) || obsoleteFragment) history.replaceState(null, '', url.pathname + url.search);
let previousEmail = '';
let notice = url.searchParams.get('auth') === 'link-expired' || obsoleteFragment
  ? 'Link inválido, expirado ou já usado. Se já confirmou o e-mail, entre ou recupere sua senha.'
  : '';
let tone = notice ? 'error' : 'info';
let submitting = false;
const resendUntil = { signup: 0, recovery: 0 };
let cooldownTimer;

function show(message, kind = 'info') {
  notice = message;
  tone = kind;
  const feedback = document.querySelector('#localAuthFeedback');
  feedback.dataset.tone = kind;
  feedback.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  feedback.textContent = message;
}

function cooldown(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  resendUntil[flow] = Date.now() + seconds * 1000;
  updateResend();
}

function updateResend() {
  clearTimeout(cooldownTimer);
  const button = authApp.querySelector('[data-resend]');
  if (!button) return;
  const left = Math.max(0, Math.ceil((resendUntil[flow] - Date.now()) / 1000));
  button.disabled = submitting || left > 0;
  button.textContent = left ? `Reenviar em ${left} s` : 'Reenviar e-mail';
  if (left) cooldownTimer = setTimeout(updateResend, 250);
}

function alternateForm(html) {
  const markup = new DOMParser().parseFromString(richAuth(), 'text/html');
  const shell = markup.querySelector('.proposedAuth');
  if (!shell) throw new Error('Layout de entrada indisponível.');
  shell.querySelector('.authInner').innerHTML = html;
  return shell;
}

function formForStep() {
  const emailControl = '<div class="field"><label for="demoEmail">E-mail</label><input id="demoEmail" type="email" autocomplete="email" maxlength="160" required></div>';
  const codeControl = '<div class="field"><label for="emailCode">Código do e-mail</label><input id="emailCode" inputmode="numeric" pattern="[0-9]{6,10}" maxlength="10" autocomplete="one-time-code" required></div>';
  const options = {
    recover: ['Recuperar senha', emailControl, 'Enviar código'],
    confirm: [flow === 'recovery' ? 'Verificar recuperação' : 'Confirmar e-mail', emailControl + codeControl, 'Verificar código'],
    link: [flow === 'recovery' ? 'Confirmar recuperação' : 'Confirmar e-mail',
      '<p>Continue se você solicitou esta mensagem.</p>', 'Continuar com o link'],
    reset: ['Definir nova senha', passwordField('demoPassword', 'Nova senha', 'Mínimo de 12 caracteres', 12)
      + passwordField('demoConfirmPassword', 'Confirmar nova senha', 'Digite a senha novamente', 12), 'Salvar nova senha'],
  };
  if (page === 'sent') return alternateForm(`<h1>Confira seu e-mail</h1>
    <p class="local-auth-feedback" id="localAuthFeedback"></p>
    <div class="authFooter"><button type="button" class="textButton" data-auth-view="confirm">Inserir código de cadastro</button>
    · <button type="button" class="textButton" data-auth-view="login">Voltar à entrada</button></div>`);
  const [heading, fields, submit] = options[page];
  return alternateForm(`<h1>${heading}</h1><form id="localAuthForm">${fields}
    <p class="local-auth-feedback" id="localAuthFeedback" role="alert"></p>
    <button class="primary" type="submit">${submit}</button>${page === 'confirm' ?
      '<button type="button" class="textButton" data-resend>Reenviar e-mail</button>' : ''}
    </form><div class="authFooter"><button type="button" class="textButton" data-auth-view="login">Voltar à entrada</button></div>`);
}

function render() {
  authApp.classList.add('auth-screen');
  applyPalette();
  if (page === 'login' || page === 'register') authApp.innerHTML = richAuth();
  else authApp.replaceChildren(formForStep());
  show(notice, tone);
  updateResend();
  const shownEmail = document.querySelector('#demoEmail');
  if (shownEmail) shownEmail.value = previousEmail;
  if (page === 'login') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'textButton';
    button.dataset.authView = 'confirm';
    button.textContent = 'Confirmar e-mail';
    document.querySelector('.authFooter').append(' · ', button);
  }
  if (page === 'register' || page === 'reset') {
    const info = document.createElement('p');
    info.className = 'local-privacy';
    info.textContent = 'Use pelo menos 12 caracteres, com maiúscula, minúscula, número e símbolo.';
    document.querySelector('#demoPassword').closest('.field').after(info);
    for (const input of document.querySelectorAll('input[type=password]')) {
      input.autocomplete = 'new-password';
      input.minLength = 12;
    }
  }
}

function navigate(view) {
  page = view;
  const path = page === 'login' || page === 'sent' ? '/' : `/?view=${page}${page === 'confirm' ? '&flow=' + flow : ''}`;
  history.replaceState(null, '', path);
  render();
  document.querySelector('h1')?.setAttribute('tabindex', '-1');
  document.querySelector('h1')?.focus();
}

authApp.addEventListener('click', async event => {
  const eye = event.target.closest('[data-password]');
  if (eye) togglePass(eye.dataset.password, eye);
  const link = event.target.closest('[data-auth-view]');
  if (link) {
    if (submitting) return;
    previousEmail = document.querySelector('#demoEmail')?.value || previousEmail;
    notice = '';
    tone = 'info';
    linkToken = '';
    if (link.dataset.authView === 'confirm') flow = 'signup';
    navigate(link.dataset.authView);
  }
  if (!event.target.closest('[data-resend]') || submitting || Date.now() < resendUntil[flow]) return;
  const email = authApp.querySelector('#demoEmail');
  if (!email.reportValidity()) return;
  previousEmail = email.value;
  submitting = true;
  updateResend();
  show('Solicitando novo e-mail…');
  try {
    const result = await requestJson(flow === 'signup' ? '/api/auth/resend' : '/api/auth/recover', { email: previousEmail });
    cooldown(result.retryAfter);
    show(result.message, 'success');
  } catch (error) {
    showRequestError(error);
  } finally {
    submitting = false;
    updateResend();
  }
});

function showRequestError(error) {
  cooldown(Number(error.retryAfter));
  show(error.status ? error.message : 'Falha de conexão. Confira sua internet e tente novamente.', 'error');
}

authApp.addEventListener('submit', async event => {
  if (event.target.id !== 'localAuthForm') return;
  event.preventDefault();
  const button = event.target.querySelector('button[type=submit]');
  const password = document.querySelector('#demoPassword')?.value;
  const confirmation = document.querySelector('#demoConfirmPassword')?.value;
  if (confirmation !== undefined && password !== confirmation) {
    show('As senhas devem coincidir.', 'error');
    return;
  }
  if (['register', 'reset'].includes(page) &&
      !(password.length >= 12 && /[a-z]/.test(password) && /[A-Z]/.test(password)
      && /[0-9]/.test(password) && /[^a-zA-Z0-9\s]/.test(password) && new TextEncoder().encode(password).length <= 72)) {
    show('Confira os requisitos da senha.', 'error');
    return;
  }
  if (submitting) return;
  const action = page === 'link' ? 'confirm-link' : page;
  submitting = true;
  button.disabled = true;
  const idleLabel = button.textContent;
  button.textContent = 'Aguarde…';
  show('Processando solicitação…');
  updateResend();
  previousEmail = document.querySelector('#demoEmail')?.value || previousEmail;
  const payload = {
    login: () => ({ email: previousEmail, password, remember: document.querySelector('#localRemember').checked }),
    register: () => ({ email: previousEmail, password, name: document.querySelector('#localName').value }),
    recover: () => ({ email: previousEmail }),
    confirm: () => ({ email: previousEmail, token: document.querySelector('#emailCode').value, type: flow }),
    'confirm-link': () => ({ token_hash: linkToken, type: flow }),
    reset: () => ({ password }),
  };
  try {
    const result = await requestJson('/api/auth/' + action, payload[action]());
    if (result.next === '/') {
      notice = result.message || '';
      tone = 'success';
      navigate('login');
    } else if (result.next) {
      location.replace(result.next);
    } else {
      flow = action === 'recover' ? 'recovery' : 'signup';
      notice = result.message;
      tone = 'success';
      cooldown(result.retryAfter);
      navigate(action === 'register' ? 'sent' : 'confirm');
    }
  } catch (error) {
    showRequestError(error);
  } finally {
    button.disabled = false;
    button.textContent = idleLabel;
    submitting = false;
    updateResend();
  }
});

const requested = url.searchParams.get('view');
if (fromEmail && /^(?:pkce_)?(?:[a-f0-9]{56}|[a-f0-9]{64})$/.test(linkToken) && ['signup', 'recovery'].includes(fragment.get('type'))) {
  page = 'link';
} else {
  page = views.has(requested) ? requested : 'login';
  if (fromEmail) {
    history.replaceState(null, '', '/');
    notice = 'Link inválido, expirado ou já usado. Se já confirmou o e-mail, entre ou recupere sua senha.';
    tone = 'error';
  }
}
render();
