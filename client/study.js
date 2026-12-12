const user = Object.freeze(initial.user);
const key = value => 'ciclo_cloud_' + user.id + '__' + value;
const stateKey = key('ciclo_estudos_pessoal_v2');
const draftKey = key('pending');
const fields = new Map([
  ['ciclo_estudos_theme_v1', 'theme'],
  ['ciclo_estudos_accent_theme_v1', 'accent'],
  ['ciclo_estudos_motion_preference_v1', 'motion'],
  ['ciclo_estudos_sidebar_compact_v1', 'compact'],
  ['ciclo_estudos_local_profile_v1', 'profile'],
].map(([name, field]) => [key(name), field]));
const data = new Map();
let revision = initial.revision;
let committed = JSON.stringify(initial.body);
let desired = committed;
let flight = null;
let flushing = null;
let scheduled;
let blocked = false;
let conflict = false;
let statusBar;
let notice;
let buttons;
let checkInProgress = false;
let leaving = false;
let pendingStatus = '';

function loadDocument(document) {
  data.delete(stateKey);
  if (document.state !== null) data.set(stateKey, JSON.stringify(document.state));
  for (const [name, field] of fields) {
    data.delete(name);
    if (typeof document.preferences[field] === 'string') data.set(name, document.preferences[field]);
  }
}

function snapshot() {
  const preferences = {};
  for (const [name, field] of fields) if (data.has(name)) preferences[field] = data.get(name);
  return JSON.stringify({ state: JSON.parse(data.get(stateKey) || 'null'), preferences });
}

function journal() {
  try {
    if (desired === committed && !flight) {
      sessionStorage.removeItem(draftKey);
    } else {
      sessionStorage.setItem(draftKey, JSON.stringify({ revision, desired, flight }));
    }
    return true;
  } catch {
    return false;
  }
}

function mark(message, actions = false) {
  pendingStatus = message;
  if (!statusBar) return;
  notice.textContent = message;
  buttons.hidden = !actions;
  statusBar.hidden = !message;
}

function downloadDocument(record, filename) {
  const backup = { ...(record.state || { version: 2, subjects: [], cycle: [], history: [] }), cicloCloudPreferences: record.preferences };
  const file = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = file;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(file), 1000);
}

function schedule() {
  if (blocked || conflict) return;
  clearTimeout(scheduled);
  scheduled = setTimeout(flush, 300);
}

function changed(name) {
  if (name !== stateKey && !fields.has(name)) return;
  desired = snapshot();
  const protectedDraft = journal();
  if (conflict) {
    mark('Há alterações em outro dispositivo. Baixe este rascunho antes de recarregar.', true);
    return;
  }
  if (desired === committed && !flight) {
    clearTimeout(scheduled);
    mark('');
    return;
  }
  mark(protectedDraft ? 'Alterações aguardando sincronização.' : 'Rascunho sem cópia nesta guia. Baixe uma cópia antes de sair.', !protectedDraft);
  schedule();
}

function suspend() {
  if (leaving) return;
  blocked = true;
  document.documentElement.style.visibility = 'hidden';
  location.replace('/acesso');
}

async function recheck() {
  if (leaving || blocked || checkInProgress) return;
  checkInProgress = true;
  try {
    const current = await requestJson('/api/access');
    if (current.id !== user.id || current.status !== 'approved') suspend();
    else document.documentElement.style.visibility = '';
  } catch {
    // A connection failure cannot authorize server operations.
    if (desired !== committed) mark('Sem confirmação da sincronização. Tente novamente ou baixe o rascunho.', true);
  } finally {
    checkInProgress = false;
  }
}

function flush() {
  if (flushing) return flushing;
  if (conflict || blocked || leaving || (desired === committed && !flight)) return Promise.resolve();
  flushing = (async () => {
    while (desired !== committed || flight) {
      flight ??= { revision, mutation: crypto.randomUUID(), value: desired };
      journal();
      mark('Sincronizando alterações…');
      try {
        const reply = await requestJson('/api/study', {
          account: user.id,
          revision: flight.revision,
          mutation: flight.mutation,
          document: JSON.parse(flight.value),
        });
        if (!Number.isInteger(reply.revision)) throw new Error('Resposta de sincronização incompleta.');
        revision = reply.revision;
        committed = flight.value;
        flight = null;
        journal();
      } catch (error) {
        if (error.status === 401 || error.status === 403) {
          suspend();
        } else if (error.status === 409) {
          conflict = true;
          mark('Outro dispositivo atualizou seus dados. Baixe o rascunho e recarregue para comparar as versões.', true);
        } else if (error.status === 400 || error.status === 413) {
          flight = null;
          journal();
          mark('O servidor recusou as alterações. Baixe o rascunho e confira seu tamanho e formato.', true);
        } else {
          mark('Sincronização pendente. Tente novamente ou baixe o rascunho.', true);
        }
        return;
      }
      if (blocked || leaving) return;
    }
    mark('Alterações sincronizadas.');
    setTimeout(() => {
      if (desired === committed && !flight) mark('');
    }, 2500);
  })().finally(() => { flushing = null; });
  return flushing;
}

