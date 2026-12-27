'use strict';

// 备份选择和冲突比较界面。只展示当前预览与读取状态。
const createProductBackupView = ({
  byId, runtime, setRuntimeText, fixedText, focusKeyForElement, setEnabled, preserveProductFocus,
  hasExactKeys, listBackupConflicts, changeBackupFilter, clearBackupReads,
  loadBackupComparisonFields,
}) => {
  function activeBackupModal() {
    const overlay = byId('active-modal');
    return overlay?.dataset.pdmM4Backup === 'true' && overlay.querySelector('#ie-preview')
      ? overlay : null;
  }

  function backupState() {
    const backup = runtime.backup;
    return backup && activeBackupModal() ? backup : null;
  }

  function backupText(key, fallback) {
    const value = t(key);
    return value === key ? fallback : value;
  }

  function clearBackupErrorTarget() {
    activeBackupModal()?.querySelectorAll(
      '[data-pdm-backup-error-target="true"]',
    ).forEach((target) => {
      target.removeAttribute('aria-invalid');
      target.removeAttribute('aria-errormessage');
      const describedBy = String(
        target.getAttribute('aria-describedby') || '',
      ).split(/\s+/).filter((id) => id && id !== 'ie-inline-status');
      if (describedBy.length) {
        target.setAttribute('aria-describedby', describedBy.join(' '));
      } else {
        target.removeAttribute('aria-describedby');
      }
      delete target.dataset.pdmBackupErrorTarget;
    });
  }

  function clearBackupStatus(backup) {
    const status = byId('ie-inline-status');
    if (!status || runtime.backup !== backup) return;
    clearBackupErrorTarget();
    status.hidden = !backup.previewTicket;
    status.classList.add('ie-status-empty');
    status.classList.remove('error', 'ie-loading-dots');
    if (status.textContent) setRuntimeText(status);
  }

  function backupBusinessFields(kind) {
    return kind === 'NOTE' ? ['PLATFORM', 'NOTES', 'FAVORITE'] :
      ['PLATFORM', 'ACCOUNT', 'PASSWORD', 'NOTES', 'TOTP', 'RECOVERY_CODES', 'FAVORITE'];
  }

  function backupFieldLabel(field, kind) {
    const labels = {
      PLATFORM: kind === 'NOTE' ? ['标题', 'Title'] : ['名称', 'Name'],
      ACCOUNT: ['账号', 'Account'], PASSWORD: ['密码', 'Password'],
      NOTES: kind === 'NOTE' ? ['正文', 'Content'] : ['备注', 'Notes'],
      TOTP: ['动态口令密钥', 'Authenticator key'], RECOVERY_CODES: ['恢复码', 'Recovery codes'],
      FAVORITE: ['收藏', 'Favorite'], STRENGTH: ['强度', 'Strength'],
      PASSWORD_CHANGED_AT: ['密码修改时间', 'Password changed'], CREATED_AT: ['创建时间', 'Created'],
      UPDATED_AT: ['修改时间', 'Updated'], SORT_ORDER: ['排序值', 'Sort order'],
    };
    return fixedText(...labels[field]);
  }

  function backupPreviewFocusKeys(element = document.activeElement) {
    const key = focusKeyForElement(element);
    if (key?.startsWith('backup-bulk:')) return [key, 'backup-selection:page'];
    if (key === 'backup-selection:clear') return [key, 'backup-selection:page', 'backup-filter:ALL'];
    if (key === 'backup-page:previous') {
      return [key, 'backup-page:next'];
    }
    if (key === 'backup-page:next') {
      return [key, 'backup-page:previous'];
    }
    return key ? [key] : [];
  }

  function updateBackupStepControls(backup) {
    const reviewing = backup.mode === 'import' && (Boolean(backup.previewTicket) || backup.sourceKind === 'TRANSFER');
    activeBackupModal()?.classList.toggle('ie-review-mode', reviewing);
    const preview = byId('ie-preview-btn');
    if (preview) preview.hidden = backup.mode !== 'import' || reviewing;
    const next = backup.mode === 'import' && backup.previewTicket && backup.kind === 'PASSWORD' && backup.preview?.noteCount > 0;
    const execute = byId('ie-execute-btn');
    if (execute) {
      execute.hidden = backup.mode === 'import' && !reviewing;
      updateBackupText(execute, next ? fixedText('下一步：记事', 'Next: notes') :
        t(backup.mode === 'export' ? 'dialog.ie.execute.export' : 'dialog.ie.execute.import'));
      if (reviewing && backup.page) {
        setEnabled(execute, !backup.pending && (next ? backup.page.unresolved : backup.preview.summary.unresolved) === 0);
      } else if (backup.sourceKind === 'TRANSFER') {
        setEnabled(execute, false);
      }
    }
    const back = byId('ie-back-btn');
    if (back) {
      const passwords = backup.kind === 'NOTE' && backup.preview?.passwordCount > 0;
      back.hidden = !reviewing;
      back.dataset.pdmBackupAction = passwords ? 'back-passwords' : 'back-setup';
      updateBackupText(back, passwords ? fixedText('返回密码', 'Back to passwords') : backup.sourceKind === 'TRANSFER' ?
        fixedText('返回设备传输', 'Back to device transfer') : fixedText('返回文件与密码', 'Back to file and password'));
    }
  }

  function switchBackupStep(kind) {
    const backup = backupState();
    if (!backup || backup.pending || !backup.previewTicket || kind === backup.kind || !['PASSWORD','NOTE'].includes(kind)) return;
    clearBackupStatus(backup);
    backup.batchMessage = '';
    listBackupConflicts(backup, '', false, false, {kind, statusFilter: 'ALL', fieldFilter: 'ALL'});
  }

  function backupButton(action, label, key = '') {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'btn btn-sm';
    button.dataset.pdmBackupAction = action;
    if (key) button.dataset.pdmNativeFocusKey = key;
    button.textContent = label;
    return button;
  }

  function backupDecisionLabel(decision) {
    return decision === 'KEEP' ? fixedText('保留两份', 'Keep both') :
      t('dialog.ie.conflict.' + ({OVERWRITE: 'overwrite', SKIP: 'skip', UNDECIDED: 'undecided'}[decision]));
  }

  function backupSelectedMatches(item, backup) {
    if (backup.statusFilter === 'PENDING' && !(item.decisionRequired && item.decision === 'UNDECIDED')) return false;
    if (backup.statusFilter === 'DIFFERENT' && !(item.businessDifferent || (item.targetCount > 1 && !item.targetSelected))) return false;
    if (backup.statusFilter === 'SKIPPED' && item.decision !== 'SKIP') return false;
    return backup.fieldFilter === 'ALL' || item.targetSelected && item.differentFields.includes(backup.fieldFilter);
  }

  function backupSelectionProjection(item) {
    return Object.fromEntries(['status', 'decision', 'decisionRequired', 'businessDifferent', 'differentFields',
      'targetSelected', 'targetProtected', 'targetCount', 'hasCurrentRecovery', 'hasIncomingRecovery'].map(key => [key, item[key]]));
  }

  function updateBackupText(node, text) {
    if (node && node.textContent !== text) node.textContent = text;
  }

  function renderBackupFixedActions(backup) {
    const bulk = byId('ie-bulk-actions');
    if (!bulk || !backup.page) return;
    if (!byId('ie-selected-count')) {
      const toolbar = document.createElement('div'); toolbar.className = 'ie-selection-toolbar';
      const count = document.createElement('strong'); count.id = 'ie-selected-count';
      toolbar.append(count, backupButton('select-page', '', 'backup-selection:page'),
        backupButton('clear-selection', '', 'backup-selection:clear'));
      const confirmation = document.createElement('div'); confirmation.className = 'ie-batch-confirm';
      confirmation.setAttribute('role', 'group');
      const label = document.createElement('div'); label.id = 'ie-selected-scope'; label.className = 'ie-conflict-help';
      const warning = document.createElement('div'); warning.className = 'ie-conflict-help recovery-backup-warning';
      warning.dataset.pdmBackupRecoveryWarning = 'selection';
      const actions = document.createElement('div'); actions.className = 'ie-conflict-actions';
      for (const decision of ['OVERWRITE', 'KEEP', 'SKIP']) {
        const button = backupButton('batch-confirm', '', `backup-bulk:${decision}`);
        button.dataset.pdmBackupDecision = decision; actions.append(button);
      }
      confirmation.append(label, warning, actions);
      bulk.append(toolbar, confirmation);
    }
    const selected = backup.selected[backup.kind];
    updateBackupText(byId('ie-selected-count'), fixedText(`已选 ${selected.size} 项`, `${selected.size} selected`));
    const selectPage = bulk.querySelector('[data-pdm-backup-action="select-page"]');
    updateBackupText(selectPage, fixedText('选中本页', 'Select page'));
    setEnabled(selectPage, !backup.pending && backup.page.items.some(item => item.decisionRequired));
    const clear = bulk.querySelector('[data-pdm-backup-action="clear-selection"]');
    updateBackupText(clear, fixedText('清除选择', 'Clear selection')); setEnabled(clear, !backup.pending && selected.size > 0);
    const confirmation = bulk.querySelector('.ie-batch-confirm');
    confirmation.classList.toggle('ie-batch-empty', selected.size === 0);
    confirmation.setAttribute('aria-hidden', String(selected.size === 0));
    confirmation.setAttribute('aria-label', fixedText('处理所选项目', 'Apply to selected items'));
    const outside = [...selected.values()].filter(item => !backupSelectedMatches(item, backup)).length;
    const scope = byId('ie-selected-scope'); scope.hidden = !outside;
    updateBackupText(scope, outside ? fixedText(`其中 ${outside} 项在当前筛选外。`, `${outside} items outside this filter.`) : '');
    const clearing = [...selected.values()].filter(item => item.hasCurrentRecovery && !item.hasIncomingRecovery).length;
    const warning = bulk.querySelector('[data-pdm-backup-recovery-warning="selection"]');
    warning.hidden = !clearing;
    updateBackupText(warning, clearing ? fixedText(`覆盖将清空 ${clearing} 条记录的整组恢复码；跳过可保留。`,
      `Overwrite removes all recovery codes from ${clearing} records. Skip to keep them.`) : '');
    for (const button of confirmation.querySelectorAll('[data-pdm-backup-decision]')) {
      const decision = button.dataset.pdmBackupDecision;
      button.hidden = decision === 'KEEP' && backup.kind !== 'NOTE';
      setEnabled(button, !backup.pending && selected.size > 0 && (decision !== 'KEEP' || backup.kind === 'NOTE'));
      updateBackupText(button, decision === 'OVERWRITE' ? fixedText('覆盖所选', 'Overwrite selected') :
        decision === 'SKIP' ? fixedText('跳过所选', 'Skip selected') : fixedText('所选保留两份', 'Keep both for selected'));
    }
    const summary = backup.preview.summary;
    updateBackupText(byId('ie-conflict-count'), fixedText(
      `新增 ${summary.imported} · 覆盖 ${summary.overwritten} · 跳过 ${summary.skipped} · 待处理 ${summary.unresolved}`,
      `Add ${summary.imported} · Overwrite ${summary.overwritten} · Skip ${summary.skipped} · Pending ${summary.unresolved}`));
    let final = byId('ie-final-consequence');
    if (!final) {
      final = document.createElement('div'); final.id = 'ie-final-consequence';
      final.className = 'ie-conflict-help recovery-backup-warning'; final.dataset.pdmBackupRecoveryWarning = 'final';
      activeBackupModal().querySelector('.ie-fixed-actions').append(final);
    }
    final.hidden = !summary.recoveryCleared;
    updateBackupText(final, summary.recoveryCleared ? fixedText(
      `本次覆盖将清空 ${summary.recoveryCleared} 条记录的整组恢复码。`,
      `This import will remove all recovery codes from ${summary.recoveryCleared} records.`) : '');
    const pager = byId('ie-pager');
    if (!byId('ie-conflict-prev')) {
      const row = document.createElement('div'); row.className = 'ie-conflict-toolbar';
      const previous = backupButton('previous', '←', 'backup-page:previous'); previous.id = 'ie-conflict-prev';
      const next = backupButton('next', '→', 'backup-page:next'); next.id = 'ie-conflict-next';
      const position = document.createElement('span'); position.className = 'ie-conflict-help'; position.id = 'ie-page-position';
      row.append(previous, position, next); pager.append(row);
    }
    const previous = byId('ie-conflict-prev'); setEnabled(previous, !backup.pending && backup.cursors.length > 0);
    previous.setAttribute('aria-label', fixedText('上一页', 'Previous'));
    const next = byId('ie-conflict-next'); setEnabled(next, !backup.pending && Boolean(backup.page.nextCursor));
    next.setAttribute('aria-label', fixedText('下一页', 'Next'));
    updateBackupText(byId('ie-page-position'), fixedText(`${backup.page.total} 项 · 第 ${backup.cursors.length + 1} 页`,
      `${backup.page.total} items · Page ${backup.cursors.length + 1}`));
  }

  function renderBackupPreviewBody(backup, box) {
    box.dataset.pdmBackupStep = backup.kind;
    updateBackupStepControls(backup);
    if (!backup.previewTicket) {
      const fixed = activeBackupModal()?.querySelector('.ie-fixed-actions');
      for (const id of ['ie-bulk-actions', 'ie-pager']) {
        const node = byId(id); if (node) { node.replaceChildren(); fixed?.append(node); }
      }
      byId('ie-final-consequence')?.remove();
      updateBackupText(byId('ie-conflict-count'), '');
      const empty = document.createElement('span'); empty.className = 'ie-preview-empty';
      empty.textContent = backup.sourceKind === 'TRANSFER' ? fixedText('本次接收的预览已清除。', 'This received preview has been cleared.') :
        t('dialog.ie.preview.empty'); box.replaceChildren(empty); return;
    }
    if (!backup.page) {
      if (byId('ie-conflict-list')) {
        byId('ie-conflict-list').replaceChildren();
        updateBackupText(byId('ie-comparison-detail')?.querySelector('.ie-comparison-heading strong'), '');
      } else {
        const empty = document.createElement('span'); empty.className = 'ie-preview-empty';
        empty.textContent = fixedText('正在读取预览…', 'Loading preview…'); box.replaceChildren(empty);
      }
      return;
    }
    if (!box.querySelector('.ie-comparison-workspace')) {
      const content = document.createDocumentFragment();
      const heading = document.createElement('div'); heading.className = 'ie-review-heading';
      const title = document.createElement('div'); title.id = 'ie-step-title'; title.className = 'ie-preview-summary';
      const total = document.createElement('span'); total.id = 'ie-source-total'; total.className = 'ie-conflict-help';
      heading.append(title, total); content.append(heading);
      if (backup.sourceKind === 'TRANSFER') {
        const sourceLabel = document.createElement('p'); sourceLabel.id = 'ie-source-device'; sourceLabel.className = 'ie-transfer-source'; content.append(sourceLabel);
      }
      const filters = document.createElement('div'); filters.className = 'ie-review-filters';
      for (const filter of ['ALL', 'PENDING', 'DIFFERENT', 'SKIPPED']) {
        const button = backupButton('filter', '', `backup-filter:${filter}`); button.dataset.pdmBackupFilter = filter; filters.append(button);
      }
      const label = document.createElement('label'); label.className = 'ie-field-filter-label';
      const caption = document.createElement('span'); caption.id = 'ie-field-filter-label';
      const fields = document.createElement('select'); fields.className = 'modal-field-input'; fields.id = 'ie-field-filter';
      fields.dataset.pdmNativeFocusKey = 'backup-filter:field';
      fields.addEventListener('change', () => changeBackupFilter(backup.statusFilter, fields.value));
      label.append(caption, fields); filters.append(label); content.append(filters);
      const notice = document.createElement('div'); notice.className = 'ie-uncompared-notice';
      const text = document.createElement('span'); text.id = 'ie-uncompared-count';
      notice.append(text, backupButton('uncompared', '', 'backup-filter:uncompared')); content.append(notice);
      const workspace = document.createElement('div'); workspace.className = 'ie-comparison-workspace';
      const source = document.createElement('div'); source.className = 'ie-source-panel';
      const list = document.createElement('div'); list.id = 'ie-conflict-list';
      source.append(byId('ie-bulk-actions'), list, byId('ie-pager'));
      const detail = document.createElement('div'); detail.id = 'ie-comparison-detail';
      workspace.append(source, detail); content.append(workspace); box.replaceChildren(content);
    }
    updateBackupText(byId('ie-step-title'), backup.kind === 'PASSWORD' ? fixedText('核对密码', 'Review passwords') : fixedText('核对记事', 'Review notes'));
    updateBackupText(byId('ie-source-total'), fixedText(`本次共 ${backup.preview.passwordCount} 条密码、${backup.preview.noteCount} 篇记事`,
      `${backup.preview.passwordCount} passwords and ${backup.preview.noteCount} notes`));
    if (backup.sourceKind === 'TRANSFER') updateBackupText(byId('ie-source-device'),
      fixedText('来源设备：', 'Source device: ') + backup.sourceDisplayName);
    for (const [filter, zh, en] of [['ALL', '全部', 'All'], ['PENDING', '待处理', 'Pending'], ['DIFFERENT', '有差异', 'Different'], ['SKIPPED', '已跳过', 'Skipped']]) {
      const button = box.querySelector(`[data-pdm-backup-filter="${filter}"]`);
      setEnabled(button, !backup.pending);
      updateBackupText(button, fixedText(zh, en)); button.classList.toggle('active', backup.statusFilter === filter);
      button.setAttribute('aria-pressed', String(backup.statusFilter === filter));
    }
    const fields = byId('ie-field-filter');
    if (fields.dataset.pdmBackupKind !== backup.kind) {
      const options = ['ALL', ...backupBusinessFields(backup.kind)].map(field => {
        const option = document.createElement('option'); option.value = field; return option;
      });
      fields.replaceChildren(...options); fields.dataset.pdmBackupKind = backup.kind;
    }
    for (const option of fields.options) updateBackupText(option, option.value === 'ALL' ? fixedText('全部字段', 'All fields') : backupFieldLabel(option.value, backup.kind));
    fields.value = backup.fieldFilter;
    setEnabled(fields, !backup.pending);
    updateBackupText(byId('ie-field-filter-label'), fixedText('差异字段', 'Changed field'));
    const notice = box.querySelector('.ie-uncompared-notice'); notice.classList.toggle('ie-notice-empty', !backup.page.uncomparedCount);
    updateBackupText(byId('ie-uncompared-count'), backup.page.uncomparedCount ? fixedText(
      `${backup.page.uncomparedCount} 项需先选择比较目标。`, `${backup.page.uncomparedCount} items need a comparison target.`) : '');
    const clearField = notice.querySelector('button'); clearField.hidden = !backup.page.uncomparedCount || backup.fieldFilter === 'ALL';
    setEnabled(clearField, !backup.pending);
    updateBackupText(clearField, fixedText('清除字段筛选', 'Clear field filter'));
    const list = byId('ie-conflict-list'); list.setAttribute('aria-label', fixedText('本次来源资料', 'Incoming items'));
    if (!backup.page.items.some(item => item.conflictId === backup.activeConflictId)) backup.activeConflictId = backup.page.items[0]?.conflictId || '';
    const rows = new Map(Array.from(list.children).map(row => [row.dataset.pdmBackupConflictId, row]));
    const wanted = new Set(backup.page.items.map(item => item.conflictId));
    for (const [id, row] of rows) if (!wanted.has(id)) row.remove();
    let next = list.firstElementChild;
    for (const item of backup.page.items) {
      const row = renderBackupConflict(backup, item, rows.get(item.conflictId));
      if (row !== next) list.insertBefore(row, next);
      next = row.nextElementSibling;
    }
    if (!backup.page.items.length && !list.firstElementChild) {
      const empty = document.createElement('div'); empty.className = 'ie-preview-empty';
      empty.textContent = fixedText('当前筛选没有项目', 'No items match this filter'); list.append(empty);
    }
    const detail = byId('ie-comparison-detail');
    const item = backup.page.items.find(entry => entry.conflictId === backup.activeConflictId);
    if (item) renderBackupComparison(backup, item, detail);
    else { clearBackupReads(backup, 'navigation'); detail.replaceChildren(); delete detail.dataset.pdmBackupIdentity; }
    renderBackupFixedActions(backup);
    queueMicrotask(() => { if (backupState() === backup) loadBackupComparisonFields(backup); });
  }

  function renderBackupPreview(backup) {
    const box = byId('ie-preview');
    if (!box || runtime.backup !== backup) return;
    const focused = document.activeElement; const surface = activeBackupModal();
    if (focused instanceof HTMLElement && surface?.contains(focused)) {
      preserveProductFocus(surface, () => renderBackupPreviewBody(backup, box), backupPreviewFocusKeys(focused));
    } else renderBackupPreviewBody(backup, box);
  }

  function renderBackupConflict(backup, item, row = null) {
    if (!row) {
      row = document.createElement('div'); row.className = 'ie-conflict-item';
      row.dataset.pdmBackupConflictId = item.conflictId; row.dataset.pdmBackupKind = item.kind;
      if (item.decisionRequired) {
        const checkbox = backupButton('select-item', '', `backup-selection:${item.conflictId}`);
        checkbox.className = 'ie-item-check'; checkbox.setAttribute('role', 'checkbox'); row.append(checkbox);
      }
      const open = backupButton('inspect-item', '', `backup-item:${item.conflictId}`); open.className = 'ie-item-open';
      const name = document.createElement('span'); name.className = 'ie-conflict-platform';
      const tag = document.createElement('span'); tag.className = 'ie-conflict-tag';
      open.append(name, tag); row.append(open);
    }
    row.classList.toggle('active', backup.activeConflictId === item.conflictId);
    const checkbox = row.querySelector('.ie-item-check');
    if (checkbox) {
      setEnabled(checkbox, !backup.pending);
      const checked = backup.selected[backup.kind].has(item.conflictId);
      checkbox.setAttribute('aria-label', fixedText('选择此项', 'Select item'));
      checkbox.setAttribute('aria-checked', String(checked)); updateBackupText(checkbox, checked ? '✓' : '');
    }
    const open = row.querySelector('.ie-item-open'); open.setAttribute('aria-current', String(backup.activeConflictId === item.conflictId));
    setEnabled(open, !backup.pending);
    updateBackupText(row.querySelector('.ie-conflict-platform'), item.platform);
    const tag = row.querySelector('.ie-conflict-tag');
    const classes = `ie-conflict-tag ${item.status === 'CONFLICT' ? item.decision.toLowerCase() : item.status === 'IDENTICAL' ? 'skip' : ''} ${item.status.toLowerCase()}`;
    if (tag.className !== classes) tag.className = classes;
    updateBackupText(tag, item.status === 'NEW' ? fixedText('将新增', 'New') : item.status === 'IDENTICAL' ?
      fixedText('相同 · 已跳过', 'Identical · skipped') : backupDecisionLabel(item.decision));
    return row;
  }

  function renderBackupComparison(backup, item, detail) {
    const identity = JSON.stringify([backup.previewTicket, item.kind, item.conflictId, item.targetIndex, item.targetSelected, state.lang]);
    if (detail.dataset.pdmBackupIdentity === identity) {
      for (const button of detail.querySelectorAll('[data-pdm-backup-decision]')) {
        const decision = button.dataset.pdmBackupDecision;
        const available = decision === 'OVERWRITE' ? item.targetSelected && !item.targetProtected && item.targetCount > 0 :
          decision === 'PREVIOUS_TARGET' ? item.targetIndex > 0 :
          decision === 'NEXT_TARGET' ? item.targetIndex + 1 < item.targetCount : true;
        setEnabled(button, !backup.pending && available);
        button.setAttribute('aria-pressed', String(decision === item.decision));
      }
      return;
    }
    clearBackupReads(backup, 'navigation');
    const content = document.createDocumentFragment();
    detail.dataset.pdmBackupConflictId = item.conflictId; detail.dataset.pdmBackupKind = item.kind;
    const head = document.createElement('div'); head.className = 'ie-comparison-heading';
    const name = document.createElement('strong'); name.textContent = item.platform; head.append(name);
    const actions = document.createElement('div'); actions.className = 'ie-conflict-actions';
    const targets = document.createElement('div'); targets.className = 'ie-comparison-targets ie-conflict-actions';
    if (item.decisionRequired) {
      if (item.targetCount > 0 && !item.targetSelected) {
        const select = backupButton('decision', fixedText('选择首个目标', 'Select first target'), `backup-conflict:${item.conflictId}:SELECT_TARGET`);
        setEnabled(select, !backup.pending);
        select.dataset.pdmBackupDecision = 'SELECT_TARGET'; targets.append(select);
      }
      if (item.targetCount > 1 && item.targetSelected) {
        for (const [decision, zh, en] of [['PREVIOUS_TARGET', '上个目标', 'Previous target'], ['NEXT_TARGET', '下个目标', 'Next target']]) {
          const button = backupButton('decision', fixedText(zh, en), `backup-conflict:${item.conflictId}:${decision}`);
          button.dataset.pdmBackupDecision = decision;
          setEnabled(button, !backup.pending && (decision === 'PREVIOUS_TARGET' ? item.targetIndex > 0 : item.targetIndex + 1 < item.targetCount));
          targets.append(button);
        }
      }
      for (const decision of (item.kind === 'NOTE' ? ['OVERWRITE', 'KEEP', 'SKIP'] : ['OVERWRITE', 'SKIP'])) {
        const button = backupButton('decision', backupDecisionLabel(decision), `backup-conflict:${item.conflictId}:${decision}`);
        button.dataset.pdmBackupDecision = decision;
        setEnabled(button, !backup.pending && (decision !== 'OVERWRITE' || item.targetSelected && !item.targetProtected && item.targetCount > 0));
        actions.append(button);
      }
    }
    head.append(actions); content.append(head);
    if (targets.childElementCount) content.append(targets);
    if (item.status === 'IDENTICAL' || item.targetProtected) {
      const protectedText = document.createElement('div'); protectedText.className = 'ie-conflict-help';
      protectedText.textContent = item.status === 'IDENTICAL' ? fixedText('业务内容相同，保留当前记录及其时间、排序。', 'Identical content. Keep the existing record, dates and order.') :
        fixedText('此目标用于保留另一条相同资料，不能覆盖。可换目标、保留两份或跳过。', 'This target preserves an identical item and cannot be overwritten. Choose another target, keep both, or skip.');
      content.append(protectedText);
    }
    if (item.hasCurrentRecovery && !item.hasIncomingRecovery && item.decisionRequired) {
      const warning = document.createElement('div'); warning.className = 'ie-conflict-help recovery-backup-warning';
      warning.textContent = fixedText('覆盖会清空当前整组恢复码；跳过可保留。', 'Overwrite removes the existing recovery codes. Skip to keep them.'); content.append(warning);
    }
    const columns = document.createElement('div'); columns.className = 'ie-comparison-columns';
    for (const side of ['current', 'incoming']) {
      const title = document.createElement('div'); title.className = 'ie-conflict-side-title';
      title.textContent = side === 'incoming' && backup.sourceKind === 'TRANSFER' ? fixedText('接收资料', 'Received contents') :
        t(side === 'current' ? 'dialog.ie.conflict.current' : 'dialog.ie.conflict.incoming');
      if (side === 'current' && item.targetSelected && item.targetCount) title.textContent += ` (${item.targetIndex + 1}/${item.targetCount})`;
      columns.append(title);
    }
    content.append(columns);
    const fields = item.kind === 'NOTE' ? ['PLATFORM', 'NOTES', 'FAVORITE', 'CREATED_AT', 'UPDATED_AT', 'SORT_ORDER'] :
      ['PLATFORM', 'ACCOUNT', 'PASSWORD', 'NOTES', 'TOTP', 'RECOVERY_CODES', 'FAVORITE', 'STRENGTH', 'PASSWORD_CHANGED_AT', 'UPDATED_AT'];
    const references = document.createElement('div'); references.className = 'ie-reference-group';
    const referenceTitle = document.createElement('div'); referenceTitle.className = 'ie-reference-title';
    referenceTitle.textContent = fixedText('参考信息', 'Reference information'); references.append(referenceTitle);
    for (const field of fields) {
      const secret = ['PASSWORD', 'TOTP', 'RECOVERY_CODES'].includes(field);
      const row = document.createElement('section'); row.className = 'ie-comparison-field'; row.dataset.pdmBackupField = field;
      row.classList.toggle('different', item.differentFields.includes(field));
      row.classList.toggle('reference', !backupBusinessFields(item.kind).includes(field));
      const label = document.createElement('div'); label.className = 'ie-field-heading';
      const text = document.createElement('span'); text.textContent = backupFieldLabel(field, item.kind);
      if (item.differentFields.includes(field)) text.textContent += fixedText(' · 不同', ' · Different');
      const reveal = backupButton('read-field', '', `backup-field:${item.conflictId}:${field}`);
      setEnabled(reveal, !backup.pending);
      reveal.dataset.pdmBackupField = field; reveal.className = 'ie-secret-toggle';
      reveal.hidden = !secret;
      reveal.innerHTML = secret ? svgIcon('eye', 16) : svgIcon('repeat', 14);
      reveal.setAttribute('aria-label', fixedText('查看两侧', 'Read both sides')); reveal.setAttribute('aria-pressed', 'false');
      label.append(text, reveal); row.append(label);
      const values = document.createElement('div'); values.className = 'ie-conflict-compare';
      for (const side of ['current', 'incoming']) {
        const value = document.createElement('div'); value.className = `ie-conflict-value ${side}`;
        value.dataset.pdmBackupSide = side; value.dataset.pdmBackupSensitive = 'true';
        value.textContent = side === 'current' && !item.targetSelected ?
          fixedText(item.targetCount ? '请选择比较目标' : '无目标记录', item.targetCount ? 'Select a target' : 'No existing record') :
          secret ? fixedText('已隐藏', 'Hidden') : fixedText('正在读取', 'Loading');
        value.classList.toggle('ie-loading-dots', !secret && (side !== 'current' || item.targetSelected));
        if (secret) value.dataset.pdmBackupPlaceholder = value.textContent;
        values.append(value);
      }
      row.append(values);
      const navigation = document.createElement('div'); navigation.className = 'ie-field-navigation';
      const previous = backupButton('field-previous', '←', `backup-field:${field}:previous`);
      const next = backupButton('field-next', '→', `backup-field:${field}:next`);
      previous.setAttribute('aria-label', fixedText('上一片', 'Previous part')); next.setAttribute('aria-label', fixedText('下一片', 'Next part'));
      setEnabled(previous, false); setEnabled(next, false);
      const position = document.createElement('span'); position.className = 'ie-field-position';
      navigation.append(previous, position, next); row.append(navigation);
      if (backupBusinessFields(item.kind).includes(field)) content.append(row); else references.append(row);
    }
    content.append(references);
    detail.replaceChildren(content);
    detail.dataset.pdmBackupIdentity = identity;
  }

  function updateBackupPasswordMatch() {
    const backup = backupState();
    const password = byId('ie-password');
    const confirm = byId('ie-confirm');
    const indicator = byId('ie-match-indicator');
    if (!backup || !(password instanceof HTMLInputElement) || !(confirm instanceof HTMLInputElement) || !indicator) return;
    if (backup.mode !== 'export') return;
    if (!password.value && !confirm.value) {
      indicator.className = 'match-indicator empty'; indicator.textContent = t('dialog.ie.password.indicator.empty');
    } else if (password.value === confirm.value) {
      indicator.className = 'match-indicator match'; indicator.textContent = t('dialog.ie.password.indicator.match');
    } else {
      indicator.className = 'match-indicator mismatch'; indicator.textContent = t('dialog.ie.password.indicator.mismatch');
    }
  }

  function updateBackupExportSelection(backup) {
    if (!backup || runtime.backup !== backup || backup.mode !== 'export') return;
    const custom = backup.scope === 'CUSTOM', summary = byId('ie-custom-selection');
    const counts = window.PdmExportSelection.counts(backup.exportSelection);
    const option = byId('ie-scope')?.querySelector('[value="CUSTOM"]');
    if (option) option.textContent = fixedText('自定义', 'Custom');
    if (byId('ie-select-records')) byId('ie-select-records').textContent = fixedText('选择记录', 'Choose records');
    if (summary) {
      summary.hidden = !custom;
      summary.firstElementChild.textContent = fixedText(`密码 ${counts.passwordCount} · 记事 ${counts.noteCount}`,
        `${counts.passwordCount} passwords · ${counts.noteCount} notes`);
    }
    // 在途禁用由 setBackupBusy 管理，避免打断回车提交后的焦点保持。
    if (!backup.pending) setEnabled(byId('ie-execute-btn'), !custom || counts.passwordCount + counts.noteCount > 0);
  }

  function formatBackupFieldValue(text, read) {
    if (read.field === 'RECOVERY_CODES') {
      const values = JSON.parse(text);
      if (!Array.isArray(values) || values.some(item => !hasExactKeys(item, ['used', 'value']) ||
          typeof item.value !== 'string' || typeof item.used !== 'boolean')) throw new TypeError('invalid recovery comparison');
      return values.map((item, index) => `${read.offset + index + 1}. ${item.value} · ${fixedText(item.used ? '已用' : '未用', item.used ? 'Used' : 'Unused')}`).join('\n');
    }
    if (read.field === 'FAVORITE' && ['true', 'false', '0', '1'].includes(text)) return fixedText(
      ['true', '1'].includes(text) ? '已收藏' : '未收藏', ['true', '1'].includes(text) ? 'Favorite' : 'Not favorite');
    if (read.field === 'STRENGTH' && ['weak', 'fair', 'strong'].includes(text)) return t(`common.strength.${text}`);
    return text;
  }

  return {
    activeBackupModal, backupState, backupText, clearBackupErrorTarget, clearBackupStatus,
    backupBusinessFields, backupPreviewFocusKeys, switchBackupStep, backupSelectionProjection,
    updateBackupText, renderBackupFixedActions, renderBackupPreview, updateBackupPasswordMatch,
    updateBackupExportSelection, formatBackupFieldValue,
  };
};
