const content = document.querySelector('#adminContent');
const feedback = document.querySelector('#cloudFeedback');
const statusNames = { pending: 'Pendentes', approved: 'Autorizados', rejected: 'Recusados', revoked: 'Revogados' };
const singular = { pending: 'Pendente', approved: 'Autorizado', rejected: 'Recusado', revoked: 'Revogado' };
const transitionNames = { approved: 'Autorizar', rejected: 'Recusar', revoked: 'Revogar' };
const transitions = { pending: ['approved', 'rejected'], approved: ['revoked'], rejected: ['approved'], revoked: ['approved'] };
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const date = value => value ? dateFormat.format(new Date(value)) : '—';

function el(tag, text, attributes = {}) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

function action(label, listener, primary = false) {
  const button = el('button', label, { type: 'button', class: primary ? 'inlinebtn' : 'cloud-secondary' });
  button.addEventListener('click', listener);
  return button;
}

document.body.dataset.cloudTheme = ['dark', 'black'].includes(model.theme) ? model.theme : 'light';
document.querySelector('#cloudLogout').addEventListener('click', async () => {
  try {
    await requestJson('/api/auth/logout', {});
    location.replace('/');
  } catch {
    feedback.textContent = 'Não foi possível sair. Tente novamente.';
  }
});

function mfaSetup() {
  const panel = el('div', undefined, { class: 'cloud-card' });
  panel.append(el('h2', 'Autenticação em duas etapas'));
  const setupStatus = el('p', 'Confirme o segundo fator para acessar a administração.', { role: 'status' });
  const setup = action('Abrir autenticação', async () => {
    setup.disabled = true;
    try {
      const result = await requestJson('/api/mfa/prepare', {});
      setup.remove();
      if (result.secret) {
        setupStatus.textContent = 'Adicione a conta no aplicativo autenticador usando o QR ou a chave abaixo.';
        if (typeof result.qr === 'string' && result.qr.startsWith('data:image/svg+xml;')) {
          panel.append(el('img', undefined, { src: result.qr, alt: 'QR para configurar o autenticador', class: 'cloud-qr' }));
        }
        panel.append(el('p', result.secret, { class: 'cloud-totp-key' }));
      } else setupStatus.textContent = 'Informe o código atual do seu aplicativo autenticador.';
      const form = el('form');
      const field = el('input', undefined, {
        id: 'totpCode', inputmode: 'numeric', autocomplete: 'one-time-code', required: '', pattern: '[0-9]{6,10}',
      });
      const verify = el('button', 'Verificar código', { type: 'submit', class: 'inlinebtn' });
      form.append(el('label', 'Código do autenticador', { for: field.id }), field, verify);
      form.addEventListener('submit', async event => {
        event.preventDefault();
        verify.disabled = true;
        try {
          await requestJson('/api/mfa/verify', { factor: result.factor, code: field.value });
          location.replace('/admin');
        } catch (error) {
          feedback.textContent = error.message;
          verify.disabled = false;
        }
      });
      panel.append(form);
      field.focus();
    } catch (error) {
      feedback.textContent = error.message;
      setup.disabled = false;
    }
  }, true);
  panel.append(setupStatus, setup);
  content.append(panel);
}

function select(name, options) {
  const field = el('select', undefined, { id: name, name });
  for (const [value, label] of options) field.append(el('option', label, { value }));
  return field;
}

function labelled(label, control) {
  const field = el('label', label);
  field.append(control);
  return field;
}