async function logout() {
  await flush();
  if (desired !== committed || flight) {
    mark('Exporte o rascunho ou sincronize as alterações antes de sair.', true);
    return;
  }
  await completeLogout();
}

async function completeLogout() {
  try {
    await requestJson('/api/auth/logout', {});
    leaving = true;
    for (const name of Object.keys(sessionStorage)) {
      if (name.startsWith(key(''))) sessionStorage.removeItem(name);
    }
    location.replace('/');
  } catch {
    mark('Não foi possível sair da conta. Tente novamente.', true);
  }
}

window.CicloStorage = Object.freeze({
  get length() { return data.size; },
  key: index => [...data.keys()][index] ?? null,
  getItem: name => data.get(name) ?? null,
  setItem(name, value) {
    if (blocked) throw new Error('Acesso interrompido.');
    if (conflict && (name === stateKey || fields.has(name))) throw new Error('Rascunho em conflito.');
    if (data.get(name) === String(value)) return;
    data.set(name, String(value));
    changed(name);
  },
  removeItem(name) {
    if (data.delete(name)) changed(name);
  },
});

window.CicloLocal = Object.freeze({
  user, key, logout, current: () => user,
  LOGIN: '/', APP: '/estudos',
  portableBackup: state => ({ ...state, cicloCloudPreferences: JSON.parse(snapshot()).preferences }),
  restorePreferences(preferences) {
    if (!preferences || typeof preferences !== 'object') return;
    const acceptable = {
      theme: /^(light|dark|black)$/, accent: /^[a-z][a-z0-9-]{0,30}$/,
      motion: /^(system|on|off)$/, compact: /^[01]$/,
    };
    for (const [name, field] of fields) {
      const value = preferences[field];
      if (typeof value === 'string' && acceptable[field]?.test(value)) window.CicloStorage.setItem(name, value);
    }
  },
  async changePassword(old, password) {
    await flush();
    if (desired !== committed || flight) throw new Error('Sincronize seus dados antes de alterar a senha.');
    await requestJson('/api/auth/change', { old, password });
    location.replace('/');
  },
});

loadDocument(initial.body);
committed = snapshot();
desired = committed;
try {
  const saved = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
  if (saved && typeof saved.desired === 'string') {
    desired = saved.desired;
    if (saved.revision === revision || saved.flight?.mutation === initial.mutation_id) {
      if (saved.flight?.revision === revision) flight = saved.flight;
      loadDocument(JSON.parse(desired));
      schedule();
    } else if (desired === committed && !saved.flight) {
      desired = committed;
      journal();
    } else {
      conflict = true;
      pendingStatus = 'Há um rascunho de uma revisão anterior. Baixe uma cópia para comparar com os dados atuais.';
    }
  }
} catch {
  desired = committed;
  pendingStatus = 'O rascunho desta guia está ilegível.';
}

addEventListener('beforeunload', event => {
  if (!leaving && !blocked && (desired !== committed || flight)) {
    event.preventDefault();
    event.returnValue = true;
  }
});
addEventListener('online', () => { recheck(); flush(); });
addEventListener('pageshow', recheck);
addEventListener('pagehide', () => { document.documentElement.style.visibility = 'hidden'; });
document.addEventListener('visibilitychange', () => { if (!document.hidden) recheck(); });
setInterval(() => { if (!document.hidden) recheck(); }, 30_000);

function syncButton(text, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary-btn';
  button.textContent = text;
  button.addEventListener('click', action);
  return button;
}

