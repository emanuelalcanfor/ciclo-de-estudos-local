function mountStudyAdmin(root, model) {
  const content = el('section', undefined, { 'aria-labelledby': 'adminHeading' });
  const feedback = el('p', '', { role: 'status', class: 'cloud-admin-feedback' });
  root.append(el('h2', 'Administração', { id: 'adminHeading' }), feedback, content);
  const singular = { pending: 'Pendente', approved: 'Autorizado', rejected: 'Recusado', suspended: 'Suspenso', revoked: 'Revogado' };
  const transitionNames = {
    approved: 'Autorizar', rejected: 'Recusar', suspended: 'Suspender', revoked: 'Revogar',
    revoke_sessions: 'Revogar sessões', delete_account: 'Excluir conta',
  };
  const transitions = {
    pending: ['approved', 'rejected'], approved: ['suspended', 'revoked', 'revoke_sessions'],
    rejected: ['approved'], suspended: ['approved', 'revoked', 'revoke_sessions'],
    revoked: ['approved', 'revoke_sessions', 'delete_account'],
  };
  const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const date = value => value ? dateFormat.format(new Date(value)) : '—';
  const mfaRefresh = '/estudos?view=profile&tab=administracao';

  function el(tag, text, attributes = {}) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }

  function action(label, listener, primary = false) {
    const button = el('button', label, { type: 'button', class: primary ? 'primary-btn' : 'secondary-btn' });
    button.addEventListener('click', listener);
    return button;
  }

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
        const verify = el('button', 'Verificar código', { type: 'submit', class: 'primary-btn' });
        form.append(el('label', 'Código do autenticador', { for: field.id }), field, verify);
        form.addEventListener('submit', async event => {
          event.preventDefault();
          verify.disabled = true;
          try {
            await requestJson('/api/mfa/verify', { factor: result.factor, code: field.value });
            location.replace(mfaRefresh);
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

  function transitionLabel(account, status) {
    if (status === 'approved' && account.status === 'suspended') return 'Reativar';
    if (status === 'approved' && account.status !== 'pending') return 'Restaurar acesso';
    return transitionNames[status];
  }

  function changeDialog(account, status, opener, reload) {
    const dialog = el('dialog', undefined, { class: 'cloud-admin-profile cloud-dialog', 'aria-labelledby': 'decisionTitle' });
    const label = transitionLabel(account, status);
    const heading = el('h2', label, { id: 'decisionTitle' });
    const reason = el('textarea', undefined, { id: 'decisionReason', maxlength: '500', rows: '3' });
    const message = el('p', '', { role: 'alert' });
    const cancel = action('Cancelar', () => dialog.close());
    const deletion = status === 'delete_account';
    const confirmation = el('input', undefined, { type: 'email', maxlength: '160', autocomplete: 'off' });
    const code = el('input', undefined, { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '10' });
    const description = {
      approved: 'A conta poderá acessar os estudos depois de entrar.',
      rejected: 'A solicitação ficará recusada até ser reavaliada.',
      suspended: 'A conta perderá o acesso e as sessões serão encerradas. Os dados serão preservados.',
      revoked: 'A autorização será removida e as sessões serão encerradas. Os dados serão preservados.',
      revoke_sessions: 'A conta manterá a situação atual. As sessões existentes serão encerradas e será necessário entrar novamente.',
      delete_account: 'A exclusão é permanente e remove a conta e seus registros de estudos. O histórico administrativo será preservado.',
    };
    const confirm = action(label, async () => {
      if (deletion && (confirmation.value !== account.email || !/^\d{6,10}$/.test(code.value))) {
        message.textContent = 'Digite o e-mail exatamente como exibido e informe o código atual do autenticador.';
        (confirmation.value !== account.email ? confirmation : code).focus();
        return;
      }
      confirm.disabled = true;
      cancel.disabled = true;
      message.textContent = '';
      try {
        if (deletion) {
          const { factor } = await requestJson('/api/mfa/prepare', {});
          await requestJson('/api/mfa/verify', { factor, code: code.value });
        }
        const target = { user: account.user_id, expected: account.status, reason: reason.value };
        await requestJson('/api/admin', status === 'revoke_sessions' || deletion
          ? { ...target, action: status, confirmation: deletion ? confirmation.value : undefined }
          : { ...target, status });
        dialog.close();
        if (await reload()) feedback.textContent = 'Ação registrada.';
        root.querySelector('#adminSearch')?.focus();
      } catch (error) {
        message.textContent = error.message;
        confirm.disabled = false;
        cancel.disabled = false;
      }
    }, true);
    const controls = el('div', undefined, { class: 'cloud-actions' });
    if (status === 'revoked' || deletion) confirm.className = 'danger-btn';
    controls.append(cancel, confirm);
    dialog.append(heading, el('p', `${account.name} · ${account.email}`), el('p', description[status]));
    if (deletion) dialog.append(labelled('E-mail da conta', confirmation), labelled('Código do autenticador', code));
    dialog.append(labelled('Motivo opcional', reason), message, controls);
    dialog.addEventListener('cancel', event => { if (confirm.disabled) event.preventDefault(); });
    dialog.addEventListener('close', () => { dialog.remove(); opener.focus(); }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  }

  function adminPanel() {
    const metrics = el('ul', undefined, { class: 'cloud-metrics', 'aria-label': 'Indicadores de acesso' });
    const overviewStatus = el('p', 'Carregando indicadores…', { role: 'status' });
    const filters = el('form', undefined, { class: 'cloud-filters', 'aria-label': 'Filtrar contas' });
    const search = el('input', undefined, { id: 'adminSearch', name: 'q', type: 'search', maxlength: '120' });
    const searchBox = el('span', undefined, { class: 'cloud-admin-search' });
    searchBox.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M10 3a7 7 0 1 0 4.19 12.61l4.6 4.6a1 1 0 0 0 1.42-1.42l-4.6-4.6A7 7 0 0 0 10 3Zm-5 7a5 5 0 1 1 10 0 5 5 0 0 1-10 0Z" clip-rule="evenodd"/></svg>';
    searchBox.append(search);
    const status = select('status', [['', 'Todas'], ...Object.entries(singular)]);
    const order = select('order', [['alphabetical', 'Nome A–Z'], ['newest', 'Mais recentes'], ['oldest', 'Mais antigas']]);
    const submit = el('button', 'Pesquisar', { type: 'submit', class: 'primary-btn' });
    filters.append(labelled('Nome ou e-mail', searchBox), labelled('Situação', status), labelled('Ordem', order), submit);
    const pinned = el('div', undefined, { class: 'cloud-admin-pinned' });
    pinned.hidden = true;
    const list = el('div', undefined, { class: 'cloud-accounts', 'aria-live': 'polite' });
    const pagination = el('div', undefined, { class: 'v433-pagination' });
    const pageLayout = el('div', undefined, { class: 'v435-page-layout' });
    const pageSummary = el('span', undefined, { class: 'v433-page-summary', role: 'status' });
    const pageControls = el('div', undefined, { class: 'v435-page-controls' });
    const pages = el('nav', undefined, { class: 'v433-pages', 'aria-label': 'Páginas de resultados' });
    pageControls.append(pages);
    pageLayout.append(pageSummary, pageControls);
    pagination.append(pageLayout);
    pagination.hidden = true;
    const timeline = el('ol', undefined, { class: 'cloud-timeline' });
    const section = el('section', undefined, { class: 'cloud-card', 'aria-labelledby': 'cloudAccountsTitle' });
    section.append(el('h2', 'Contas', { id: 'cloudAccountsTitle' }), filters, pinned, list, pagination);
    const history = el('section', undefined, { class: 'cloud-card', 'aria-labelledby': 'cloudActionsTitle' });
    history.append(el('h2', 'Atividade recente', { id: 'cloudActionsTitle' }), timeline);
    const overview = el('section', undefined, { class: 'cloud-card', 'aria-labelledby': 'cloudOverviewTitle' });
    const security = el('section', undefined, { class: 'cloud-card', 'aria-labelledby': 'cloudSecurityTitle' });
    overview.append(el('h3', 'Visão geral', { id: 'cloudOverviewTitle' }), overviewStatus, metrics);
    security.append(el('h3', 'Segurança administrativa', { id: 'cloudSecurityTitle' }),
      el('p', 'Segundo fator verificado nesta sessão. Operações irreversíveis exigem um novo código do autenticador.'));
    const navigation = el('nav', undefined, { class: 'cloud-admin-nav', 'aria-label': 'Área administrativa' });
    for (const [name, panel] of [['Visão geral', overview], ['Solicitações', section], ['Contas', section],
      ['Histórico', history], ['Segurança', security]]) {
      const button = action(name, () => {
        for (const element of [overview, section, history, security]) element.hidden = element !== panel;
        for (const tab of navigation.children) tab.setAttribute('aria-pressed', String(tab === button));
        if (panel === section) {
          showAdministrator = name === 'Contas';
          pinned.hidden = !showAdministrator || !pinned.childElementCount;
          status.value = name === 'Solicitações' ? 'pending' : '';
          if (name === 'Solicitações') search.value = '';
          section.querySelector('h2').textContent = name === 'Solicitações' ? 'Solicitações de acesso' : 'Contas';
          applyFilters();
        }
      });
      button.setAttribute('aria-pressed', String(panel === overview));
      navigation.append(button);
    }
    section.hidden = history.hidden = security.hidden = true;
    content.append(navigation, overview, section, history, security);
    const pageSize = 5;
    let offsets = [0];
    let showAdministrator = false;
    let administrator;
    let requestId = 0;
    let applied = new URLSearchParams(new FormData(filters));

    function renderAccount(account) {
      const ownAccount = account.user_id === model.user.id;
      const row = el('article', undefined, { class: 'cloud-account', 'data-pinned': String(ownAccount) });
      const data = el('div', undefined, { class: 'cloud-account-details' });
      const groups = [
        ['Conta', [['Cadastro', date(account.created_at)], ['E-mail confirmado', date(account.email_confirmed_at)],
          ...(account.is_admin ? [] : [['Papel', 'Estudante']])]],
        ['Acesso', [['Último acesso', date(account.last_sign_in_at)], ['Permissão alterada', date(account.changed_at)],
          ['Sessões válidas', String(account.session_count ?? '—')]]],
      ];
      for (const [title, details] of groups) {
        const block = el('div', undefined, { class: 'cloud-account-detail-group' });
        const fields = el('dl');
        for (const [name, value] of details) {
          const field = el('div');
          field.append(el('dt', name), el('dd', value));
          fields.append(field);
        }
        block.append(el('h4', title), fields);
        data.append(block);
      }
      const identity = el('header', undefined, { class: 'cloud-account-identity' });
      const initials = account.name.trim().split(/\s+/u).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase();
      const names = el('div');
      const name = el('h3', account.name);
      if (ownAccount) name.append(el('span', 'Você', { class: 'cloud-admin-self' }));
      names.append(name, el('p', account.email));
      identity.append(el('span', initials || '?', { class: 'cloud-admin-avatar', 'aria-hidden': 'true' }), names,
        el('span', account.is_admin ? 'Administrador' : singular[account.status], {
          class: 'cloud-admin-status', 'data-status': account.is_admin ? 'administrator' : account.status,
        }));
      row.append(identity, data);
      if (!account.is_admin) {
        const menu = el('details', undefined, { class: 'cloud-account-menu' });
        const opener = el('summary', undefined, { 'aria-label': 'Ações de ' + account.name });
        opener.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
        const controls = el('div', undefined, { class: 'cloud-actions' });
        for (const target of transitions[account.status]) {
          const button = action(transitionLabel(account, target), () => {
            menu.open = false;
            changeDialog(account, target, opener, load);
          }, target === 'approved');
          if (target === 'approved' && !account.email_confirmed_at) {
            button.disabled = true;
            button.title = 'É necessário confirmar o e-mail.';
          }
          controls.append(button);
        }
        menu.addEventListener('keydown', event => {
          if (event.key === 'Escape' && menu.open) {
            event.stopPropagation();
            menu.open = false;
            opener.focus();
          }
        });
        menu.append(opener, controls);
        identity.append(menu);
      }
      return row;
    }

    function renderPages(nextOffset, count) {
      const page = offsets.length;
      pagination.hidden = page === 1 && nextOffset === null;
      pageSummary.textContent = `${(page - 1) * pageSize + 1}–${(page - 1) * pageSize + count} resultados`;
      function arrow(label, direction, move, disabled) {
        const button = action(label, () => {
          move();
          load(true);
        });
        button.className = 'v433-page-btn v433-page-arrow';
        button.setAttribute('aria-label', label);
        button.disabled = disabled;
        button.innerHTML = `<span class="page-content"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${direction === 'previous' ? 'm14 6-6 6 6 6' : 'm10 6 6 6-6 6'}"/></svg></span>`;
        return button;
      }
      pages.replaceChildren(
        arrow('Página anterior', 'previous', () => offsets.pop(), page === 1),
        el('span', String(page), { class: 'v433-page-btn is-active', 'aria-current': 'page', 'aria-label': `Página ${page}`, tabindex: '-1' }),
        arrow('Próxima página', 'next', () => offsets.push(nextOffset), nextOffset === null),
      );
    }

    async function load(focusPage = false) {
      const id = ++requestId;
      feedback.textContent = '';
      list.setAttribute('aria-busy', 'true');
      pagination.hidden = true;
      if (!list.childElementCount) list.textContent = 'Carregando contas…';
      try {
        const offset = offsets.at(-1);
        applied.set('offset', String(offset));
        const ownQuery = new URLSearchParams({ q: model.user.email.slice(0, 120), status: 'approved' });
        const [result, own] = await Promise.all([
          requestJson('/api/admin?' + applied),
          showAdministrator && !administrator ? requestJson('/api/admin?' + ownQuery) : null,
        ]);
        if (id !== requestId) return;
        if (showAdministrator) {
          administrator ??= own?.accounts?.find(account => account.user_id === model.user.id);
          pinned.replaceChildren(renderAccount(administrator ?? {
            user_id: model.user.id, name: model.user.name, email: model.user.email, is_admin: true,
          }));
          pinned.hidden = false;
        }
        const counts = result.counts || {};
        const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
        const indicators = [['Total de contas', total], ['Acessos autorizados', counts.approved ?? 0],
          ['Solicitações pendentes', counts.pending ?? 0], ['Acessos suspensos', counts.suspended ?? 0],
          ['Acessos revogados', counts.revoked ?? 0], ['Solicitações recusadas', counts.rejected ?? 0],
          ['Entraram nos últimos 7 dias', result.activeCount], ['Cadastros em 7 dias', result.newCount]];
        metrics.replaceChildren(...indicators.map(([label, value]) => {
          const li = el('li', label);
          li.append(el('strong', String(value)));
          return li;
        }));
        overviewStatus.hidden = true;
        const accounts = result.accounts || [];
        const rows = accounts.flatMap((account, index) => account.user_id === model.user.id ? [] : [{ account, index }]);
        if (!rows.length && offsets.length > 1) {
          offsets.pop();
          return load(focusPage);
        }
        list.replaceChildren(...rows.slice(0, pageSize).map(({ account }) => renderAccount(account)));
        if (!rows.length) list.textContent = 'Nenhuma conta encontrada.';
        // O deslocamento da RPC inclui o administrador, exibido em um bloco fixo à parte.
        const nextOffset = rows.length > pageSize ? offset + rows[pageSize].index : null;
        renderPages(nextOffset, Math.min(rows.length, pageSize));
        if (focusPage) pages.querySelector('[aria-current="page"]')?.focus();
        timeline.replaceChildren(...(result.history || []).map(item => {
          const verb = { revoke_sessions: 'encerrou as sessões de', delete_account: 'excluiu' }[item.operation];
          const target = item.target || 'conta removida';
          const detail = verb ? `${verb} ${target}` : `alterou ${target} de ${singular[item.previous]} para ${singular[item.current]}`;
          return el('li', `${date(item.created_at)} · ${item.actor || 'Administrador'} ${detail}.${item.reason ? ' Motivo: ' + item.reason : ''}`);
        }));
        if (!timeline.childElementCount) timeline.append(el('li', 'Nenhuma decisão registrada.'));
        return true;
      } catch (error) {
        if (id !== requestId) return;
        if (error.status === 403) {
          content.replaceChildren();
          feedback.textContent = 'Acesso administrativo indisponível. Recarregue para verificar a sessão.';
          return;
        }
        list.replaceChildren(action('Tentar novamente', load));
        if (!metrics.childElementCount) {
          overviewStatus.hidden = false;
          overviewStatus.replaceChildren(action('Tentar novamente', load));
        }
        feedback.textContent = 'Não foi possível carregar as contas.';
      } finally {
        if (id === requestId) list.removeAttribute('aria-busy');
      }
    }

    function applyFilters() {
      applied = new URLSearchParams(new FormData(filters));
      offsets = [0];
      load();
    }
    filters.addEventListener('submit', event => {
      event.preventDefault();
      applyFilters();
    });
    load();
  }

  if (model.mfa) adminPanel();
  else mfaSetup();
}
