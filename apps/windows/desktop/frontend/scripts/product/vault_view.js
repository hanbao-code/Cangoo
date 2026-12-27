'use strict';

// 密码列表与分栏展示、详情行和翻页控件。
const createProductVaultView = ({
  setRuntimeText, currentRecordForAction, runtime, activeEditModal, byId, readRecordField,
  refreshControls, appendStaticIcon, requestRecordFavorite, requestStrengthRetry, fixedText,
  currentRecordDetailIdentity, cancelFieldReads, stopRecordTotp, clearRecoveryActions,
  copyRecordField, toggleRecordReveal, syncRecordRevealAccessibility, requestRecordTotp,
  copyRecordTotp, startRecordTotp, toggleRecoveryReveal, copyRecoveryCode, setRecoveryCodeUsed,
  openDeleteRecordDialog, showErrorToast, selectVaultRecord, loadPreviousVaultPage,
  loadNextVaultPage, releaseActiveReveal, renderDemoVault, preserveProductFocus,
  requestRecordEditor,
}) => {
  function appendFullNameAction(container, record) {
    if (!record.longFields?.includes('PLATFORM')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-sm';
    button.dataset.pdmM4VaultAction = 'true';
    const location = container.classList.contains('split-name') ? 'split' : container.tagName === 'H2' ? 'detail' : 'list';
    setRecordActionFocusIdentity(button, record.recordId, `${location}-full-name`);
    setRuntimeText(button, '', '查看完整', 'View full name');
    button.addEventListener('click', (event) => {
      record = currentRecordForAction(record);
      event.preventDefault();
      event.stopPropagation();
      if (runtime.state !== 'UNLOCKED' || activeEditModal()) return;
      openModal('<div class="modal-header"><div class="modal-title"></div></div>' +
        '<div class="modal-body"><textarea class="modal-field-input" id="full-record-name" readonly></textarea></div>' +
        '<div class="modal-footer"><button type="button" class="btn btn-primary" data-pdm-onclick="closeModal()"></button></div>');
      runtime.recordTextModal = {recordId: record.recordId, revision: record.revision};
      setRuntimeText(byId('active-modal').querySelector('.modal-title'), '', '完整名称', 'Full name');
      setRuntimeText(byId('active-modal').querySelector('.btn-primary'), '', '关闭', 'Close');
      readRecordField(record, 'PLATFORM', byId('full-record-name'), 'name');
      refreshControls();
    });
    container.append(button);
  }

  function appendEmptyState(
    container,
    text,
    iconName = 'search',
    i18nKey = '',
    fixedZh = '',
    fixedEn = '',
    className = 'empty-state',
  ) {
    const empty = document.createElement('div');
    empty.className = className;
    const icon = document.createElement('div');
    icon.className = 'icon';
    appendStaticIcon(icon, iconName, 40);
    const label = document.createElement('div');
    if (i18nKey) label.dataset.i18n = i18nKey;
    if (fixedZh || fixedEn) {
      label.dataset.pdmFixedZh = fixedZh;
      label.dataset.pdmFixedEn = fixedEn;
    }
    label.textContent = text;
    empty.append(icon, label);
    container.replaceChildren(empty);
  }

  function appendFavorite(container, favorite, size = 16, record = null) {
    const star = document.createElement(record ? 'button' : 'span');
    star.className = `fav-star${favorite ? ' active' : ''}`;
    if (record) {
      const label = t('vault.filter.favorite');
      star.type = 'button';
      star.title = label;
      star.setAttribute('aria-label', label);
      star.setAttribute('aria-pressed', favorite ? 'true' : 'false');
      star.dataset.pdmM4VaultAction = 'true';
      const location = container.classList.contains('item-summary') ? 'list' :
        container.classList.contains('detail-header') ? 'split-detail' : 'split-list';
      setRecordActionFocusIdentity(star, record.recordId, `${location}-favorite`);
      star.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        requestRecordFavorite(currentRecordForAction(record), !favorite);
      });
    } else {
      star.setAttribute('aria-hidden', 'true');
    }
    appendStaticIcon(star, 'star', size);
    container.append(star);
  }

  function appendPlatformIdentity(
    container,
    platform,
    account,
    duplicateGroup,
    similarGroup,
    record = null,
  ) {
    const icon = document.createElement('div');
    icon.className = `platform-icon ${platformColorClass(platform)}`;
    icon.textContent = platform.trim().slice(0, 1).toUpperCase() || '?';
    const text = document.createElement('div');
    text.className = 'pdm-inline-22a08c80a9';
    const name = document.createElement('div');
    name.className = 'platform-name';
    const nameText = document.createElement('span');
    nameText.className = 'platform-name-text';
    nameText.textContent = platform;
    name.append(nameText);
    if (record) appendFullNameAction(name, record);
    if (duplicateGroup > 0) {
      const duplicate = document.createElement('span');
      duplicate.className = 'dup-tag';
      duplicate.dataset.pdmDuplicateGroup = String(duplicateGroup);
      duplicate.textContent = `${t('vault.dup.tag')}${duplicateGroup}`;
      name.append(duplicate);
    }
    if (similarGroup > 0) {
      const similar = document.createElement('span');
      similar.className = 'similar-tag';
      similar.dataset.pdmSimilarGroup = String(similarGroup);
      similar.textContent = `${t('vault.similar.tag')}${similarGroup}`;
      name.append(similar);
    }
    const accountText = document.createElement('div');
    accountText.className = 'platform-account';
    accountText.dataset.pdmSensitive = 'true';
    accountText.textContent = account;
    text.append(name, accountText);
    container.append(icon, text);
  }

  function appendStrengthMeta(container, summary) {
    const dot = document.createElement('span');
    const strength = summary.strength.toLowerCase();
    dot.className = `strength-dot strength-${strength}`;
    dot.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = `item-strength-label ${strength}`;
    label.dataset.i18n = `common.strength.${strength}`;
    label.textContent = t(`common.strength.${strength}`);
    container.append(dot, label);
    renderStrengthRetry(container, summary);
  }

  function renderStrengthRetry(container, record) {
    let button = container.querySelector?.('[data-pdm-strength-retry]');
    if (record.strength !== 'FAILED') {
      if (button) button.remove();
      return;
    }
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'item-strength-label strength-retry';
      button.dataset.pdmStrengthRetry = 'true';
      setRecordActionFocusIdentity(button, record.recordId, 'retry-strength');
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        requestStrengthRetry(button.pdmStrengthRecord);
      });
      container.append(button);
    }
    button.pdmStrengthRecord = record;
    button.textContent = fixedText('重试', 'Retry');
    button.setAttribute('aria-label', fixedText('重试检测：', 'Retry strength check: ') + record.platform);
    button.disabled = runtime.pendingStrengthRetries.has(record.recordId);
  }

  function setRecordActionFocusIdentity(
    element,
    recordId,
    action,
  ) {
    if (
      !(element instanceof HTMLElement) ||
      !Number.isSafeInteger(recordId) ||
      recordId < 1 ||
      typeof action !== 'string' ||
      !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(action)
    ) {
      return;
    }
    element.dataset.pdmNativeFocusKey = (
      `vault-action:${recordId}:${action}`
    );
    element.dataset.pdmRecordId = String(recordId);
    element.dataset.pdmFocusAction = action;
  }

  function createRecordActionButton(
    iconName,
    title,
    activate,
    titleKey = '',
    focusKey = '',
  ) {
    const button = document.createElement('button');
    button.className = 'btn-icon';
    button.type = 'button';
    button.title = title;
    button.setAttribute('aria-label', title);
    if (titleKey) button.dataset.i18nTitle = titleKey;
    button.dataset.pdmM4VaultAction = 'true';
    const focusMatch = /^vault-action:(\d+):([A-Za-z0-9_-]+)$/.exec(
      focusKey,
    );
    if (focusMatch) {
      setRecordActionFocusIdentity(
        button,
        Number.parseInt(focusMatch[1], 10),
        focusMatch[2],
      );
    }
    appendStaticIcon(button, iconName, 15);
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      activate(button);
    });
    return button;
  }

  function appendDetailRow(
    container,
    labelText,
    valueText,
    valueClass = '',
    sensitive = false,
    labelKey = '',
  ) {
    const row = document.createElement('div');
    row.className = 'detail-row';
    const label = document.createElement('div');
    label.className = 'detail-label';
    if (labelKey) label.dataset.i18n = labelKey;
    label.textContent = labelText;
    const value = document.createElement('div');
    value.className = `detail-value${valueClass ? ` ${valueClass}` : ''}`;
    const text = document.createElement('span');
    text.className = 'text';
    if (valueClass === 'account' || valueClass === 'password') {
      text.tabIndex = 0;
      text.setAttribute('role', 'group');
      text.setAttribute('aria-label', labelText);
    }
    if (sensitive) text.dataset.pdmSensitive = 'true';
    text.textContent = valueText;
    value.append(text);
    row.append(label, value);
    container.append(row);
    return value;
  }

  function updateDetailSubtitle(subtitle, strength) {
    if (!subtitle) return;
    subtitle.dataset.strength = strength;
    subtitle.textContent = `${t('vault.detail.updated')} ${subtitle.dataset.updatedDate || ''} · `
      + `${t('vault.strength.label')}: ${t(`common.strength.${String(strength || '').toLowerCase()}`)}`;
  }

  function appendRecordDetails(
    container,
    details,
    includeHeader = false,
  ) {
    const identity = currentRecordDetailIdentity(details, includeHeader);
    if (identity && container.pdmDetailIdentity === identity) {
      container.pdmSetDetailRecord?.(details);
      const subtitle = container.querySelector('[data-pdm-detail-subtitle="true"]');
      if (subtitle && (subtitle.dataset.strength !== details.strength ||
          subtitle.dataset.updatedDate !== details.updatedDate)) {
        subtitle.dataset.updatedDate = details.updatedDate;
        updateDetailSubtitle(subtitle, details.strength);
      }
      const updated = container.querySelector('[data-pdm-updated-date]');
      if (updated && updated.dataset.pdmUpdatedDate !== details.updatedDate) {
        updated.dataset.pdmUpdatedDate = details.updatedDate;
        updated.textContent = `${t('vault.detail.updated')} ${details.updatedDate}`;
      }
      renderStrengthRetry(container.querySelector('.detail-header') || container, details);
      return;
    }
    if (!includeHeader) {
      container.dataset.pdmDetailReady = 'false';
      container.hidden = true;
    }
    cancelFieldReads('detail');
    stopRecordTotp();
    clearRecoveryActions('navigation');
    const afterAttach = [];
    let activateTotp = null;
    const focusLocation = includeHeader ? 'split-detail' : 'list-detail';
    const inner = includeHeader
      ? document.createDocumentFragment()
      : document.createElement('div');
    if (!includeHeader) inner.className = 'detail-inner';
    let detailBody = inner;
    if (includeHeader) {
      const header = document.createElement('div');
      header.className = 'detail-header';
      const icon = document.createElement('div');
      icon.className = (
        `platform-icon pdm-platform-icon-large ${
          platformColorClass(details.platform)
        }`
      );
      icon.textContent = (
        details.platform.trim().slice(0, 1).toUpperCase() || '?'
      );
      const heading = document.createElement('div');
      heading.className = 'pdm-inline-83725d2c6e';
      const title = document.createElement('h2');
      const titleText = document.createElement('span');
      titleText.className = 'platform-name-text';
      titleText.textContent = details.platform;
      title.append(titleText);
      appendFullNameAction(title, details);
      const subtitle = document.createElement('div');
      subtitle.className = 'sub';
      subtitle.dataset.pdmDetailSubtitle = 'true';
      subtitle.dataset.updatedDate = details.updatedDate;
      updateDetailSubtitle(subtitle, details.strength);
      heading.append(title, subtitle);
      renderStrengthRetry(heading, details);
      header.append(icon, heading);
      appendFavorite(header, details.favorite, 16, details);
      inner.append(header);
      detailBody = document.createElement('div');
      detailBody.className = 'pdm-inline-022625b12b';
      inner.append(detailBody);
    }
    const accountValue = appendDetailRow(
      detailBody,
      t('vault.detail.account'),
      details.account,
      'account',
      true,
      'vault.detail.account',
    );
    setRecordActionFocusIdentity(accountValue.querySelector('.text'), details.recordId, `${focusLocation}-account-text`);
    const accountActions = document.createElement('div');
    accountActions.className = 'actions';
    accountActions.append(
      createRecordActionButton(
        'user',
        t('vault.copy.account'),
        () => copyRecordField(details, 'ACCOUNT'),
        'vault.copy.account',
        `vault-action:${details.recordId}:${focusLocation}-copy-account`,
      ),
    );
    accountValue.append(accountActions);
    if (details.longFields.includes('ACCOUNT')) {
      afterAttach.push(attachLongFieldRead(accountValue, details, 'ACCOUNT'));
    }
    const passwordValue = appendDetailRow(
      detailBody,
      t('vault.detail.password'),
      details.hasPassword ? '••••••••••••' : '',
      'password',
      false,
      'vault.detail.password',
    );
    const passwordText = passwordValue.querySelector('.text');
    setRecordActionFocusIdentity(passwordText, details.recordId, `${focusLocation}-password-text`);
    const passwordActions = document.createElement('div');
    passwordActions.className = 'actions';
    const revealButton = createRecordActionButton(
      'eye',
      t('common.password.show'),
      (button) => toggleRecordReveal(
        details,
        passwordText,
        button,
        includeHeader ? 'SPLIT' : 'LIST',
      ),
      'common.password.show',
      `vault-action:${details.recordId}:${focusLocation}-reveal-password`,
    );
    syncRecordRevealAccessibility(revealButton, false);
    passwordActions.append(
      revealButton,
      createRecordActionButton(
        'dice',
        t('vault.regenerate'),
        () => requestRecordEditor(details, 'initial', true),
        'vault.regenerate',
        `vault-action:${details.recordId}:${focusLocation}-regenerate-password`,
      ),
      createRecordActionButton(
        'key',
        t('vault.copy.password'),
        () => copyRecordField(details, 'PASSWORD'),
        'vault.copy.password',
        `vault-action:${details.recordId}:${focusLocation}-copy-password`,
      ),
    );
    passwordValue.append(passwordActions);
    const notesValue = appendDetailRow(
      detailBody,
      t('vault.detail.notes'),
      details.notes,
      'notes',
      true,
      'vault.detail.notes',
    );
    if (details.longFields.includes('NOTES')) {
      afterAttach.push(attachLongFieldRead(notesValue, details, 'NOTES'));
    }
    if (details.hasTotp) {
      const value = appendDetailRow(detailBody, t('vault.detail.totp'), '', 'totp', true, 'vault.detail.totp');
      const actions = document.createElement('div');
      actions.className = 'actions';
      const ring = document.createElement('div');
      ring.className = 'totp-ring';
      ring.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">' +
        '<circle class="bg" cx="12" cy="12" r="10"/>' +
        '<circle class="fg" cx="12" cy="12" r="10" stroke-dasharray="62.83" stroke-dashoffset="0"/></svg>';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn btn-sm';
      retry.dataset.pdmM4VaultAction = 'true';
      retry.hidden = true;
      setRuntimeText(retry, '', '重试', 'Retry');
      retry.addEventListener('click', () => requestRecordTotp(runtime.totpDisplay));
      const copy = createRecordActionButton('key', t('vault.copy.totp'),
        () => copyRecordTotp(details), 'vault.copy.totp',
        `vault-action:${details.recordId}:${focusLocation}-copy-totp`);
      actions.append(ring, retry, copy);
      value.append(actions);
      activateTotp = () => startRecordTotp(details, value.querySelector('.text'), ring, retry);
    }
    if (details.recoveryUsed.length) {
      const value = appendDetailRow(
        detailBody,
        fixedText(`恢复码（${details.recoveryUsed.length}）`, `Recovery codes (${details.recoveryUsed.length})`),
        '', 'recovery', false,
      );
      const list = document.createElement('div');
      list.className = 'recovery-code-list';
      details.recoveryUsed.forEach((used, index) => {
        const item = document.createElement('div');
        item.className = 'recovery-code-item';
        const text = document.createElement('span');
        text.className = 'recovery-code-text';
        text.textContent = '••••••••';
        text.setAttribute('aria-label', fixedText(`第 ${index + 1} 条恢复码，已遮掩`, `Recovery code ${index + 1}, hidden`));
        const status = document.createElement('span');
        status.className = 'recovery-code-status';
        status.textContent = used ? fixedText('已标记已用', 'Marked used') : fixedText('未标记已用', 'Not marked used');
        const actions = document.createElement('div');
        actions.className = 'actions';
        const reveal = createRecordActionButton('eye', fixedText('查看恢复码', 'Show recovery code'),
          (button) => toggleRecoveryReveal(details, index, text, button), '',
          `vault-action:${details.recordId}:${focusLocation}-recovery-${index}-reveal`);
        reveal.setAttribute('aria-pressed', 'false');
        const copy = createRecordActionButton('key', fixedText('复制恢复码', 'Copy recovery code'),
          () => copyRecoveryCode(details, index), '',
          `vault-action:${details.recordId}:${focusLocation}-recovery-${index}-copy`);
        const mark = createRecordActionButton(used ? 'repeat' : 'check',
          used ? fixedText('撤销已用标记', 'Undo used mark') : fixedText('标记已用', 'Mark used'),
          (button) => setRecoveryCodeUsed(details, index, !details.recoveryUsed[index], button), '',
          `vault-action:${details.recordId}:${focusLocation}-recovery-${index}-mark`);
        actions.append(reveal, copy, mark);
        item.append(text, status, actions);
        list.append(item);
      });
      value.replaceChildren(list);
    }
    const footer = document.createElement('div');
    footer.className = 'detail-footer';
    const updated = document.createElement('span');
    updated.className = 'detail-time';
    updated.dataset.pdmUpdatedDate = details.updatedDate;
    updated.textContent = (
      `${t('vault.detail.updated')} ${details.updatedDate}`
    );
    const buttons = document.createElement('div');
    buttons.className = includeHeader
      ? 'detail-buttons pdm-inline-92f0e40814'
      : 'detail-buttons';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'btn btn-sm';
    edit.dataset.pdmM4VaultAction = 'true';
    setRecordActionFocusIdentity(
      edit,
      details.recordId,
      `${focusLocation}-edit`,
    );
    edit.innerHTML = `${svgIcon('pencil', 16)} <span data-i18n="vault.button.edit">${t('vault.button.edit')}</span>`;
    edit.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      requestRecordEditor(details, 'initial', false);
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn btn-danger btn-sm';
    remove.dataset.pdmM4VaultAction = 'true';
    setRecordActionFocusIdentity(
      remove,
      details.recordId,
      `${focusLocation}-delete`,
    );
    remove.innerHTML = `${svgIcon('trash', 16)} <span data-i18n="vault.button.delete">${t('vault.button.delete')}</span>`;
    remove.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      openDeleteRecordDialog(details);
    });
    buttons.append(edit, remove);
    if (includeHeader) {
      detailBody.append(buttons);
    } else {
      footer.append(updated, buttons);
      detailBody.append(footer);
    }
    container.replaceChildren(inner);
    container.pdmDetailIdentity = identity;
    container.pdmSetDetailRecord = (next) => { details = next; };
    window.queueMicrotask(() => {
      if (container.isConnected && container.pdmDetailIdentity === identity) {
        if (includeHeader) {
          for (const action of afterAttach) action();
          activateTotp?.();
          return;
        }
        if (container.firstChild !== inner) return;
        // 列表隐藏准备正文；用本次正文节点身份拒绝收起/重开后的旧回调。
        const preparations = afterAttach.map((action) => Promise.resolve().then(action));
        Promise.allSettled(preparations).then((results) => {
          if (!container.isConnected || container.firstChild !== inner || container.pdmDetailIdentity !== identity ||
              currentRecordDetailIdentity(runtime.selectedDetails) !== identity) return;
          if (results.some((result) => result.status === 'rejected')) showErrorToast('INTERNAL_FAILURE');
          container.dataset.pdmDetailReady = 'true';
          updateListItemDisclosure(container.parentElement, details.recordId);
          activateTotp?.();
          window.pdmFocusVisibility?.refresh();
        });
      }
    });
  }

  function attachLongFieldRead(value, record, field) {
    value.classList.add('pdm-complete-field');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-sm';
    button.dataset.pdmM4VaultAction = 'true';
    setRuntimeText(button, '', '读取完整内容', 'Load full content');
    const activate = async () => {
      if (button.getAttribute('aria-busy') === 'true') return;
      button.setAttribute('aria-busy', 'true');
      const success = await readRecordField(record, field, value.querySelector('.text'), 'detail');
      button.removeAttribute('aria-busy');
      if (!button.isConnected) return;
      if (success) button.hidden = true;
      else setRuntimeText(button, '', '重试读取', 'Retry loading');
    };
    button.pdmActivateLongFieldRead = activate;
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      activate();
    });
    value.append(button);
    return activate;
  }

  function appendListItem(container, summary, retainedDetail = null) {
    const item = document.createElement('div');
    item.className = 'list-item';
    item.dataset.id = String(summary.recordId);
    const row = document.createElement('div');
    row.className = 'item-summary';
    row.dataset.pdmNativeFocusKey = `vault-list:${summary.recordId}`;
    row.dataset.pdmM4VaultAction = 'true';
    row.setAttribute('role', 'button');
    row.tabIndex = 0;
    appendFavorite(row, summary.favorite, 16, summary);
    const identity = document.createElement('div');
    identity.className = 'item-platform';
    appendPlatformIdentity(
      identity,
      summary.platform,
      summary.accountDisplay,
      summary.duplicateGroup,
      summary.similarGroup,
      summary,
    );
    row.append(identity);
    const meta = document.createElement('div');
    meta.className = 'item-meta';
    appendStrengthMeta(meta, summary);
    const quickActions = document.createElement('div');
    quickActions.className = 'quick-actions';
    quickActions.append(
      createRecordActionButton(
        'user',
        t('vault.copy.account'),
        () => copyRecordField(summary, 'ACCOUNT'),
        'vault.copy.account',
        `vault-action:${summary.recordId}:summary-copy-account`,
      ),
      createRecordActionButton(
        'key',
        t('vault.copy.password'),
        () => copyRecordField(summary, 'PASSWORD'),
        'vault.copy.password',
        `vault-action:${summary.recordId}:summary-copy-password`,
      ),
    );
    meta.append(quickActions);
    const reading = document.createElement('span');
    reading.className = 'pdm-detail-status';
    reading.hidden = true;
    reading.setAttribute('role', 'status');
    setRuntimeText(reading, '', '读取中…', 'Loading…');
    meta.append(reading);
    const chevron = document.createElement('span');
    chevron.className = 'chevron';
    chevron.textContent = '▼';
    meta.append(chevron);
    row.append(meta);
    const activate = () => selectVaultRecord(summary, false);
    let namePointerGesture = false;
    row.addEventListener('pointerdown', (event) => {
      namePointerGesture = Boolean(
        event.target?.closest?.('.platform-name-text'),
      );
    }, true);
    row.addEventListener('pointerup', () => {
      window.setTimeout(() => {
        namePointerGesture = false;
      }, 0);
    }, true);
    row.addEventListener('pointercancel', () => {
      namePointerGesture = false;
    }, true);
    row.addEventListener('click', (event) => {
      if (
        namePointerGesture ||
        event.target?.closest?.('.platform-name-text')
      ) {
        return;
      }
      activate();
    });
    row.addEventListener('keydown', (event) => {
      if (event.target !== row && event.target?.closest?.('button,input,textarea')) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      activate();
    });
    item.append(row);
    const detail = (state.expandedId === summary.recordId && retainedDetail) || document.createElement('div');
    detail.className = 'item-detail';
    detail.id = `vault-detail-${summary.recordId}`;
    row.setAttribute('aria-controls', detail.id);
    renderListItemDetail(detail, summary);
    item.append(detail);
    container.append(item);
    updateListItemDisclosure(item, summary.recordId);
  }

  function updateListItemDisclosure(item, recordId) {
    if (!item) return;
    const requested = state.expandedId === recordId;
    const pendingTarget = runtime.queuedDetailsTarget || runtime.pendingDetailsTarget;
    const detail = item.querySelector(':scope > .item-detail');
    const expanded = requested && detail?.dataset.pdmDetailReady === 'true';
    const pending = Boolean(
      pendingTarget &&
      pendingTarget.splitMode === false &&
      pendingTarget.recordId === recordId,
    );
    if (detail) detail.hidden = !expanded;
    item.classList.toggle('expanded', expanded);
    item.classList.toggle('pdm-detail-pending', pending);
    const row = item.querySelector(':scope > .item-summary');
    row.setAttribute('aria-expanded', String(expanded));
    row.setAttribute('aria-busy', String(pending));
    row.querySelector('.pdm-detail-status').hidden = !pending;
  }

  function renderListItemDetail(detail, summary) {
    if (state.expandedId === summary.recordId) {
      if (
        runtime.selectedDetails &&
        runtime.selectedDetails.recordId === summary.recordId
      ) {
        appendRecordDetails(detail, runtime.selectedDetails);
      } else {
        detail.replaceChildren();
        detail.pdmDetailIdentity = '';
        delete detail.pdmSetDetailRecord;
        delete detail.dataset.pdmDetailReady;
      }
    } else {
      detail.replaceChildren();
      detail.pdmDetailIdentity = '';
      delete detail.pdmSetDetailRecord;
      delete detail.dataset.pdmDetailReady;
    }
  }

  function appendPager(container) {
    if (
      !runtime.vaultCursorHistory.length &&
      !runtime.vaultNextCursor
    ) {
      return;
    }
    const pager = document.createElement('div');
    pager.className = 'detail-footer';
    const label = document.createElement('span');
    label.className = 'detail-time';
    label.dataset.pdmPagerTotal = String(runtime.vaultTotal);
    label.textContent = fixedText(
      `共 ${runtime.vaultTotal} 条`,
      `${runtime.vaultTotal} records`,
    );
    const actions = document.createElement('div');
    actions.className = 'detail-buttons';
    const previous = document.createElement('button');
    previous.className = 'btn btn-sm';
    previous.type = 'button';
    previous.dataset.pdmPagerDirection = 'previous';
    previous.dataset.pdmNativeFocusKey = 'vault-page:previous';
    previous.textContent = fixedText('上一页', 'Previous');
    previous.disabled = runtime.vaultCursorHistory.length === 0;
    if (!previous.disabled) {
      previous.dataset.pdmM4VaultAction = 'true';
    }
    previous.addEventListener('click', loadPreviousVaultPage);
    const next = document.createElement('button');
    next.className = 'btn btn-sm';
    next.type = 'button';
    next.dataset.pdmPagerDirection = 'next';
    next.dataset.pdmNativeFocusKey = 'vault-page:next';
    next.textContent = fixedText('下一页', 'Next');
    next.disabled = !runtime.vaultNextCursor;
    if (!next.disabled) {
      next.dataset.pdmM4VaultAction = 'true';
    }
    next.addEventListener('click', loadNextVaultPage);
    actions.append(previous, next);
    pager.append(label, actions);
    container.append(pager);
  }

  function ensureSplitContainers() {
    const split = byId('view-split');
    if (!split) return null;
    let list = byId('split-list');
    let detail = byId('split-detail');
    if (!list || !detail) {
      split.replaceChildren();
      list = document.createElement('div');
      list.className = 'split-list';
      list.id = 'split-list';
      detail = document.createElement('div');
      detail.className = 'split-detail';
      detail.id = 'split-detail';
      split.append(list, detail);
    }
    return {split, list, detail};
  }

  function renderM4ListView() {
    const list = byId('view-list');
    const splitParts = ensureSplitContainers();
    if (!list || !splitParts) return;
    if (runtime.vaultView !== 'LIST') {
      list.style.display = 'none';
      return;
    }
    list.style.display = 'flex';
    splitParts.split.style.setProperty('display', 'none', 'important');
    const rowsIdentity = currentVaultRowsIdentity();
    const previousRows = Array.from(list.querySelectorAll(':scope > .list-item'));
    const reuseRows = runtime.vaultItems.length > 0 && list.pdmRowsIdentity === rowsIdentity &&
      previousRows.length === runtime.vaultItems.length;
    const previousDetail = list.querySelector('.list-item.expanded > .item-detail');
    const identity = currentRecordDetailIdentity(runtime.selectedDetails);
    const retainedDetail = identity && previousDetail?.pdmDetailIdentity === identity ? previousDetail : null;
    if (!reuseRows) {
      delete list.pdmRowsIdentity;
      list.replaceChildren();
    }
    if (runtime.pendingList && runtime.vaultItems.length === 0) {
      appendEmptyState(
        list,
        fixedText('正在读取密码库…', 'Loading vault…'),
        'database',
        '',
        '正在读取密码库…',
        'Loading vault…',
      );
      return;
    }
    if (runtime.vaultItems.length === 0) {
      appendEmptyState(list, t('vault.empty'), 'search', 'vault.empty');
      return;
    }
    for (const [index, summary] of runtime.vaultItems.entries()) {
      if (reuseRows) {
        const item = previousRows[index];
        const expanded = state.expandedId === summary.recordId;
        const pendingTarget = runtime.queuedDetailsTarget || runtime.pendingDetailsTarget;
        const pending = Boolean(
          pendingTarget && !pendingTarget.splitMode && pendingTarget.recordId === summary.recordId,
        );
        if (!expanded && !pending && !item.classList.contains('expanded') &&
            !item.classList.contains('pdm-detail-pending')) continue;
        renderListItemDetail(item.querySelector('.item-detail'), summary);
        updateListItemDisclosure(item, summary.recordId);
      } else {
        appendListItem(list, summary, retainedDetail);
      }
    }
    if (!reuseRows) appendPager(list);
    list.pdmRowsIdentity = rowsIdentity;
  }

  function currentVaultRowsIdentity() {
    // 与详情复用一样按不可变 ID/版本匹配；只保留非正文元数据，不缓存账号或名称。
    return JSON.stringify([
      runtime.pageEpoch, runtime.sessionEpoch, state.lang, runtime.vaultTotal,
      runtime.vaultNextCursor, runtime.vaultCursorHistory.length,
      runtime.vaultItems.map((item) => [item.recordId, item.revision, item.favorite,
        item.strength, item.duplicateGroup, item.similarGroup, item.hasTotp, item.longFields]),
    ]);
  }

  function renderM4SplitView() {
    const listView = byId('view-list');
    const splitParts = ensureSplitContainers();
    if (!listView || !splitParts) return;
    if (runtime.vaultView !== 'SPLIT') {
      splitParts.split.style.setProperty('display', 'none', 'important');
      return;
    }
    listView.style.display = 'none';
    splitParts.split.style.setProperty('display', 'grid', 'important');
    const {list, detail} = splitParts;
    const pendingTarget = runtime.queuedDetailsTarget || runtime.pendingDetailsTarget;
    const rowsIdentity = currentVaultRowsIdentity();
    const previousRows = Array.from(list.querySelectorAll(':scope > .split-item'));
    const reuseRows = runtime.vaultItems.length > 0 && list.pdmRowsIdentity === rowsIdentity &&
      previousRows.length === runtime.vaultItems.length;
    if (!reuseRows) {
      delete list.pdmRowsIdentity;
      list.replaceChildren();
    }
    const identity = currentRecordDetailIdentity(runtime.selectedDetails, true);
    if (!identity || detail.pdmDetailIdentity !== identity) {
      detail.replaceChildren();
      detail.pdmDetailIdentity = '';
      delete detail.pdmSetDetailRecord;
    }
    if (runtime.pendingList && runtime.vaultItems.length === 0) {
      appendEmptyState(
        list,
        fixedText('正在读取密码库…', 'Loading vault…'),
        'database',
        '',
        '正在读取密码库…',
        'Loading vault…',
      );
      return;
    }
    if (runtime.vaultItems.length === 0) {
      appendEmptyState(list, t('vault.empty'), 'search', 'vault.empty');
      return;
    }
    for (const [index, summary] of runtime.vaultItems.entries()) {
      if (reuseRows) {
        const selected = state.splitSelectedId === summary.recordId;
        previousRows[index].classList.toggle('active', selected);
        previousRows[index].setAttribute('aria-pressed', String(selected));
        previousRows[index].classList.toggle(
          'pdm-detail-pending',
          Boolean(pendingTarget?.splitMode && pendingTarget.recordId === summary.recordId),
        );
        continue;
      }
      const item = document.createElement('div');
      item.className = [
        'split-item',
        state.splitSelectedId === summary.recordId ? 'active' : '',
        pendingTarget?.splitMode && pendingTarget.recordId === summary.recordId
          ? 'pdm-detail-pending'
          : '',
      ].filter(Boolean).join(' ');
      item.dataset.pdmNativeFocusKey = `vault-split:${summary.recordId}`;
      item.dataset.pdmM4VaultAction = 'true';
      item.setAttribute('role', 'button');
      item.setAttribute('aria-pressed', String(state.splitSelectedId === summary.recordId));
      item.tabIndex = 0;
      appendFavorite(item, summary.favorite, 14, summary);
      const icon = document.createElement('div');
      icon.className = (
        `platform-icon ${platformColorClass(summary.platform)}`
      );
      icon.textContent = (
        summary.platform.trim().slice(0, 1).toUpperCase() || '?'
      );
      const name = document.createElement('div');
      name.className = 'split-name';
      const nameText = document.createElement('span');
      nameText.className = 'split-name-text';
      nameText.textContent = summary.platform;
      name.append(nameText);
      appendFullNameAction(name, summary);
      if (summary.duplicateGroup > 0) {
        const duplicate = document.createElement('span');
        duplicate.className = 'dup-tag';
        duplicate.dataset.pdmDuplicateGroup = String(summary.duplicateGroup);
        duplicate.textContent = `${t('vault.dup.tag')}${summary.duplicateGroup}`;
        name.append(duplicate);
      }
      if (summary.similarGroup > 0) {
        const similar = document.createElement('span');
        similar.className = 'similar-tag';
        similar.dataset.pdmSimilarGroup = String(summary.similarGroup);
        similar.textContent = `${t('vault.similar.tag')}${summary.similarGroup}`;
        name.append(similar);
      }
      const dot = document.createElement('span');
      dot.className = (
        `strength-dot strength-${summary.strength.toLowerCase()}`
      );
      item.append(icon, name, dot);
      if (['PENDING', 'CHECKING', 'FAILED'].includes(summary.strength)) {
        dot.setAttribute('aria-label', t('common.strength.' + summary.strength.toLowerCase()));
        dot.title = t('common.strength.' + summary.strength.toLowerCase());
        const status = document.createElement('span');
        status.className = 'split-strength-status';
        status.textContent = dot.title;
        name.append(status);
        renderStrengthRetry(name, summary);
      }
      const activate = () => selectVaultRecord(summary, true);
      let namePointerGesture = false;
      item.addEventListener('pointerdown', (event) => {
        namePointerGesture = Boolean(
          event.target?.closest?.('.split-name-text'),
        );
      }, true);
      item.addEventListener('pointerup', () => {
        window.setTimeout(() => {
          namePointerGesture = false;
        }, 0);
      }, true);
      item.addEventListener('pointercancel', () => {
        namePointerGesture = false;
      }, true);
      item.addEventListener('click', (event) => {
        if (
          namePointerGesture ||
          event.target?.closest?.('.split-name-text')
        ) {
          return;
        }
        activate();
      });
      item.addEventListener('keydown', (event) => {
        if (event.target !== item && event.target?.closest?.('button,input,textarea')) return;
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        activate();
      });
      list.append(item);
    }
    if (!reuseRows) appendPager(list);
    list.pdmRowsIdentity = rowsIdentity;
    if (
      runtime.selectedDetails &&
      runtime.selectedDetails.recordId === state.splitSelectedId
    ) {
      appendRecordDetails(detail, runtime.selectedDetails, true);
    } else if (pendingTarget?.splitMode) {
      appendEmptyState(
        detail,
        fixedText('正在读取记录详情…', 'Loading record details…'),
        'database',
        '',
        '正在读取记录详情…',
        'Loading record details…',
        'split-detail-empty',
      );
    } else {
      appendEmptyState(
        detail,
        t('vault.split.empty'),
        'arrow-left',
        'vault.split.empty',
        '',
        '',
        'split-detail-empty',
      );
    }
  }

  function renderM4VaultBody() {
    if (runtime.activeReveal) {
      releaseActiveReveal('navigation');
    }
    if (runtime.state !== 'UNLOCKED') {
      renderDemoVault();
      return;
    }
    const counts = runtime.vaultCounts;
    const countAll = byId('count-all');
    const countFavorite = byId('count-fav');
    const countWeak = byId('count-weak');
    const countDuplicate = byId('count-dup');
    const countSimilar = byId('count-similar');
    if (countAll) countAll.textContent = String(counts.all);
    if (countFavorite) countFavorite.textContent = String(counts.favorite);
    if (countWeak) countWeak.textContent = String(counts.weak);
    if (countDuplicate) {
      countDuplicate.textContent = String(counts.duplicate);
    }
    if (countSimilar) countSimilar.textContent = String(counts.similar);
    document.querySelectorAll('#filter-chips .chip').forEach((chip) => {
      const active = String(chip.dataset.filter || '').toUpperCase() === runtime.vaultFilter;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('.view-switcher .btn-icon').forEach(
      (button) => {
        const active = String(button.dataset.view || '').toUpperCase() === runtime.vaultView;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
      },
    );
    document.querySelectorAll('#sort-menu .sort-option').forEach(
      (option) => {
        option.classList.toggle(
          'active',
          String(option.dataset.value || '').toUpperCase() === (
            runtime.vaultSort
          ),
        );
      },
    );
    const activeSort = document.querySelector(
      `#sort-menu .sort-option[data-value="${runtime.vaultSort.toLowerCase()}"]`,
    );
    const sortLabel = byId('sort-trigger-label');
    const activeText = activeSort?.querySelector('span');
    if (sortLabel && activeText) {
      sortLabel.textContent = activeText.textContent;
      const key = activeText.getAttribute('data-i18n');
      if (key) sortLabel.setAttribute('data-i18n', key);
    }
    renderM4ListView();
    renderM4SplitView();
    if (state.currentNav === 'vault') syncGlobalSearchStatus(runtime.vaultTotal, runtime.vaultQuery);
  }

  function renderM4Vault(fallbackKeys = null) {
    return preserveProductFocus(
      byId('page-vault'),
      renderM4VaultBody,
      fallbackKeys,
    );
  }

  return {
    updateDetailSubtitle, appendRecordDetails, renderM4Vault,
  };
};
