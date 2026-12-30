'use strict';

// 受限备份窗口、请求、冲突选择、长字段与提交。
const createProductBackup = ({
  runtime, activeBackupModal, requestId, fixedText, setEnabled, byId, closeDemoModal,
  refreshControls, clearBackupErrorTarget, updateBackupExportSelection, setRuntimeText, errorText,
  renderBackupPreview, backupText, hasExactKeys, isRevision, backupBusinessFields,
  recordFieldCharacterCount, backupState, showErrorToast, openDemoModal, clearBackupStatus,
  updateBackupPasswordMatch, showFixedToast, backupSelectionProjection, updateBackupText,
  preserveProductFocus, renderBackupFixedActions, backupPreviewFocusKeys, formatBackupFieldValue,
  switchBackupStep, resetVaultPagePosition, requestVaultPage, projectProductLanguage,
  projectProductTheme, projectUiFontScale,
}) => {
  function createBackupState(mode) {
    return {
      generation: 1,
      mode,
      sourceKind: 'FILE',
      sourceDisplayName: '',
      scope: 'ALL',
      exportSelection: null,
      picker: null,
      kind: 'PASSWORD',
      destinationTicket: '',
      sourceTicket: '',
      pathLabel: '',
      previewTicket: '',
      previewIdentity: '',
      retryIdentity: '',
      draft: new Map(),
      restoreQueue: [],
      pendingDecision: '',
      pendingConflictId: '',
      statusFilter: 'ALL',
      fieldFilter: 'ALL',
      selected: {PASSWORD: new Map(), NOTE: new Map()},
      activeConflictId: '',
      batch: null,
      batchMessage: '',
      cursor: '',
      cursors: [],
      page: null,
      pending: null,
      reads: new Map(),
      readQueue: [],
      activeRead: null,
    };
  }

  function backupCurrent(backup, generation) {
    return runtime.backup === backup && backup.generation === generation && Boolean(activeBackupModal());
  }

  function clearBackupRead(read, reason, keepOrdinaryValue = false, releaseNative = true) {
    window.clearTimeout(read.timer);
    if (read.request && runtime.bridge && read.page === runtime.pageEpoch) {
      runtime.bridge.cancelRequestV1(requestId(), read.page, read.request, () => {});
    }
    for (const target of read.targets) {
      if (!keepOrdinaryValue) target.textContent = '';
      target.classList.remove('ie-loading-dots');
      target.removeAttribute('data-pdm-sensitive');
      target.removeAttribute('aria-busy');
    }
    read.values = ['', ''];
    if (read.readId && window.pdmSensitiveDom) {
      window.pdmSensitiveDom.clearLease(read.readId, 'lease_released');
    }
    if (releaseNative && read.readId && runtime.bridge && read.page === runtime.pageEpoch && runtime.state === 'UNLOCKED') {
      runtime.bridge.closeBackupPreviewV1(requestId(), read.page, read.session, read.readId, () => {});
    }
    read.readId = '';
    read.deadline = 0;
    read.request = '';
    read.row?.removeAttribute('aria-busy');
    if (keepOrdinaryValue) return;
    if (read.secret) for (const target of read.targets) target.textContent = target.dataset.pdmBackupPlaceholder || '';
    if (read.button?.isConnected) {
      read.button.hidden = !read.secret && reason !== 'field_failure';
      read.button.innerHTML = read.secret ? svgIcon('eye', 16) : svgIcon('repeat', 14);
      read.button.setAttribute('aria-pressed', 'false');
      read.button.setAttribute('aria-label', fixedText('重新查看两侧', 'Read both sides'));
    }
    read.row?.querySelectorAll('[data-pdm-backup-action="field-previous"], [data-pdm-backup-action="field-next"]')
      .forEach(button => setEnabled(button, false));
    const position = read.row?.querySelector('.ie-field-position');
    if (position) position.textContent = reason === 'lease_expired' ? fixedText('已隐藏，点击重新查看', 'Hidden. Read again to continue.') : '';
  }

  function clearBackupReads(backup, reason, keepOrdinaryValues = false, releaseNative = true) {
    backup.readQueue = [];
    backup.activeRead = null;
    for (const [key, read] of backup.reads) {
      const keep = keepOrdinaryValues && !read.secret && read.complete && read.row.isConnected;
      clearBackupRead(read, reason, keep, releaseNative);
      if (!keep) backup.reads.delete(key);
    }
    if (!keepOrdinaryValues) document.querySelectorAll('[data-pdm-backup-sensitive="true"]').forEach((element) => {
      element.textContent = '';
      element.removeAttribute('data-pdm-sensitive');
      element.removeAttribute('data-pdm-backup-sensitive');
    });
  }

  function clearBackupPreviewState(backup, reason, keepDraft = false, releaseNativeReads = true) {
    if (!backup) return;
    backup.picker?.dispose(); backup.picker = null;
    backup.generation += 1;
    clearBackupReads(backup, reason, false, releaseNativeReads);
    backup.previewTicket = '';
    backup.preview = null;
    backup.kind = 'PASSWORD';
    backup.previewIdentity = '';
    backup.cursor = '';
    backup.cursors = [];
    backup.page = null;
    backup.pending = null;
    backup.statusFilter = 'ALL';
    backup.fieldFilter = 'ALL';
    backup.selected.PASSWORD.clear();
    backup.selected.NOTE.clear();
    backup.activeConflictId = '';
    backup.batch = null;
    backup.batchMessage = '';
    if (!keepDraft) {
      backup.draft.clear();
      backup.retryIdentity = '';
    }
  }

  function closeBackupPreview(backup, reason, keepDraft = false) {
    if (!backup) return;
    const previewTicket = backup.previewTicket || backup.sourceTicket || backup.destinationTicket;
    const canCloseParent = Boolean(previewTicket && runtime.bridge && runtime.ready && runtime.state === 'UNLOCKED' &&
      runtime.pageEpoch > 0 && runtime.sessionEpoch > 0);
    // 父预览关闭会原生级联清除读取；重复子释放会挤占父关闭的请求额度。
    clearBackupPreviewState(backup, reason, keepDraft, !canCloseParent);
    if (canCloseParent) {
      runtime.bridge.closeBackupPreviewV1(
        requestId(), runtime.pageEpoch, runtime.sessionEpoch, previewTicket, () => {},
      );
    }
  }

  function scrubBackupInputs() {
    for (const id of ['ie-password', 'ie-confirm']) {
      const input = byId(id);
      if (input instanceof HTMLInputElement) {
        input.value = '';
        input.type = 'password';
      }
    }
  }

  function closeBackupDialog(reason = 'modal_close', force = false) {
    const modal = activeBackupModal();
    const backup = runtime.backup;
    if (!modal || !backup) return false;
    if (backup.pending && !force && !backup.batch) return true;
    if (backup.batch && backup.pending && runtime.bridge) {
      runtime.bridge.cancelRequestV1(requestId(), runtime.pageEpoch, backup.pending.id, () => {});
    }
    closeBackupPreview(backup, reason);
    backup.destinationTicket = '';
    backup.sourceTicket = '';
    backup.exportSelection = null;
    scrubBackupInputs();
    runtime.backup = null;
    closeDemoModal();
    if (window.pdmBackupWindow) runtime.bridge.requestCloseV1();
    refreshControls();
    return true;
  }

  function cancelBackup(target) {
    const pending = runtime.backup?.pending;
    if (pending?.kind !== 'preview') return closeBackupDialog();
    if (pending.cancelling) return;
    // 保留当前窗口和请求，等预览结算再关闭。普通关闭仍由原生窗口提示稍候。
    pending.cancelling = true;
    setEnabled(target, false, true);
    updateBackupProgress(runtime.backup, true, fixedText('正在取消预览…', 'Cancelling preview…'));
    runtime.bridge.cancelRequestV1(requestId(), pending.page, pending.id, () => {});
  }

  function setBackupBusy(backup, busy, message = '') {
    const modal = activeBackupModal();
    if (!modal || runtime.backup !== backup) return;
    modal.dataset.pdmBackupPending = String(busy);
    if (busy) clearBackupErrorTarget();
    modal.querySelectorAll('input,select,button').forEach((control) => {
      if (busy && (backup.batch || backup.pending?.kind === 'preview') && control.dataset.pdmBackupAction === 'cancel') {
        setEnabled(control, true);
        control.setAttribute('aria-busy', 'false');
        return;
      }
      if (busy) control.dataset.pdmBackupWasDisabled = String(control.disabled);
      setEnabled(
        control,
        !busy && control.dataset.pdmBackupWasDisabled !== 'true',
        busy &&
          control instanceof HTMLButtonElement &&
          (document.activeElement === control ||
            Boolean(backup.previewTicket) && control.dataset.pdmBackupWasDisabled !== 'true'),
      );
      if (!busy) delete control.dataset.pdmBackupWasDisabled;
      control.setAttribute('aria-busy', busy ? 'true' : 'false');
    });
    updateBackupProgress(backup, busy, message);
    updateBackupExportSelection(backup);
  }

  function updateBackupProgress(backup, busy, message = '') {
    const status = byId('ie-inline-status');
    if (runtime.backup !== backup) return;
    if (status) {
      if (!busy && !message) message = backup.batchMessage;
      const loading = busy && message.endsWith('…');
      status.classList.toggle('ie-loading-dots', loading);
      if (loading) message = message.slice(0, -1);
      status.hidden = !message && !backup.previewTicket;
      status.classList.toggle('ie-status-empty', !message);
      if (status.textContent !== message) setRuntimeText(status, message);
      status.classList.toggle('error', false);
    }
  }

  function showBackupStatus(backup, text, focusTarget = null) {
    const status = byId('ie-inline-status');
    if (!status || runtime.backup !== backup) return;
    clearBackupErrorTarget();
    status.hidden = false;
    status.classList.remove('ie-status-empty', 'ie-loading-dots');
    status.classList.add('error');
    if (status.textContent !== text) setRuntimeText(status, text);
    const target = (
      typeof focusTarget === 'string'
        ? document.querySelector(focusTarget)
        : focusTarget
    );
    if (!(target instanceof HTMLElement)) return;
    target.dataset.pdmBackupErrorTarget = 'true';
    const descriptions = new Set(
      String(target.getAttribute('aria-describedby') || '')
        .split(/\s+/)
        .filter(Boolean),
    );
    descriptions.add(status.id);
    target.setAttribute('aria-describedby', [...descriptions].join(' '));
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLSelectElement ||
      target instanceof HTMLTextAreaElement
    ) {
      target.setAttribute('aria-invalid', 'true');
      target.setAttribute('aria-errormessage', status.id);
    }
    target.focus({preventScroll: true});
  }

  function showBackupError(backup, errorCode, focusTarget = null) {
    const message = errorText(errorCode || 'INTERNAL_FAILURE');
    showBackupStatus(
      backup,
      backup.batchMessage ? `${backup.batchMessage} ${fixedText('当前操作失败：', 'The current operation failed: ')}${message}` : message,
      focusTarget,
    );
  }

  function showBackupMessage(
    backup,
    key,
    replacements = {},
    focusTarget = null,
  ) {
    let message = t(key);
    for (const [name, value] of Object.entries(replacements)) {
      message = message.replace(`{${name}}`, String(value));
    }
    showBackupStatus(backup, message, focusTarget);
  }

  function discardConsumedBackupPreview(backup, errorCode) {
    if (backup.sourceKind === 'TRANSFER') {
      discardReceivedBackupPreview(backup, errorCode);
      return;
    }
    const preserveSource = errorCode === 'DATABASE_IO_FAILED';
    clearBackupPreviewState(backup, 'import_failure', preserveSource);
    if (!preserveSource) {
      backup.sourceTicket = '';
      backup.pathLabel = '';
      backup.draft.clear();
      backup.retryIdentity = '';
    }
    byId('ie-path').value = backup.pathLabel;
    renderBackupPreview(backup);
    showBackupMessage(
      backup,
      preserveSource ? 'dialog.ie.recovery.repreview' : 'dialog.ie.recovery.reselect',
      {},
      preserveSource ? '#ie-preview-btn' : '#ie-browse-btn',
    );
  }

  function discardBackupSource(backup, reason = 'preview_failure') {
    if (backup.sourceKind === 'TRANSFER') {
      discardReceivedBackupPreview(backup, 'SELECTION_EXPIRED');
      return;
    }
    closeBackupPreview(backup, reason);
    backup.sourceTicket = '';
    backup.pathLabel = '';
    backup.draft.clear();
    backup.retryIdentity = '';
    byId('ie-path').value = '';
    renderBackupPreview(backup);
    showBackupMessage(
      backup,
      'dialog.ie.recovery.reselect',
      {},
      '#ie-browse-btn',
    );
  }

  function showBackupFieldError(backup, errorCode) {
    if (errorCode === 'SECRET_LEASE_EXPIRED') {
      showBackupMessage(backup, 'dialog.ie.recovery.reread');
    } else {
      showBackupError(backup, errorCode);
    }
  }

  function discardReceivedBackupPreview(backup, errorCode) {
    closeBackupPreview(backup, 'preview_failure');
    renderBackupPreview(backup);
    const message = ['SELECTION_EXPIRED', 'SECRET_LEASE_EXPIRED'].includes(errorCode) ?
      fixedText('本次比较已失效。', 'This comparison is no longer valid.') : errorText(errorCode);
    showBackupStatus(backup, message + fixedText(
      ' 本次接收的预览已清除，请返回设备传输重新接收。',
      ' This received preview has been cleared. Return to device transfer to receive a new copy.'), '#ie-back-btn');
  }

  function setBackupPending(backup, kind, id) {
    backup.pending = {kind, id, generation: backup.generation, page: runtime.pageEpoch, session: runtime.sessionEpoch};
    const messages = {
      list: ['正在读取核对资料…', 'Loading comparison…'],
      preview: ['正在校验备份…', 'Checking backup…'],
      decision: ['正在暂存决定…', 'Saving preview decision…'],
      'all-decision': ['正在暂存所选项目的决定…', 'Saving selected preview decisions…'],
      'replay-decision': ['正在恢复预览决定…', 'Restoring preview decisions…'],
      'choose-export': ['请选择备份保存位置。', 'Choose a backup destination.'],
      'choose-import': ['请选择备份文件。', 'Choose a backup file.'],
    };
    setBackupBusy(backup, true, messages[kind] ? fixedText(...messages[kind]) : backupText(
      kind === 'export' ? 'dialog.ie.progress.export' : 'dialog.ie.progress.import',
      kind === 'export' ? '正在加密并写入备份，请稍候…' : '正在安全导入数据，请稍候…'));
  }

  function finishBackupPending(backup, request, pageEpoch, sessionEpoch, kind) {
    const pending = backup?.pending;
    if (!pending || pending.id !== request || pending.kind !== kind ||
        pending.page !== pageEpoch || pending.session !== sessionEpoch ||
        !backupCurrent(backup, pending.generation)) return false;
    backup.pending = null;
    setBackupBusy(backup, false);
    return true;
  }

  function rejectBackupPendingAck(backup, request, kind, ack) {
    if (ack?.accepted) return false;
    if (
      finishBackupPending(
        backup, request, runtime.pageEpoch, runtime.sessionEpoch, kind,
      )
    ) {
      if (kind === 'list' && backup.page) renderBackupPreview(backup);
      const focusTarget = {
        'choose-export': '#ie-browse-btn',
        'choose-import': '#ie-browse-btn',
        preview: '#ie-preview-btn',
        export: '#ie-execute-btn',
        import: '#ie-execute-btn',
      }[kind] || null;
      showBackupError(
        backup,
        ack?.errorCode || 'INTERNAL_FAILURE',
        focusTarget,
      );
      if (kind === 'decision') loadBackupComparisonFields(backup);
    }
    return true;
  }

  function backupFileSelection(result) {
    if (!hasExactKeys(result, ['backupLabel', 'expiresInMs', 'selected', 'selectionTicket']) ||
        typeof result.selected !== 'boolean' || !isBackupLabel(result.backupLabel) ||
        typeof result.selectionTicket !== 'string' || !isOptionalOpaqueId(result.selectionTicket) ||
        !isBackupExpiry(result.expiresInMs) || (result.selected && !isOpaqueId(result.selectionTicket))) return null;
    return result;
  }

  function backupPreview(result) {
    if (!hasExactKeys(result, ['backupLabel', 'conflictCount', 'expiresInMs', 'legacyRecoveryMissing', 'noteConflictCount', 'noteCount', 'passwordConflictCount', 'passwordCount', 'previewTicket', 'retryIdentity', 'summary']) ||
        !isOpaqueId(result.previewTicket) || !isBackupLabel(result.backupLabel) ||
        !isBackupCount(result.passwordCount) || !isBackupCount(result.noteCount) ||
        !isBackupCount(result.conflictCount) || !isBackupCount(result.passwordConflictCount) || !isBackupCount(result.noteConflictCount) ||
        result.conflictCount !== result.passwordConflictCount + result.noteConflictCount ||
        result.passwordConflictCount > result.passwordCount || result.noteConflictCount > result.noteCount || !isRevision(result.retryIdentity) ||
        result.expiresInMs !== 0 || typeof result.legacyRecoveryMissing !== 'boolean' || !isBackupSummary(result.summary)) return null;
    return result;
  }

  function backupPage(result) {
    if (!hasExactKeys(result, ['appliedIds', 'cursor', 'items', 'kind', 'nextCursor', 'remainingIds', 'summary', 'total', 'uncomparedCount', 'unresolved', 'updatedItems']) || !Array.isArray(result.items) || !Array.isArray(result.updatedItems) ||
        !['PASSWORD','NOTE'].includes(result.kind) || result.items.length > 100 || result.updatedItems.length > 100 || !isBackupCount(result.total) || !isBackupCount(result.unresolved) ||
        !isBackupCursor(result.cursor) || !isBackupCursor(result.nextCursor) || !isBackupCount(result.uncomparedCount) || !isBackupSummary(result.summary)) return null;
    for (const ids of [result.appliedIds, result.remainingIds]) {
      if (!Array.isArray(ids) || ids.length > 100 || ids.some(id => !isOpaqueId(id)) || new Set(ids).size !== ids.length) return null;
    }
    if (result.appliedIds.some(id => result.remainingIds.includes(id))) return null;
    if ([...result.items, ...result.updatedItems].some(item => !item || typeof item !== 'object')) return null;
    if (new Set(result.items.map(item => item.conflictId)).size !== result.items.length ||
        new Set(result.updatedItems.map(item => item.conflictId)).size !== result.updatedItems.length) return null;
    for (const item of [...result.items, ...result.updatedItems]) {
      const keys = ['conflictId', 'currentAccountDisplay', 'currentLongFields', 'decision', 'hasCurrentNotes', 'hasCurrentPassword', 'hasCurrentTotp', 'hasCurrentRecovery', 'hasIncomingNotes', 'hasIncomingPassword', 'hasIncomingTotp', 'hasIncomingRecovery', 'incomingAccountDisplay', 'incomingLongFields', 'platform'];
      keys.push('kind', 'targetCount', 'targetIndex', 'exactTitle', 'status', 'decisionRequired', 'targetSelected', 'targetProtected', 'businessDifferent', 'differentFields');
      if (item.kind !== result.kind || !isBackupCount(item.targetCount) || !isBackupCount(item.targetIndex) ||
          item.targetIndex >= Math.max(1,item.targetCount) || typeof item.exactTitle !== 'boolean' ||
          !['NEW', 'CONFLICT', 'IDENTICAL'].includes(item.status) ||
          ['decisionRequired', 'targetSelected', 'targetProtected', 'businessDifferent'].some(key => typeof item[key] !== 'boolean') ||
          !Array.isArray(item.differentFields) || new Set(item.differentFields).size !== item.differentFields.length ||
          item.differentFields.some(field => ![...backupBusinessFields(item.kind), 'STRENGTH', 'PASSWORD_CHANGED_AT', 'CREATED_AT', 'UPDATED_AT', 'SORT_ORDER'].includes(field))) return null;
      if (!hasExactKeys(item, keys.sort()) ||
          !isOpaqueId(item.conflictId) || !isBackupPlatform(item.platform) ||
          !isBackupAccount(item.currentAccountDisplay) || !isBackupAccount(item.incomingAccountDisplay) ||
          typeof item.hasCurrentPassword !== 'boolean' || typeof item.hasIncomingPassword !== 'boolean' ||
          typeof item.hasCurrentNotes !== 'boolean' || typeof item.hasIncomingNotes !== 'boolean' ||
          typeof item.hasCurrentTotp !== 'boolean' || typeof item.hasIncomingTotp !== 'boolean' ||
          typeof item.hasCurrentRecovery !== 'boolean' || typeof item.hasIncomingRecovery !== 'boolean' ||
          !Array.isArray(item.currentLongFields) || !Array.isArray(item.incomingLongFields) ||
          item.currentLongFields.length > 2 || item.incomingLongFields.length > 2 ||
          new Set(item.currentLongFields).size !== item.currentLongFields.length ||
          new Set(item.incomingLongFields).size !== item.incomingLongFields.length ||
          item.currentLongFields.some((field) => !['PLATFORM', 'ACCOUNT'].includes(field)) ||
          item.incomingLongFields.some((field) => !['PLATFORM', 'ACCOUNT'].includes(field)) ||
          !['OVERWRITE', 'SKIP', 'UNDECIDED', ...(item.kind === 'NOTE' ? ['KEEP'] : [])].includes(item.decision)) return null;
    }
    return result;
  }

  function isBackupSummary(summary) {
    return hasExactKeys(summary, ['imported', 'overwritten', 'recoveryCleared', 'skipped', 'unresolved']) &&
      Object.values(summary).every(isBackupCount) && summary.recoveryCleared <= summary.overwritten;
  }

  function isOpaqueId(value) {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(value);
  }

  function isOptionalOpaqueId(value) {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{0,64}$/.test(value);
  }

  function isBackupExpiry(value) {
    return Number.isSafeInteger(value) && value >= 0 && value <= 300000;
  }

  function isBackupCount(value) {
    return Number.isSafeInteger(value) && value >= 0 && value <= 100000;
  }

  function isBackupCursor(value) {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{0,128}$/.test(value);
  }

  function isBackupLabel(value) {
    return typeof value === 'string' && !value.includes('\0') &&
      recordFieldCharacterCount(value, 256) <= 256 && new TextEncoder().encode(value).length <= 1024;
  }

  function isBackupPlatform(value) {
    return typeof value === 'string' && !value.includes('\0') && value.length > 0 &&
      recordFieldCharacterCount(value, 128) <= 128 && new TextEncoder().encode(value).length <= 512;
  }

  function isBackupAccount(value) {
    return typeof value === 'string' && !value.includes('\0') &&
      recordFieldCharacterCount(value, 512) <= 512 && new TextEncoder().encode(value).length <= 2048;
  }

  function isBackupImportResult(value) {
    return hasExactKeys(value, ['changed', 'healthRevision', 'imported', 'noteRevision', 'overwritten', 'skipped', 'vaultRevision']) &&
      typeof value.changed === 'boolean' && isBackupCount(value.imported) &&
      isBackupCount(value.overwritten) && isBackupCount(value.skipped) &&
      isRevision(value.vaultRevision) && isRevision(value.noteRevision) && isRevision(value.healthRevision) &&
      value.changed === (value.imported + value.overwritten > 0);
  }

  function isBackupExportResult(value) {
    return hasExactKeys(value, ['backupLabel', 'noteCount', 'passwordCount']) &&
      isBackupLabel(value.backupLabel) && isBackupCount(value.passwordCount) &&
      isBackupCount(value.noteCount);
  }

  function chooseBackupExportSelection(previousScope) {
    const backup = backupState();
    if (!backup || backup.pending || backup.picker || backup.mode !== 'export') return;
    const generation = backup.generation;
    backup.scope = 'CUSTOM'; updateBackupExportSelection(backup);
    backup.picker = window.PdmExportSelection.openNative(activeBackupModal().querySelector('.modal'), runtime.bridge,
      runtime.pageEpoch, runtime.sessionEpoch, state.lang === 'en' ? 'EN' : 'ZH', backup.exportSelection, result => {
        if (!backupCurrent(backup,generation)) return;
        backup.picker = null;
        if (result !== null) backup.exportSelection = result;
        else backup.scope = previousScope;
        byId('ie-scope').value = backup.scope; updateBackupExportSelection(backup);
      });
  }

  function openBackupDialog(mode = 'export', source = null) {
    if (runtime.backupLauncher && !window.pdmBackupWindow) {
      runtime.backupLauncher.openV1(mode, (ack) => {
        if (!ack?.accepted) showErrorToast(ack?.errorCode || 'INTERNAL_FAILURE');
      });
      return;
    }
    if (runtime.state !== 'UNLOCKED' || !runtime.ready || !runtime.bridge) return;
    if (activeBackupModal()) return;
    const initial = mode === 'import' ? 'import' : 'export';
    const html = `
      <div class="modal-header"><div class="modal-title" id="ie-title"></div><button class="modal-close" type="button" data-pdm-onclick="closeModal()">✕</button></div>
      <div class="modal-body">
        <div class="segment" id="ie-mode-seg"><button type="button" data-pdm-backup-action="mode" data-pdm-backup-mode="export"></button><button type="button" data-pdm-backup-action="mode" data-pdm-backup-mode="import"></button></div>
        <div class="modal-field"><label class="modal-field-label" data-i18n="dialog.ie.format.label">${t('dialog.ie.format.label')}</label><div class="ie-format-info"><span class="ie-format-name" data-i18n="dialog.ie.format.encrypted">${t('dialog.ie.format.encrypted')}</span><span class="modal-field-hint" data-i18n="dialog.ie.format.encrypted.hint">${t('dialog.ie.format.encrypted.hint')}</span></div></div>
        <div class="modal-field"><label class="modal-field-label" data-i18n="dialog.ie.path.label">${t('dialog.ie.path.label')}</label><div class="modal-field-row"><input class="modal-field-input" id="ie-path" readonly><button class="btn btn-sm" id="ie-browse-btn" type="button" data-pdm-backup-action="choose" data-i18n="dialog.ie.browse">${t('dialog.ie.browse')}</button></div></div>
        <div class="modal-field"><label class="modal-field-label" data-i18n="dialog.ie.password.label">${t('dialog.ie.password.label')}</label><div class="password-field-wrap"><input class="modal-field-input" id="ie-password" type="password"><div class="pw-actions"><button class="pw-action-btn" type="button" data-pdm-backup-action="toggle-password" data-pdm-backup-input="ie-password">${svgIcon('eye', 16)}</button></div></div><span class="modal-field-hint" data-i18n="dialog.ie.password.hint">${t('dialog.ie.password.hint')}</span></div>
        <div class="ie-mode-stack"><div class="ie-mode-page" id="ie-export-page"><div class="modal-field"><label class="modal-field-label" data-i18n="dialog.ie.password.confirm.label">${t('dialog.ie.password.confirm.label')}</label><div class="password-field-wrap"><input class="modal-field-input" id="ie-confirm" type="password"><div class="pw-actions"><button class="pw-action-btn" type="button" data-pdm-backup-action="toggle-password" data-pdm-backup-input="ie-confirm">${svgIcon('eye', 16)}</button></div></div><div class="match-indicator empty" id="ie-match-indicator"></div></div><div class="modal-field"><label class="modal-field-label" data-i18n="dialog.ie.scope.label">${t('dialog.ie.scope.label')}</label><select class="modal-field-input" id="ie-scope"><option value="ALL" data-i18n="dialog.ie.scope.all">${t('dialog.ie.scope.all')}</option><option value="PASSWORDS" data-i18n="dialog.ie.scope.passwords">${t('dialog.ie.scope.passwords')}</option><option value="NOTES" data-i18n="dialog.ie.scope.notes">${t('dialog.ie.scope.notes')}</option><option value="CUSTOM">${fixedText('自定义', 'Custom')}</option></select><div class="export-selection-summary" id="ie-custom-selection" hidden><span></span><button type="button" class="btn btn-sm" id="ie-select-records">${fixedText('选择记录', 'Choose records')}</button></div></div><div class="ie-warning-box" data-i18n="dialog.ie.warning.export">${t('dialog.ie.warning.export')}</div></div><div class="ie-mode-page" id="ie-import-page"><div class="modal-field"><label class="modal-field-label" data-i18n="dialog.ie.preview.label">${t('dialog.ie.preview.label')}</label><div class="ie-preview-box" id="ie-preview"></div><button class="btn btn-sm" id="ie-preview-btn" type="button" data-pdm-backup-action="preview" data-i18n="dialog.ie.preview.button">${t('dialog.ie.preview.button')}</button></div></div></div>
        <div class="ie-inline-status" id="ie-inline-status" role="status" aria-live="polite" aria-atomic="true" hidden></div>
      </div>
      <div class="modal-footer"><button class="btn btn-sm" type="button" data-pdm-backup-action="cancel" data-i18n="dialog.button.cancel">${t('dialog.button.cancel')}</button><div class="modal-footer-right"><button class="btn btn-sm" id="ie-back-btn" type="button" data-pdm-backup-action="back-passwords" hidden></button><button class="btn btn-primary btn-sm" id="ie-execute-btn" type="button" data-pdm-backup-action="execute"></button></div></div>`;
    openDemoModal(html, {wide: true, initialFocusSelector: '#ie-browse-btn'});
    const modal = activeBackupModal() || byId('active-modal');
    if (!modal) return;
    modal.dataset.pdmM4Backup = 'true';
    runtime.backup = createBackupState(initial);
    if (source?.sourceKind === 'TRANSFER') {
      runtime.backup.sourceKind = 'TRANSFER';
      runtime.backup.sourceDisplayName = source.displayName;
    }
    byId('ie-password')?.addEventListener('input', () => {
      clearBackupStatus(runtime.backup);
      updateBackupPasswordMatch();
    });
    byId('ie-confirm')?.addEventListener('input', () => {
      clearBackupStatus(runtime.backup);
      updateBackupPasswordMatch();
    });
    modal.addEventListener('keydown', (event) => {
      if (!event.isComposing && event.keyCode !== 229 &&
          (event.key === 'Enter' || event.key === ' ') &&
          event.target?.closest?.('[data-pdm-m4-disabled="true"]')) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (
        event.key !== 'Enter' ||
        event.isComposing ||
        event.keyCode === 229 ||
        !(event.target instanceof HTMLInputElement)
      ) {
        return;
      }
      const execute = byId(runtime.backup?.mode === 'import' && !runtime.backup.previewTicket ? 'ie-preview-btn' : 'ie-execute-btn');
      if (
        !(execute instanceof HTMLButtonElement) ||
        execute.disabled ||
        execute.dataset.pdmM4Disabled === 'true'
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      execute.focus({preventScroll: true});
      execute.click();
    });
    byId('ie-scope')?.addEventListener('change', (event) => {
      const backup = backupState();
      if (
        backup &&
        event.target instanceof HTMLSelectElement &&
        ['ALL', 'PASSWORDS', 'NOTES', 'CUSTOM'].includes(event.target.value)
      ) {
        const previous = backup.scope;
        backup.scope = event.target.value;
        if (backup.scope === 'CUSTOM') chooseBackupExportSelection(previous);
        else updateBackupExportSelection(backup);
      }
    });
    byId('ie-select-records')?.addEventListener('click', () => chooseBackupExportSelection('CUSTOM'));
    arrangeBackupWindow(modal);
    projectBackupMode(initial);
    byId('ie-browse-btn')?.focus({preventScroll: true});
  }

  function projectBackupMode(mode) {
    const backup = backupState();
    if (!backup || !['export', 'import'].includes(mode) || backup.pending) return;
    if (backup.sourceKind === 'TRANSFER' && mode !== 'import') return;
    if (mode === 'import' && runtime.editorInstanceId) {
      showFixedToast(
        '请先保存或取消当前编辑，再恢复备份。',
        'Save or cancel the current edit before restoring a backup.',
        'warning',
      );
      return;
    }
    if (backup.mode !== mode) {
      closeBackupPreview(backup, 'mode_change');
      backup.sourceTicket = ''; backup.destinationTicket = ''; backup.pathLabel = '';
      backup.draft.clear(); backup.retryIdentity = '';
      scrubBackupInputs();
    }
    backup.mode = mode;
    const exportMode = mode === 'export';
    activeBackupModal()?.classList.toggle('ie-export-mode', exportMode);
    if (byId('ie-preview-btn')) byId('ie-preview-btn').hidden = exportMode;
    clearBackupStatus(backup);
    byId('ie-title').textContent = backup.sourceKind === 'TRANSFER' ? fixedText('比较接收的资料', 'Compare received contents') :
      t(exportMode ? 'dialog.ie.title.export' : 'dialog.ie.title.import');
    byId('ie-execute-btn').textContent = t(exportMode ? 'dialog.ie.execute.export' : 'dialog.ie.execute.import');
    byId('ie-path').value = backup.pathLabel;
    byId('ie-export-page')?.classList.toggle('active', exportMode);
    byId('ie-import-page')?.classList.toggle('active', !exportMode);
    const modeSegment = byId('ie-mode-seg');
    modeSegment?.setAttribute('role', 'group');
    modeSegment?.setAttribute(
      'aria-label',
      fixedText('备份操作模式', 'Backup operation mode'),
    );
    document.querySelectorAll('#ie-mode-seg button').forEach((button) => {
      const buttonMode = button.dataset.pdmBackupMode;
      button.textContent = t(
        buttonMode === 'import'
          ? 'dialog.ie.mode.import'
          : 'dialog.ie.mode.export',
      );
      button.classList.toggle('active', buttonMode === mode);
      button.setAttribute('aria-pressed', buttonMode === mode ? 'true' : 'false');
    });
    updateBackupPasswordMatch(); renderBackupPreview(backup);
    updateBackupExportSelection(backup);
    backup.picker?.appearance(state.lang === 'en' ? 'EN' : 'ZH');
  }

  function chooseBackupPath() {
    const backup = backupState();
    if (!backup || backup.pending || !runtime.bridge || backup.sourceKind === 'TRANSFER') return;
    const id = requestId();
    setBackupPending(backup, backup.mode === 'export' ? 'choose-export' : 'choose-import', id);
    const kind = backup.mode === 'export' ? 'choose-export' : 'choose-import';
    const callback = (ack) => rejectBackupPendingAck(backup, id, kind, ack);
    if (backup.mode === 'export') runtime.bridge.chooseBackupDestinationV1(id, runtime.pageEpoch, runtime.sessionEpoch, callback);
    else runtime.bridge.chooseBackupSourceV1(id, runtime.pageEpoch, runtime.sessionEpoch, callback);
  }

  function onBackupSelection(kind, request, pageEpoch, sessionEpoch, errorCode, result) {
    const backup = runtime.backup;
    if (!finishBackupPending(backup, request, pageEpoch, sessionEpoch, kind)) return;
    if (errorCode !== 'OK') {
      if (errorCode !== 'CANCELLED') {
        showBackupError(backup, errorCode, '#ie-browse-btn');
      }
      return;
    }
    const selection = backupFileSelection(result);
    if (!selection) { showBackupError(backup, 'INTERNAL_FAILURE'); return; }
    if (selection.selected) {
      if (!selection.selectionTicket) { showBackupError(backup, 'INTERNAL_FAILURE'); return; }
      closeBackupPreview(backup, 'source_change');
      backup.sourceTicket = ''; backup.destinationTicket = ''; backup.pathLabel = '';
      backup.pathLabel = selection.backupLabel;
      if (kind === 'choose-export') backup.destinationTicket = selection.selectionTicket;
      else backup.sourceTicket = selection.selectionTicket;
      renderBackupPreview(backup);
    }
    byId('ie-path').value = backup.pathLabel;
    clearBackupStatus(backup);
  }

  function previewBackupImport() {
    const backup = backupState();
    if (backup?.sourceKind === 'TRANSFER') return;
    const password = byId('ie-password');
    if (!backup || backup.mode !== 'import' || backup.pending || !(password instanceof HTMLInputElement)) return;
    if (!backup.sourceTicket) {
      showBackupMessage(
        backup,
        'dialog.ie.error.path',
        {},
        '#ie-browse-btn',
      );
      return;
    }
    if (!password.value) {
      showBackupMessage(
        backup,
        'dialog.ie.error.password',
        {},
        password,
      );
      return;
    }
    clearBackupPreviewState(backup, 'repreview', true);
    const id = requestId(); const generation = backup.generation;
    setBackupPending(backup, 'preview', id);
    const secret = password.value; password.value = '';
    runtime.bridge.previewEncryptedBackupV1(id, runtime.pageEpoch, runtime.sessionEpoch, backup.sourceTicket, secret, (ack) => {
      if (backupCurrent(backup, generation)) {
        if (!ack?.accepted && backup.pending?.id === id && backup.pending.cancelling) {
          closeBackupDialog('modal_close', true);
          return;
        }
        rejectBackupPendingAck(backup, id, 'preview', ack);
      }
    });
  }

  function onBackupPreviewed(
    request, pageEpoch, sessionEpoch, errorCode,
    _errorArgumentIndex, _retryAfterMs, result,
  ) {
    const backup = runtime.backup;
    const cancelling = backup?.pending?.cancelling;
    if (!finishBackupPending(backup, request, pageEpoch, sessionEpoch, 'preview')) return;
    if (cancelling || errorCode === 'CANCELLED') {
      // 取消与已发出的成功回执可能交错。只收回票据，不展示或恢复任何决定。
      if (errorCode === 'OK' && isOpaqueId(result?.previewTicket)) backup.previewTicket = result.previewTicket;
      closeBackupDialog();
      return;
    }
    if (errorCode !== 'OK') {
      if (errorCode === 'BACKUP_AUTH_FAILED') {
        renderBackupPreview(backup);
        showBackupMessage(
          backup,
          'dialog.ie.recovery.repreview',
          {},
          '#ie-password',
        );
      } else {
        discardBackupSource(backup);
      }
      return;
    }
    adoptBackupPreview(backup, result);
  }

  function adoptBackupPreview(backup, result) {
    const preview = backupPreview(result);
    if (!preview) { showBackupError(backup, 'INTERNAL_FAILURE'); return; }
    // 记事重新认证后必须明确选择目标，不能重放旧覆盖关系。
    const sameIdentity = backup.retryIdentity === preview.retryIdentity && preview.noteCount === 0;
    backup.previewTicket = preview.previewTicket; backup.preview = preview;
    backup.kind = preview.passwordCount === 0 && preview.noteCount > 0 ? 'NOTE' : 'PASSWORD';
    backup.previewIdentity = preview.retryIdentity;
    if (!sameIdentity) backup.draft.clear();
    backup.retryIdentity = preview.retryIdentity;
    backup.restoreQueue = sameIdentity ? Array.from(backup.draft.entries()) : [];
    renderBackupPreview(backup);
    replayNextBackupDecision(backup);
  }

  function replayNextBackupDecision(backup) {
    const next = backup.restoreQueue.shift();
    if (!next) { listBackupConflicts(backup, '', false); return; }
    const [conflictId, decision] = next;
    const id = requestId(); setBackupPending(backup, 'replay-decision', id);
    runtime.bridge.setBackupConflictDecisionV1(
      id, runtime.pageEpoch, runtime.sessionEpoch, backup.previewTicket, conflictId, decision,
      (ack) => {
        if (rejectBackupPendingAck(backup, id, 'replay-decision', ack)) {
          backup.restoreQueue = []; backup.draft.clear(); listBackupConflicts(backup, '', false);
        }
      },
    );
  }

  function changeBackupFilter(statusFilter, fieldFilter) {
    const backup = backupState();
    if (!backup || backup.pending || !['ALL', 'PENDING', 'DIFFERENT', 'SKIPPED'].includes(statusFilter) ||
        !['ALL', ...backupBusinessFields(backup.kind)].includes(fieldFilter)) return;
    if (statusFilter === backup.statusFilter && fieldFilter === backup.fieldFilter) return;
    // 查询成功前，筛选标签、选择和清单仍属于当前已展示的页面。
    byId('ie-field-filter').value = backup.fieldFilter;
    listBackupConflicts(backup, '', false, false, {kind: backup.kind, statusFilter, fieldFilter});
  }

  function listBackupConflicts(backup, cursor, previous, keepOrdinaryValues = false, view = null) {
    if (!backup?.previewTicket || backup.pending || !runtime.bridge) return;
    clearBackupReads(backup, 'navigation', keepOrdinaryValues);
    const detail = byId('ie-comparison-detail');
    if (!keepOrdinaryValues && detail) {
      delete detail.dataset.pdmBackupIdentity;
      const item = backup.page?.items.find(entry => entry.conflictId === backup.activeConflictId);
      if (item) detail.querySelectorAll('.ie-comparison-field').forEach(row => {
        const secret = ['PASSWORD', 'TOTP', 'RECOVERY_CODES'].includes(row.dataset.pdmBackupField);
        row.querySelectorAll('[data-pdm-backup-side]').forEach(target => {
          const noTarget = target.dataset.pdmBackupSide === 'current' && !item.targetSelected;
          target.textContent = noTarget ? fixedText(item.targetCount ? '请选择比较目标' : '无目标记录',
            item.targetCount ? 'Select a target' : 'No existing record') :
            secret ? fixedText('已隐藏', 'Hidden') : fixedText('正在读取', 'Loading');
          target.classList.toggle('ie-loading-dots', !secret && !noTarget);
        });
      });
    }
    const id = requestId(); setBackupPending(backup, 'list', id);
    backup.requestedView = view || {kind: backup.kind, statusFilter: backup.statusFilter, fieldFilter: backup.fieldFilter};
    backup.requestedCursor = cursor;
    backup.requestedCursors = view ? [] : previous ? backup.cursors.slice(0, -1) :
      cursor && cursor === backup.page?.nextCursor ? [...backup.cursors, backup.cursor] : [...backup.cursors];
    runtime.bridge.listBackupConflictsV1(id, runtime.pageEpoch, runtime.sessionEpoch, backup.previewTicket,
      backup.requestedView.kind, backup.requestedView.statusFilter, backup.requestedView.fieldFilter,
      cursor, 100, (ack) => rejectBackupPendingAck(backup, id, 'list', ack));
  }

  function onBackupConflictsListed(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    const backup = runtime.backup;
    if (!finishBackupPending(backup, request, pageEpoch, sessionEpoch, 'list')) return;
    if (errorCode !== 'OK') {
      if (errorCode === 'SECRET_LEASE_EXPIRED') discardBackupSource(backup);
      else { renderBackupPreview(backup); showBackupError(backup, errorCode); }
      return;
    }
    const page = backupPage(result);
    if (!page || page.kind !== backup.requestedView?.kind) { discardBackupSource(backup); return; }
    Object.assign(backup, backup.requestedView);
    backup.page = page; backup.cursor = page.cursor;
    backup.cursors = page.cursor === backup.requestedCursor ? backup.requestedCursors : [];
    backup.preview.summary = page.summary;
    for (const item of page.items) {
      if (backup.selected[backup.kind].has(item.conflictId)) {
        if (item.decisionRequired) backup.selected[backup.kind].set(item.conflictId, backupSelectionProjection(item));
        else backup.selected[backup.kind].delete(item.conflictId);
      }
    }
    renderBackupPreview(backup);
  }

  function setBackupDecision(target, decision) {
    const backup = backupState(); const conflictId = target?.closest?.('[data-pdm-backup-conflict-id]')?.dataset.pdmBackupConflictId;
    const item = backup?.page?.items.find(entry => entry.conflictId === conflictId);
    if (!backup || !backup.previewTicket || backup.pending || !item?.decisionRequired ||
        !['OVERWRITE', 'SKIP', 'KEEP', 'SELECT_TARGET', 'PREVIOUS_TARGET', 'NEXT_TARGET'].includes(decision) ||
        decision === 'OVERWRITE' && (!item.targetSelected || item.targetProtected || !item.targetCount)) return;
    clearBackupReads(backup, 'decision', ['OVERWRITE', 'KEEP', 'SKIP'].includes(decision)); backup.batchMessage = '';
    const id = requestId(); setBackupPending(backup, 'decision', id);
    backup.pendingConflictId = conflictId; backup.pendingDecision = decision;
    runtime.bridge.setBackupConflictDecisionV1(id, runtime.pageEpoch, runtime.sessionEpoch, backup.previewTicket, conflictId, decision,
      (ack) => rejectBackupPendingAck(backup, id, 'decision', ack));
  }

  function changeBackupSelection(target, action) {
    const backup = backupState(); if (!backup?.page || backup.pending) return;
    const selected = backup.selected[backup.kind];
    if (action === 'clear-selection') selected.clear();
    else if (action === 'select-page') {
      for (const item of backup.page.items) if (item.decisionRequired) selected.set(item.conflictId, backupSelectionProjection(item));
    } else {
      const id = target.closest('[data-pdm-backup-conflict-id]')?.dataset.pdmBackupConflictId;
      const item = backup.page.items.find(entry => entry.conflictId === id);
      if (!item?.decisionRequired) return;
      if (selected.has(id)) selected.delete(id); else selected.set(id, backupSelectionProjection(item));
    }
    backup.batchMessage = '';
    clearBackupStatus(backup);
    byId('ie-conflict-list')?.querySelectorAll('.ie-item-check').forEach(button => {
      const checked = selected.has(button.closest('[data-pdm-backup-conflict-id]').dataset.pdmBackupConflictId);
      button.setAttribute('aria-checked', String(checked)); updateBackupText(button, checked ? '✓' : '');
    });
    preserveProductFocus(activeBackupModal(), () => renderBackupFixedActions(backup), backupPreviewFocusKeys());
  }

  function setAllBackupDecisions(decision) {
    const backup = backupState();
    if (!backup?.previewTicket || backup.pending ||
        !['OVERWRITE', 'SKIP', ...(backup.kind === 'NOTE' ? ['KEEP'] : [])].includes(decision)) return;
    const ids = [...backup.selected[backup.kind].keys()]; if (!ids.length) return;
    clearBackupReads(backup, 'decision', true);
    backup.batch = {ids, completed: 0, offset: 0, decision, chunk: []}; backup.batchMessage = '';
    submitNextBackupBatch(backup);
  }

  function submitNextBackupBatch(backup) {
    const batch = backup.batch; if (!batch) return;
    batch.chunk = batch.ids.slice(batch.offset, batch.offset + 100);
    if (!batch.chunk.length) {
      const remaining = batch.ids.length - batch.completed;
      backup.batchMessage = fixedText(`本次批量已暂存 ${batch.completed} 项决定，所选项目中 ${remaining} 项未更新，保留原决定。`,
        `This batch saved ${batch.completed} decisions; ${remaining} selected items were unchanged and kept their previous decisions.`);
      if (backup.kind === 'NOTE' && batch.decision === 'OVERWRITE' &&
          [...backup.selected.NOTE.values()].some(item => item.targetCount > 1)) backup.batchMessage = fixedText(
        `已暂存 ${batch.completed} 项决定；${remaining} 项保留原决定。多候选记事请逐项选择目标并确认覆盖。`,
        `Saved ${batch.completed} decisions; ${remaining} unchanged. For notes with multiple targets, choose a target and confirm overwrite individually.`);
      backup.batch = null; refreshBackupDecisions(backup, true); return;
    }
    const id = requestId(); setBackupPending(backup, 'all-decision', id);
    runtime.bridge.setAllBackupConflictDecisionsV1(id, runtime.pageEpoch, runtime.sessionEpoch, backup.previewTicket,
      backup.kind, batch.chunk, batch.decision, ack => {
        if (rejectBackupPendingAck(backup, id, 'all-decision', ack)) finishBackupBatchFailure(backup, ack?.errorCode || 'INTERNAL_FAILURE');
      });
  }

  function finishBackupBatchFailure(backup, errorCode) {
    const batch = backup.batch; if (!batch) return;
    backup.batchMessage = fixedText(`本次批量已暂存 ${batch.completed} 项，剩余 ${batch.ids.length - batch.completed} 项仍选中。${errorText(errorCode)}`,
      `This batch saved ${batch.completed} decisions; ${batch.ids.length - batch.completed} items remain selected. ${errorText(errorCode)}`);
    backup.batch = null;
    if (errorCode === 'SECRET_LEASE_EXPIRED') discardBackupSource(backup);
    else listBackupConflicts(backup, backup.cursor, false, true);
  }

  function refreshBackupDecisions(backup, sameTarget) {
    // 全部清单的成员、顺序与分页不随决定变化，回执已含变化项和权威汇总。
    if (sameTarget && backup.page && backup.statusFilter === 'ALL' && backup.fieldFilter === 'ALL') {
      updateBackupProgress(backup, false);
      renderBackupPreview(backup);
    } else listBackupConflicts(backup, backup.cursor, false, sameTarget);
  }

  function onBackupDecisionChanged(kind, request, pageEpoch, sessionEpoch, errorCode, result) {
    const backup = runtime.backup;
    if (kind === 'decision' && backup?.pending?.kind === 'replay-decision') kind = 'replay-decision';
    if (!finishBackupPending(backup, request, pageEpoch, sessionEpoch, kind)) return;
    if (errorCode !== 'OK') {
      if (kind === 'replay-decision') {
        backup.draft.clear(); backup.restoreQueue = []; listBackupConflicts(backup, '', false); return;
      }
      if (kind === 'all-decision') { finishBackupBatchFailure(backup, errorCode); return; }
      if (errorCode === 'SECRET_LEASE_EXPIRED') { discardBackupSource(backup); return; }
      showBackupError(backup, errorCode); loadBackupComparisonFields(backup); return;
    }
    const page = backupPage(result);
    if (!page || page.kind !== backup.kind) {
      discardBackupSource(backup);
      return;
    }
    backup.preview.summary = page.summary;
    if (backup.page) {
      const updated = new Map(page.updatedItems.map(item => [item.conflictId, item]));
      backup.page.items = backup.page.items.map(item => updated.get(item.conflictId) || item);
      backup.page.unresolved = page.unresolved;
      backup.page.summary = page.summary;
    }
    if (kind === 'all-decision') {
      const batch = backup.batch;
      if (!batch) return;
      if (page.appliedIds.length + page.remainingIds.length !== batch.chunk.length ||
          [...page.appliedIds, ...page.remainingIds].some(id => !batch.chunk.includes(id)) ||
          page.updatedItems.length !== batch.chunk.length || page.updatedItems.some(item => !batch.chunk.includes(item.conflictId))) {
        discardBackupSource(backup); return;
      }
      for (const id of page.appliedIds) {
        backup.draft.set(id, batch.decision); backup.selected[backup.kind].delete(id);
      }
      for (const id of page.remainingIds) {
        const selected = backup.selected[backup.kind].get(id);
        const updated = page.updatedItems.find(item => item.conflictId === id);
        if (selected && updated) backup.selected[backup.kind].set(id, backupSelectionProjection(updated));
        backup.draft.delete(id);
      }
      batch.completed += page.appliedIds.length; batch.offset += batch.chunk.length;
      submitNextBackupBatch(backup); return;
    }
    if (kind === 'replay-decision') { replayNextBackupDecision(backup); return; }
    if (page.updatedItems.length !== 1 || page.updatedItems[0].conflictId !== backup.pendingConflictId) {
      discardBackupSource(backup); return;
    }
    if (['OVERWRITE', 'KEEP', 'SKIP'].includes(backup.pendingDecision)) backup.draft.set(backup.pendingConflictId, backup.pendingDecision);
    else backup.draft.delete(backup.pendingConflictId);
    const selected = backup.selected[backup.kind].get(backup.pendingConflictId);
    const projected = page.updatedItems.find(item => item.conflictId === backup.pendingConflictId);
    if (selected && projected) backup.selected[backup.kind].set(backup.pendingConflictId, backupSelectionProjection(projected));
    const keepOrdinaryValues = ['OVERWRITE', 'KEEP', 'SKIP'].includes(backup.pendingDecision);
    backup.pendingConflictId = ''; backup.pendingDecision = '';
    refreshBackupDecisions(backup, keepOrdinaryValues);
  }

  function loadBackupComparisonFields(backup) {
    if (!backup?.previewTicket || !backup.page || backup.pending || document.hidden ||
        !runtime.ready || runtime.state !== 'UNLOCKED' || runtime.pageEpoch <= 0 || runtime.sessionEpoch <= 0 ||
        !runtime.bridge || !backupCurrent(backup, backup.generation)) return;
    const detail = byId('ie-comparison-detail');
    const item = backup.page.items.find(entry => entry.conflictId === backup.activeConflictId);
    if (!detail || !item || detail.dataset.pdmBackupIdentity !== JSON.stringify([
      backup.previewTicket, item.kind, item.conflictId, item.targetIndex, item.targetSelected, state.lang,
    ])) return;
    detail.querySelectorAll('.ie-comparison-field').forEach(row => {
      if (!['PASSWORD', 'TOTP', 'RECOVERY_CODES'].includes(row.dataset.pdmBackupField)) beginBackupFieldRead(backup, row, false);
      else if (!backup.reads.has(`${item.conflictId}:${row.dataset.pdmBackupField}`)) {
        row.querySelectorAll('[data-pdm-backup-placeholder]').forEach(target => {
          target.textContent = target.dataset.pdmBackupPlaceholder;
        });
      }
    });
  }

  function beginBackupFieldRead(backup, row, priority) {
    const conflictId = row.closest('[data-pdm-backup-conflict-id]')?.dataset.pdmBackupConflictId;
    const field = row.dataset.pdmBackupField;
    if (!conflictId || backup.pending) return;
    const key = `${conflictId}:${field}`;
    if (backup.reads.has(key)) return;
    const read = {key, conflictId, field, row, button: row.querySelector('[data-pdm-backup-action="read-field"]'),
      targets: [...row.querySelectorAll('[data-pdm-backup-side]')], secret: ['PASSWORD', 'TOTP', 'RECOVERY_CODES'].includes(field),
      page: runtime.pageEpoch, session: runtime.sessionEpoch, generation: backup.generation,
      request: '', readId: '', offset: 0, offsets: [], nextOffset: 0, done: false, side: 0,
      values: ['', ''], deadline: 0, timer: 0, complete: false};
    for (const target of read.targets) target.dataset.pdmBackupSensitive = 'true';
    backup.reads.set(key, read); queueBackupRead(backup, read, priority);
  }

  function queueBackupRead(backup, read, priority) {
    read.complete = false;
    read.side = 0; read.values = ['', ''];
    for (const target of read.targets) {
      if (read.secret) target.textContent = target.dataset.pdmBackupPlaceholder || '';
      target.setAttribute('aria-busy', 'true');
    }
    read.row.setAttribute('aria-busy', 'true');
    if (priority) backup.readQueue.unshift(read); else backup.readQueue.push(read);
    runNextBackupRead(backup);
  }

  function runNextBackupRead(backup) {
    if (backup.activeRead || backup.pending || !backupCurrent(backup, backup.generation)) return;
    const read = backup.readQueue.shift(); if (!read) return;
    if (backup.reads.get(read.key) !== read || !read.row.isConnected) { runNextBackupRead(backup); return; }
    backup.activeRead = read; requestBackupFieldChunk(backup, read);
  }

  function readBackupConflictField(target) {
    const backup = backupState(); const row = target.closest('.ie-comparison-field');
    if (!backup?.previewTicket || backup.pending || !row) return;
    const key = `${row.closest('[data-pdm-backup-conflict-id]').dataset.pdmBackupConflictId}:${row.dataset.pdmBackupField}`;
    const existing = backup.reads.get(key);
    if (existing) {
      clearBackupRead(existing, 'manual_hide'); backup.reads.delete(key);
      backup.readQueue = backup.readQueue.filter(read => read !== existing);
      if (backup.activeRead === existing) backup.activeRead = null;
      runNextBackupRead(backup);
    } else beginBackupFieldRead(backup, row, true);
  }

  function navigateBackupField(target, previous) {
    const backup = backupState(); const row = target.closest('.ie-comparison-field');
    if (!backup || backup.pending || !row) return;
    const read = backup.reads.get(`${row.closest('[data-pdm-backup-conflict-id]').dataset.pdmBackupConflictId}:${row.dataset.pdmBackupField}`);
    if (!read || read.request || backup.readQueue.includes(read) || read.secret && read.deadline <= performance.now()) return;
    if (previous) { if (!read.offsets.length) return; read.offset = read.offsets.pop(); }
    else { if (read.done) return; read.offsets.push(read.offset); read.offset = read.nextOffset; }
    if (!read.secret && read.deadline <= performance.now()) { read.readId = ''; read.deadline = 0; }
    if (read.secret && read.readId) window.pdmSensitiveDom?.clearLease(read.readId, 'navigation');
    queueBackupRead(backup, read, true);
  }

  function requestBackupFieldChunk(backup, read) {
    if (!backupCurrent(backup, read.generation) || backup.reads.get(read.key) !== read) return;
    const id = requestId(); read.request = id;
    const method = read.secret ? 'readBackupConflictFieldChunkV1' : 'readBackupComparisonFieldChunkV1';
    runtime.bridge[method](id, read.page, read.session, backup.previewTicket, read.conflictId,
      read.side === 0 ? 'CURRENT' : 'INCOMING', read.field, read.readId, read.offset, ack => {
        if (!ack?.accepted && backup.reads.get(read.key) === read) failBackupRead(backup, read, ack?.errorCode || 'INTERNAL_FAILURE');
      });
  }

  function failBackupRead(backup, read, errorCode) {
    if (!read.secret && read.readId && errorCode === 'SECRET_LEASE_EXPIRED') {
      read.readId = ''; read.deadline = 0; read.side = 0; read.values = ['', ''];
      requestBackupFieldChunk(backup, read); return;
    }
    clearBackupRead(read, 'field_failure'); backup.reads.delete(read.key);
    if (backup.activeRead === read) backup.activeRead = null;
    showBackupFieldError(backup, errorCode);
    runNextBackupRead(backup);
  }

  function onBackupFieldChunk(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    const backup = runtime.backup; const read = backup?.activeRead;
    if (!backup || !read || read.request !== request || !backupCurrent(backup, read.generation) ||
        read.page !== pageEpoch || read.session !== sessionEpoch || backup.reads.get(read.key) !== read) {
      if (result && typeof result === 'object') {
        result.text = '';
        if (isOpaqueId(result.readId) && runtime.bridge && runtime.state === 'UNLOCKED' &&
            pageEpoch === runtime.pageEpoch && sessionEpoch === runtime.sessionEpoch &&
            !Array.from(backup?.reads.values() || []).some(current => current.readId === result.readId)) {
          runtime.bridge.closeBackupPreviewV1(requestId(), pageEpoch, sessionEpoch, result.readId, () => {});
        }
      }
      return;
    }
    read.request = '';
    const chars = typeof result?.text === 'string' ? recordFieldCharacterCount(result.text, 8192) : -1;
    if (errorCode !== 'OK' || !hasExactKeys(result, ['done', 'expiresInMs', 'nextOffset', 'readId', 'text']) ||
        chars < 0 || chars > 8192 || result.text.includes('\0') || new TextEncoder().encode(result.text).length > 32768 ||
        !isOpaqueId(result.readId) || read.readId && read.readId !== result.readId ||
        !Number.isSafeInteger(result.nextOffset) || result.nextOffset < read.offset ||
        typeof result.done !== 'boolean' || !result.done && result.nextOffset <= read.offset ||
        !Number.isSafeInteger(result.expiresInMs) || result.expiresInMs < 1 || result.expiresInMs > 30000 ||
        read.side === 1 && (read.nextOffset !== result.nextOffset || read.done !== result.done)) {
      if (result && typeof result === 'object') result.text = '';
      failBackupRead(backup, read, errorCode === 'OK' ? 'INTERNAL_FAILURE' : errorCode); return;
    }
    read.readId = result.readId;
    read.deadline = Math.min(read.deadline || Infinity, performance.now() + result.expiresInMs);
    try { read.values[read.side] = formatBackupFieldValue(result.text, read); }
    catch (_error) { result.text = ''; failBackupRead(backup, read, 'INTERNAL_FAILURE'); return; }
    result.text = '';
    if (read.side === 0) {
      read.nextOffset = result.nextOffset; read.done = result.done; read.side = 1;
      requestBackupFieldChunk(backup, read); return;
    }
    const ttl = Math.floor(read.deadline - performance.now());
    if (ttl < 1 || !read.row.isConnected) { failBackupRead(backup, read, 'SECRET_LEASE_EXPIRED'); return; }
    try {
      if (read.secret) {
        for (const target of read.targets) target.dataset.pdmSensitive = 'true';
        window.pdmSensitiveDom.bindLease(read.readId, 'CONFLICT_REVEAL', ttl, read.targets, true);
      }
      const item = backup.page.items.find(entry => entry.conflictId === read.conflictId);
      read.targets.forEach((target, index) => {
        target.classList.remove('ie-loading-dots');
        target.textContent = index === 0 && !item.targetSelected ?
          fixedText(item.targetCount ? '请选择比较目标' : '无目标记录', item.targetCount ? 'Select a target' : 'No existing record') :
          read.values[index] || '—';
        target.removeAttribute('aria-busy');
      });
    } catch (_error) { failBackupRead(backup, read, 'INTERNAL_FAILURE'); return; }
    read.values = ['', '']; read.complete = true; read.row.removeAttribute('aria-busy');
    setEnabled(read.button, !backup.pending);
    read.button.hidden = !read.secret;
    read.button.setAttribute('aria-pressed', 'true'); read.button.setAttribute('aria-label', fixedText('隐藏两侧', 'Hide both sides'));
    if (read.secret) read.button.innerHTML = svgIcon('eye-closed', 16);
    setEnabled(read.row.querySelector('[data-pdm-backup-action="field-previous"]'), !backup.pending && read.offsets.length > 0);
    setEnabled(read.row.querySelector('[data-pdm-backup-action="field-next"]'), !backup.pending && !read.done);
    read.row.querySelector('.ie-field-position').textContent = read.offsets.length || !read.done ?
      fixedText(`第 ${read.offsets.length + 1} 片`, `Part ${read.offsets.length + 1}`) : '';
    window.clearTimeout(read.timer);
    read.timer = read.secret ? window.setTimeout(() => {
      if (backup.reads.get(read.key) !== read) return;
      clearBackupRead(read, 'lease_expired'); backup.reads.delete(read.key);
      if (backup.activeRead === read) backup.activeRead = null;
      runNextBackupRead(backup);
    }, ttl) : 0;
    backup.activeRead = null; runNextBackupRead(backup);
  }

  function executeBackupOperation() {
    const backup = backupState(); const password = byId('ie-password'); const confirm = byId('ie-confirm');
    if (!backup || backup.pending || backup.picker || !(password instanceof HTMLInputElement) || !(confirm instanceof HTMLInputElement)) return;
    if (backup.mode === 'export') {
      const counts = window.PdmExportSelection.counts(backup.exportSelection);
      if (backup.scope === 'CUSTOM' && counts.passwordCount + counts.noteCount === 0) return;
      if (!backup.destinationTicket) {
        showBackupMessage(
          backup,
          'dialog.ie.error.path',
          {},
          '#ie-browse-btn',
        );
        return;
      }
      if (!password.value) {
        showBackupMessage(
          backup,
          'dialog.ie.error.password',
          {},
          password,
        );
        return;
      }
      if (password.value !== confirm.value) {
        showBackupMessage(
          backup,
          'dialog.ie.error.mismatch',
          {},
          confirm,
        );
        return;
      }
      const id = requestId(); setBackupPending(backup, 'export', id); const secret = password.value; const confirmation = confirm.value;
      scrubBackupInputs();
      runtime.bridge.exportEncryptedBackupV1(id, runtime.pageEpoch, runtime.sessionEpoch, backup.destinationTicket, backup.scope, secret, confirmation, (ack) => {
        rejectBackupPendingAck(backup, id, 'export', ack);
      });
      return;
    }
    if (!backup.previewTicket || !backup.page) {
      showBackupMessage(
        backup,
        'dialog.ie.error.preview',
        {},
        '#ie-preview-btn',
      );
      return;
    }
    const unresolved = backup.kind === 'PASSWORD' && backup.preview.noteCount > 0 ? backup.page.unresolved : backup.preview.summary.unresolved;
    if (unresolved > 0) {
      const firstUnresolved = document.querySelector(
        '.ie-conflict-tag.undecided',
      )?.closest('.ie-conflict-item')?.querySelector(
        '[data-pdm-backup-action="decision"]',
      );
      showBackupMessage(
        backup,
        'dialog.ie.error.undecided',
        {n: unresolved},
        firstUnresolved || '#ie-execute-btn',
      );
      return;
    }
    clearBackupReads(backup, 'save_complete');
    if (backup.kind === 'PASSWORD' && backup.preview.noteCount > 0) {
      switchBackupStep('NOTE');
      return;
    }
    const id = requestId(); setBackupPending(backup, 'import', id);
    runtime.bridge.executeEncryptedBackupImportV1(id, runtime.pageEpoch, runtime.sessionEpoch, backup.previewTicket, (ack) => {
      rejectBackupPendingAck(backup, id, 'import', ack);
    });
  }

  function onBackupExported(
    request, pageEpoch, sessionEpoch, errorCode,
    _errorArgumentIndex, _retryAfterMs, result,
  ) {
    const backup = runtime.backup;
    if (!finishBackupPending(backup, request, pageEpoch, sessionEpoch, 'export')) return;
    if (errorCode !== 'OK' || !isBackupExportResult(result)) {
      if (errorCode === 'REVISION_CONFLICT' && backup.scope === 'CUSTOM') {
        showBackupStatus(backup, fixedText('所选记录已修改或删除，请重新选择并核对后再导出。',
          'Selected records changed or were removed. Choose and review them again before exporting.'), '#ie-select-records');
        return;
      }
      showBackupError(
        backup,
        errorCode || 'INTERNAL_FAILURE',
        ['SELECTION_EXPIRED', 'BACKUP_TARGET_IS_DATABASE'].includes(errorCode)
          ? '#ie-browse-btn'
          : '#ie-execute-btn',
      );
      return;
    }
    const text = t('toast.ie.exported').replace('{n}', String((result.passwordCount || 0) + (result.noteCount || 0))).replace('{file}', result.backupLabel);
    closeBackupDialog('export_complete', true); showToast(text, 'success');
  }

  function onBackupImported(
    request, pageEpoch, sessionEpoch, errorCode,
    _errorArgumentIndex, _retryAfterMs, result,
  ) {
    const backup = runtime.backup;
    if (!finishBackupPending(backup, request, pageEpoch, sessionEpoch, 'import')) return;
    if (errorCode !== 'OK') {
      discardConsumedBackupPreview(backup, errorCode);
      return;
    }
    if (!isBackupImportResult(result)) {
      discardConsumedBackupPreview(backup, 'INTERNAL_FAILURE');
      return;
    }
    if (!result.changed) {
      closeBackupDialog('import_complete', true);
      showToast(t('toast.ie.no_changes'), 'info');
      return;
    }
    const text = t('toast.ie.imported').replace('{added}', String(result.imported)).replace('{updated}', String(result.overwritten)).replace('{skipped}', String(result.skipped));
    closeBackupDialog('import_complete', true); showToast(text, 'success');
    if (!window.pdmBackupWindow) { resetVaultPagePosition(); requestVaultPage(); }
  }

  function connectBackupSignals(bridge) {
      bridge.chooseBackupDestinationCompletedV1.connect((request, page, session, error, _argument, _retry, result) => {
        onBackupSelection('choose-export', request, page, session, error, result);
      });
      bridge.chooseBackupSourceCompletedV1.connect((request, page, session, error, _argument, _retry, result) => {
        onBackupSelection('choose-import', request, page, session, error, result);
      });
      bridge.previewEncryptedBackupCompletedV1.connect(onBackupPreviewed);
      bridge.listBackupConflictsCompletedV1.connect(onBackupConflictsListed);
      bridge.setBackupConflictDecisionCompletedV1.connect((request, page, session, error, _argument, _retry, result) => {
        onBackupDecisionChanged('decision', request, page, session, error, result);
      });
      bridge.setAllBackupConflictDecisionsCompletedV1.connect((request, page, session, error, _argument, _retry, result) => {
        onBackupDecisionChanged('all-decision', request, page, session, error, result);
      });
      bridge.readBackupConflictFieldChunkCompletedV1.connect(onBackupFieldChunk);
      bridge.readBackupComparisonFieldChunkCompletedV1.connect(onBackupFieldChunk);
      bridge.exportEncryptedBackupCompletedV1.connect(onBackupExported);
      bridge.executeEncryptedBackupImportCompletedV1.connect(onBackupImported);
  }

  function handleBackupAction(target) {
        const action = target.dataset.pdmBackupAction;
        if (action === 'cancel') cancelBackup(target);
        else if (action === 'mode') projectBackupMode(target.dataset.pdmBackupMode);
        else if (action === 'back-setup') {
          const backup = backupState();
          if (!backup || backup.pending) return;
          if (backup.sourceKind === 'TRANSFER') { closeBackupDialog(); return; }
          closeBackupPreview(backup, 'navigation');
          backup.sourceTicket = ''; backup.pathLabel = '';
          byId('ie-path').value = '';
          backup.draft.clear(); backup.retryIdentity = '';
          clearBackupStatus(backup);
          renderBackupPreview(backup);
          byId('ie-browse-btn')?.focus({preventScroll:true});
        }
        else if (action === 'back-passwords') switchBackupStep('PASSWORD');
        else if (action === 'choose') chooseBackupPath();
        else if (action === 'preview') previewBackupImport();
        else if (action === 'execute') executeBackupOperation();
        else if (action === 'decision') setBackupDecision(target, target.dataset.pdmBackupDecision);
        else if (['select-item', 'select-page', 'clear-selection'].includes(action)) changeBackupSelection(target, action);
        else if (action === 'inspect-item') {
          const backup = backupState();
          if (!backup || backup.pending) return;
          const id = target.closest('[data-pdm-backup-conflict-id]').dataset.pdmBackupConflictId;
          if (backup.activeConflictId === id) return;
          backup.activeConflictId = id;
          renderBackupPreview(backup);
        }
        else if (action === 'filter') changeBackupFilter(target.dataset.pdmBackupFilter, backupState()?.fieldFilter || 'ALL');
        else if (action === 'uncompared') changeBackupFilter(backupState()?.statusFilter || 'ALL', 'ALL');
        else if (action === 'batch-confirm') setAllBackupDecisions(target.dataset.pdmBackupDecision);
        else if (action === 'read-field') readBackupConflictField(target);
        else if (action === 'field-previous' || action === 'field-next') navigateBackupField(target, action === 'field-previous');
        else if (action === 'next') {
          const backup = backupState();
          if (backup?.page?.nextCursor) {
            listBackupConflicts(backup, backup.page.nextCursor, false);
          }
        } else if (action === 'previous') {
          const backup = backupState();
          if (backup?.cursors.length) listBackupConflicts(backup, backup.cursors.at(-1), true);
        } else if (action === 'toggle-password') {
          const input = byId(target.dataset.pdmBackupInput);
          if (input instanceof HTMLInputElement) {
            input.type = input.type === 'password' ? 'text' : 'password';
            syncModalPasswordAccessibility(input, target);
          }
        }
  }

  function projectBackupWindowAppearance(projection) {
    if (!projection || !['DARK', 'LIGHT'].includes(projection.effectiveTheme) ||
        !['ZH', 'EN'].includes(projection.language) || !['90','100','110','125'].includes(projection.uiFontScale)) return;
    if (runtime.backup) clearBackupReads(runtime.backup, 'navigation');
    projectProductLanguage(projection.language);
    projectProductTheme(projection.effectiveTheme, projection.effectiveTheme);
    projectUiFontScale(projection.uiFontScale);
    if (runtime.backup) projectBackupMode(runtime.backup.mode);
  }

  function attachBackupWindow() {
    document.documentElement.classList.add('pdm-backup-window');
    window.closeModal = () => closeBackupDialog();
    new QWebChannel(window.qt.webChannelTransport, (channel) => {
      const bridge = channel.objects.pdmBackupV1;
      if (!bridge) return;
      runtime.bridge = bridge;
      connectBackupSignals(bridge);
      bridge.projectionChangedV1.connect(projectBackupWindowAppearance);
      bridge.closeDeferredV1.connect(() => showBackupStatus(runtime.backup,
        fixedText('正在处理，请稍候。', 'Processing. Please wait.'), '#ie-execute-btn'));
      bridge.initializeV1((initial) => {
        if (!Number.isSafeInteger(initial?.pageEpoch) || initial.pageEpoch <= 0 ||
            !Number.isSafeInteger(initial.sessionEpoch) || initial.sessionEpoch <= 0 ||
            !['import','export'].includes(initial.mode) || !['FILE','TRANSFER'].includes(initial.sourceKind) ||
            !isBackupLabel(initial.displayName)) return;
        const received = initial.sourceKind === 'TRANSFER';
        if (received ? initial.mode !== 'import' || !backupPreview(initial.receivedPreview) : initial.receivedPreview !== null) return;
        runtime.pageEpoch = initial.pageEpoch;
        runtime.sessionEpoch = initial.sessionEpoch;
        runtime.ready = true;
        runtime.state = 'UNLOCKED';
        state.connected = true;
        projectBackupWindowAppearance(initial);
        openBackupDialog(initial.mode, initial);
        if (received) adoptBackupPreview(runtime.backup, initial.receivedPreview);
        bridge.presentReadyV1();
      });
    });
    document.addEventListener('click', (event) => {
      const target = event.target?.closest?.('button');
      if (!target) return;
      if (target.dataset.pdmBackupAction) {
        event.preventDefault(); event.stopImmediatePropagation();
        if (!target.disabled && target.dataset.pdmM4Disabled !== 'true') handleBackupAction(target);
      }
    }, {capture:true});
  }

  return {
    clearBackupReads, closeBackupDialog, isBackupLabel, isBackupImportResult,
    isBackupExportResult, openBackupDialog, changeBackupFilter, listBackupConflicts,
    loadBackupComparisonFields, connectBackupSignals, handleBackupAction, attachBackupWindow,
  };
};