document.addEventListener('DOMContentLoaded', () => {
  statusBar = document.createElement('aside');
  statusBar.className = 'cloud-sync';
  notice = document.createElement('span');
  notice.setAttribute('role', 'status');
  buttons = document.createElement('div');
  buttons.append(syncButton('Tentar novamente', flush),
    syncButton('Baixar rascunho', () => downloadDocument(JSON.parse(desired), 'ciclo-alteracoes-pendentes.json')),
    syncButton('Descartar rascunho', confirmDiscard));
  statusBar.append(notice, buttons);
  document.body.append(statusBar);
  new ResizeObserver(() => {
    const height = statusBar.offsetHeight;
    document.documentElement.style.setProperty('--cloud-sync-offset', `${height ? height + 8 : 0}px`);
  }).observe(statusBar);
  mark(pendingStatus, !!pendingStatus);

  const security = document.querySelector('#localPasswordForm');
  if (security) security.after(syncButton('Versões anteriores', openVersions));
  if (initial.admin) {
    const profile = document.querySelector('#profileView');
    const tabs = profile?.querySelector('.account-tabs');
    if (tabs) {
      const adminTab = document.createElement('button');
      adminTab.type = 'button';
      adminTab.dataset.accountTab = 'administracao';
      adminTab.setAttribute('aria-pressed', 'false');
      adminTab.textContent = 'Administração';
      const adminPane = document.createElement('div');
      adminPane.dataset.accountPane = 'administracao';
      adminPane.className = 'cloud-admin-profile';
      adminPane.hidden = true;
      tabs.append(adminTab);
      profile.querySelector('[data-account-pane="seguranca"]').after(adminPane);
      adminTab.addEventListener('click', () => mountStudyAdmin(adminPane, initial), { once: true });
      const query = new URLSearchParams(location.search);
      if (query.get('view') === 'profile' && query.get('tab') === 'administracao') {
        window.addEventListener('load', () => adminTab.click(), { once: true });
      }
    }
  }
  const icons = [
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3-6 10-6 10 6 10 6-3 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="3"/></svg>',
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m3 3 18 18M10 6h2c7 0 10 6 10 6a15 15 0 0 1-3 3M6 7a15 15 0 0 0-4 5s3 6 10 6h2"/></svg>',
  ];
  security?.querySelectorAll('input[type=password]').forEach(input => {
    if (input.autocomplete === 'new-password') input.minLength = 12;
    const wrapper = document.createElement('span');
    wrapper.className = 'cloud-password';
    input.before(wrapper);
    const toggle = syncButton('Mostrar senha', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      toggle.innerHTML = icons[Number(show)];
      toggle.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
      toggle.setAttribute('aria-pressed', String(show));
    });
    toggle.className = 'cloud-password-toggle';
    toggle.setAttribute('aria-label', 'Mostrar senha');
    toggle.setAttribute('aria-pressed', 'false');
    toggle.innerHTML = icons[0];
    wrapper.append(input, toggle);
  });
  const profileMenu = document.querySelector('#cloudProfileMenu');
  const profileTrigger = document.querySelector('[popovertarget="cloudProfileMenu"]');
  if (profileMenu && profileTrigger) {
    const position = () => {
      const trigger = profileTrigger.getBoundingClientRect();
      profileMenu.style.top = `${trigger.bottom + 8}px`;
      profileMenu.style.right = `${Math.max(12, document.documentElement.clientWidth - trigger.right)}px`;
    };
    profileMenu.addEventListener('beforetoggle', event => {
      if (event.newState === 'open') position();
    });
    profileMenu.addEventListener('toggle', () => {
      profileTrigger.setAttribute('aria-expanded', String(profileMenu.matches(':popover-open')));
    });
    window.addEventListener('resize', () => {
      if (profileMenu.matches(':popover-open')) position();
    });
    window.addEventListener('scroll', () => {
      if (!profileMenu.matches(':popover-open')) return;
      const trigger = profileTrigger.getBoundingClientRect();
      if (trigger.bottom <= 0 || trigger.top >= window.innerHeight) profileMenu.hidePopover();
      else position();
    }, { passive: true });
    document.querySelector('#cloudProfileLogout').addEventListener('click', logout);
  }
  document.querySelector('[data-cloud-reload]')?.addEventListener('click', () => location.reload());
  document.addEventListener('click', event => {
    if (event.target.closest('[data-cloud-external]')) event.stopPropagation();
  }, true);
});

function panel(title) {
  const dialog = document.createElement('dialog');
  dialog.className = 'cloud-sync-dialog';
  const heading = document.createElement('h2');
  heading.id = 'cloudSyncDialogHeading';
  heading.textContent = title;
  dialog.setAttribute('aria-labelledby', heading.id);
  const content = document.createElement('div');
  dialog.append(heading, content, syncButton('Fechar', () => dialog.close()));
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
  return { dialog, content };
}

function confirmDiscard() {
  const { content } = panel('Descartar alterações pendentes?');
  const copy = document.createElement('p');
  copy.textContent = 'Baixe um rascunho para guardar suas alterações. Ao descartar, os dados confirmados no servidor serão recarregados.';
  content.append(copy, syncButton('Descartar e recarregar', async () => {
    await flushing;
    leaving = true;
    try { sessionStorage.removeItem(draftKey); } catch { /* Storage can be unavailable. */ }
    location.reload();
  }));
}

async function openVersions() {
  const { content } = panel('Versões anteriores');
  content.textContent = 'Carregando versões…';
  try {
    const revisions = await requestJson('/api/study/revisions');
    content.replaceChildren();
    if (!revisions.length) content.textContent = 'Ainda não há versões anteriores.';
    for (const item of revisions) {
      const when = new Date(item.updated_at).toLocaleString('pt-BR');
      content.append(syncButton('Baixar versão de ' + when, async () => {
        try {
          const record = await requestJson('/api/study/revisions?revision=' + item.revision);
          downloadDocument(record, 'ciclo-versao-' + item.revision + '.json');
        } catch (error) {
          mark(error.message);
        }
      }));
    }
  } catch (error) {
    content.textContent = error.message;
  }
}
