const authApp = document.querySelector('#app');
const views = new Set(['login', 'register', 'recover', 'confirm', 'reset']);
let flow = new URL(location.href).searchParams.get('flow') === 'recovery' ? 'recovery' : 'signup';
let previousEmail = '';
let notice = '';

function alternateForm(html) {
  const markup = new DOMParser().parseFromString(richAuth(), 'text/html');
  const shell = markup.querySelector('.proposedAuth');
  if (!shell) throw new Error('Layout de entrada indisponível.');
  shell.querySelector('.authInner').innerHTML = html;
  return shell;
}

function formForStep() {
  const emailControl = '<div class="field"><label for="demoEmail">E-mail</label><input id="demoEmail" type="email" autocomplete="email" maxlength="160" required></div>';
  const codeControl = '<div class="field"><label for="emailCode">Código do e-mail</label><input id="emailCode" inputmode="numeric" pattern="[0-9]{6,10}" autocomplete="one-time-code" required></div>';
  const options = {
    recover: ['Recuperar senha', emailControl, 'Enviar código'],
    confirm: [flow === 'recovery' ? 'Verificar recuperação' : 'Confirmar e-mail', emailControl + codeControl, 'Verificar código'],
    reset: ['Definir nova senha', passwordField('demoPassword', 'Nova senha', 'Mínimo de 12 caracteres', 12)
      + passwordField('demoConfirmPassword', 'Confirmar nova senha', 'Digite a senha novamente', 12), 'Salvar nova senha'],
  };
  const [heading, fields, submit] = options[page];
  return alternateForm(`<h1>${heading}</h1><form id="localAuthForm">${fields}
    <p class="local-auth-feedback" id="localAuthFeedback" role="alert"></p>
    <button class="primary" type="submit">${submit}</button>
    </form><div class="authFooter"><button type="button" class="textButton" data-auth-view="login">Voltar à entrada</button></div>`);
}

function render() {
  authApp.classList.add('auth-screen');
  applyPalette();
  if (page === 'login' || page === 'register') authApp.innerHTML = richAuth();
  else authApp.replaceChildren(formForStep());
  const feedback = document.querySelector('#localAuthFeedback');
  feedback.textContent = notice;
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
  const url = page === 'login' ? '/' : `/?view=${page}${page === 'confirm' ? '&flow=' + flow : ''}`;
  history.replaceState(null, '', url);
  render();
  document.querySelector('h1')?.setAttribute('tabindex', '-1');
  document.querySelector('h1')?.focus();
}

authApp.addEventListener('click', event => {
  const eye = event.target.closest('[data-password]');
  if (eye) togglePass(eye.dataset.password, eye);
  const link = event.target.closest('[data-auth-view]');
  if (link) {
    previousEmail = document.querySelector('#demoEmail')?.value || previousEmail;
    notice = '';
    if (link.dataset.authView === 'confirm') flow = 'signup';
    navigate(link.dataset.authView);
  }
});

authApp.addEventListener('submit', async event => {
  if (event.target.id !== 'localAuthForm') return;
  event.preventDefault();
  const button = event.target.querySelector('button[type=submit]');
  const feedback = document.querySelector('#localAuthFeedback');
  const password = document.querySelector('#demoPassword')?.value;
  const confirmation = document.querySelector('#demoConfirmPassword')?.value;
  if (confirmation !== undefined && password !== confirmation) {
    feedback.textContent = 'As senhas devem coincidir.';
    return;
  }
  if (['register', 'reset'].includes(page) &&
      !(password.length >= 12 && /[a-z]/.test(password) && /[A-Z]/.test(password)
      && /[0-9]/.test(password) && /[^a-zA-Z0-9\s]/.test(password) && new TextEncoder().encode(password).length <= 72)) {
    feedback.textContent = 'Confira os requisitos da senha.';
    return;
  }
  if (button.disabled) return;
  button.disabled = true;
  feedback.textContent = '';
  previousEmail = document.querySelector('#demoEmail')?.value || previousEmail;
  const payload = {
    login: () => ({ email: previousEmail, password, remember: document.querySelector('#localRemember').checked }),
    register: () => ({ email: previousEmail, password, name: document.querySelector('#localName').value }),
    recover: () => ({ email: previousEmail }),
    confirm: () => ({ email: previousEmail, token: document.querySelector('#emailCode').value, type: flow }),
    reset: () => ({ password }),
  };
  try {
    const result = await requestJson('/api/auth/' + page, payload[page]());
    if (result.next === '/') {
      notice = result.message || '';
      navigate('login');
    } else if (result.next) {
      location.replace(result.next);
    } else {
      flow = page === 'recover' ? 'recovery' : 'signup';
      notice = result.message;
      navigate('confirm');
    }
  } catch (error) {
    feedback.textContent = error.status ? error.message : 'Falha de conexão. Tente novamente.';
  } finally {
    button.disabled = false;
  }
});

const requested = new URL(location.href).searchParams.get('view');
page = views.has(requested) ? requested : 'login';
render();