function changeDialog(account, status, opener, reload) {
  const dialog = el('dialog', undefined, { class: 'cloud-card cloud-dialog', 'aria-labelledby': 'decisionTitle' });
  const label = status === 'approved' && account.status !== 'pending' ? 'Restaurar acesso' : transitionNames[status];
  const heading = el('h2', label, { id: 'decisionTitle' });
  const reason = el('textarea', undefined, { id: 'decisionReason', maxlength: '500', rows: '3' });
  const message = el('p', '', { role: 'alert' });
  const cancel = action('Cancelar', () => dialog.close());
  const confirm = action(label, async () => {
    confirm.disabled = true;
    cancel.disabled = true;
    try {
      await requestJson('/api/admin', { user: account.user_id, expected: account.status, status, reason: reason.value });
      dialog.close();
      await reload();
      feedback.textContent = 'Decisão registrada.';
    } catch (error) {
      message.textContent = error.message;
      confirm.disabled = false;
      cancel.disabled = false;
    }
  }, true);
  const controls = el('div', undefined, { class: 'cloud-actions' });
  controls.append(cancel, confirm);
  dialog.append(heading, el('p', `${account.name} · ${account.email}`), labelled('Motivo opcional', reason), message, controls);
  dialog.addEventListener('cancel', event => { if (confirm.disabled) event.preventDefault(); });
  dialog.addEventListener('close', () => { dialog.remove(); opener.focus(); }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  cancel.focus();
}

function adminPanel() {
  const metrics = el('ul', undefined, { class: 'cloud-metrics', 'aria-label': 'Indicadores de acesso' });
  const filters = el('form', undefined, { class: 'cloud-filters', 'aria-label': 'Filtrar contas' });
  const search = el('input', undefined, { id: 'adminSearch', name: 'q', type: 'search', maxlength: '120' });
  const status = select('status', [['', 'Todas'], ...Object.entries(singular)]);
  const order = select('order', [['newest', 'Mais recentes'], ['oldest', 'Mais antigas']]);
  const submit = el('button', 'Pesquisar', { type: 'submit', class: 'inlinebtn' });
  filters.append(labelled('Nome ou e-mail', search), labelled('Situação', status), labelled('Cadastro', order), submit);
  const list = el('div', undefined, { class: 'cloud-accounts', 'aria-live': 'polite' });
  const pages = el('nav', undefined, { class: 'cloud-actions', 'aria-label': 'Páginas de resultados' });
  const timeline = el('ol', undefined, { class: 'cloud-timeline' });
  const section = el('section', undefined, { class: 'cloud-card', 'aria-labelledby': 'cloudAccountsTitle' });
  section.append(el('h2', 'Contas', { id: 'cloudAccountsTitle' }), filters, list, pages);
  const history = el('section', undefined, { class: 'cloud-card', 'aria-labelledby': 'cloudActionsTitle' });
  history.append(el('h2', 'Atividade recente', { id: 'cloudActionsTitle' }), timeline);
  content.append(metrics, section, history);
  let offset = 0;
  let requestId = 0;
  let applied = new URLSearchParams(new FormData(filters));

  function renderAccount(account) {
    const row = el('article', undefined, { class: 'cloud-account' });
    const data = el('dl');
    const details = [
      ['Situação', singular[account.status]], ['Papel', account.is_admin ? 'Administrador' : 'Estudante'],
      ['Cadastro', date(account.created_at)], ['E-mail confirmado', date(account.email_confirmed_at)],
      ['Último acesso', date(account.last_sign_in_at)], ['Permissão alterada', date(account.changed_at)],
    ];
    for (const [name, value] of details) {
      const field = el('div');
      field.append(el('dt', name), el('dd', value));
      data.append(field);
    }
    row.append(el('h3', account.name), el('p', account.email), data);
    if (!account.is_admin) {
      const controls = el('div', undefined, { class: 'cloud-actions' });
      for (const target of transitions[account.status]) {
        const label = target === 'approved' && account.status !== 'pending' ? 'Restaurar acesso' : transitionNames[target];
        const button = action(label, () => changeDialog(account, target, button, load), target === 'approved');
        if (target === 'approved' && !account.email_confirmed_at) {
          button.disabled = true;
          button.title = 'É necessário confirmar o e-mail.';
        }
        controls.append(button);
      }
      row.append(controls);
    }
    return row;
  }

  async function load() {
    const id = ++requestId;
    feedback.textContent = '';
    list.setAttribute('aria-busy', 'true');
    pages.replaceChildren();
    if (!list.childElementCount) list.textContent = 'Carregando contas…';
    try {
      applied.set('offset', String(offset));
      const result = await requestJson('/api/admin?' + applied);
      if (id !== requestId) return;
      const counts = result.counts || {};
      const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
      const indicators = [['Total', total], ...Object.entries(statusNames).map(([key, label]) => [label, counts[key] || 0]),
        ['Cadastros em 7 dias', result.newCount]];
      metrics.replaceChildren(...indicators.map(([label, value]) => {
        const li = el('li', label);
        li.append(el('strong', String(value)));
        return li;
      }));
      const accounts = result.accounts || [];
      list.replaceChildren(...accounts.slice(0, 25).map(renderAccount));
      if (!accounts.length) list.textContent = 'Nenhuma conta encontrada.';
      if (offset) pages.append(action('Página anterior', () => { offset -= 25; load(); }));
      if (accounts.length > 25) pages.append(action('Próxima página', () => { offset += 25; load(); }));
      timeline.replaceChildren(...(result.history || []).map(item =>
        el('li', `${date(item.created_at)} · ${item.actor || 'Administrador'} alterou ${item.target || 'conta removida'} de ${singular[item.previous]} para ${singular[item.current]}.${item.reason ? ' Motivo: ' + item.reason : ''}`)));
      if (!timeline.childElementCount) timeline.append(el('li', 'Nenhuma decisão registrada.'));
    } catch (error) {
      if (id !== requestId) return;
      if (error.status === 403) {
        location.replace('/admin');
        return;
      }
      list.replaceChildren(action('Tentar novamente', load));
      feedback.textContent = 'Não foi possível carregar as contas.';
    } finally {
      if (id === requestId) list.removeAttribute('aria-busy');
    }
  }

  filters.addEventListener('submit', event => {
    event.preventDefault();
    applied = new URLSearchParams(new FormData(filters));
    offset = 0;
    load();
  });
  load();
}

if (model.mfa) adminPanel();
else mfaSetup();
