'use strict';

// 密码编辑入口、窗口完成回执、草稿清理和授权释放。
const createProductEditors = ({
  runtime, refreshControls, activeNoteCreateModal, activeChangeKeyModal, activeCreateModal,
  activeEditModal, byId, requestId, cancelFieldReads, closeDemoModal, pauseHealthGuidance,
  restoreHealthSingleOrigin, setRuntimeText, showErrorToast, showFixedToast,
  resetVaultPagePosition, requestVaultPage, applyLocked, errorText, isRevision,
  queueRatingRefresh, resetNotePagePosition, requestNotePage, showI18nToast,
  clearSelectedNoteDetails, requestNoteDetails, clearSelectedDetailContent, finishHealthGuidance,
  showHealthGuidanceProgress, requestHealthOverview, scrubRecordWriteResult,
  normalizeRecordWriteItem, vaultRecordFocusKeys, renderM4Vault, releaseGeneratedLease,
}) => {
  const local = {
    createCooldownTimer: 0,
    editCooldownTimer: 0,
  };

  function clearCreateCooldown() {
    if (local.createCooldownTimer) {
      window.clearTimeout(local.createCooldownTimer);
      local.createCooldownTimer = 0;
    }
    runtime.createCooldownUntil = 0;
  }

  function clearEditCooldown() {
    if (local.editCooldownTimer) {
      window.clearTimeout(local.editCooldownTimer);
      local.editCooldownTimer = 0;
    }
    runtime.editCooldownUntil = 0;
  }

  function beginEditCooldown(retryAfterMs) {
    clearEditCooldown();
    if (!Number.isSafeInteger(retryAfterMs) || retryAfterMs < 1) {
      refreshControls();
      return;
    }
    runtime.editCooldownUntil = Date.now() + retryAfterMs;
    local.editCooldownTimer = window.setTimeout(() => {
      local.editCooldownTimer = 0;
      runtime.editCooldownUntil = 0;
      refreshControls();
    }, retryAfterMs);
    refreshControls();
  }

  function suppressBlockedRecordSaveMultiClick(event) {
    const noteModal = activeNoteCreateModal();
    const changeModal = activeChangeKeyModal();
    const modal = (
      activeCreateModal() || activeEditModal() || noteModal || changeModal
    );
    const save = byId(
      changeModal ? 'kf-confirm-btn' : (noteModal ? 'nf-save' : 'mf-save'),
    );
    const editBlocked = Boolean(
      activeEditModal() &&
      (
        runtime.pendingEditSave ||
        runtime.pendingEditOpen ||
        runtime.editCooldownUntil > Date.now() ||
        runtime.editConflict ||
        !runtime.editLeaseId
      )
    );
    const createBlocked = Boolean(
      activeCreateModal() &&
      (
        runtime.pendingCreate ||
        runtime.createCooldownUntil > Date.now()
      )
    );
    const noteCreateBlocked = Boolean(
      noteModal &&
      (
        runtime.pendingNoteCreate ||
        runtime.noteCreateCooldownUntil > Date.now()
      )
    );
    const changeKeyBlocked = Boolean(
      changeModal &&
      (
        runtime.pendingChangeKey ||
        runtime.changeKeyCooldownUntil > Date.now()
      )
    );
    if (
      !modal ||
      !(save instanceof HTMLButtonElement) ||
      !save.disabled ||
      event.detail < 2 ||
      (
        !createBlocked &&
        !editBlocked &&
        !noteCreateBlocked &&
        !changeKeyBlocked
      )
    ) {
      return false;
    }
    const rect = save.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    ) {
      return false;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    document.getSelection()?.removeAllRanges();
    return true;
  }

  function releaseNativeSecretLease(leaseId) {
    if (
      typeof leaseId !== 'string' ||
      !leaseId ||
      !runtime.bridge ||
      !runtime.ready ||
      runtime.pageEpoch <= 0
    ) {
      return;
    }
    runtime.bridge.releaseSecretLeaseV1(
      requestId(),
      runtime.pageEpoch,
      leaseId,
      () => {},
    );
  }

  function detachEditorDomLease(
    leaseId,
    reason = 'lease_consumed',
    preservePassword = false,
  ) {
    const password = byId('mf-password');
    let preservedValue = '';
    let preservedType = '';
    let preservedSelection = null;
    if (preservePassword && password instanceof HTMLInputElement) {
      preservedValue = password.value;
      preservedType = password.type;
      preservedSelection = [password.selectionStart, password.selectionEnd, password.selectionDirection];
    }
    if (leaseId && window.pdmSensitiveDom) {
      window.pdmSensitiveDom.clearLease(leaseId, reason);
    }
    if (
      preservePassword &&
      password instanceof HTMLInputElement &&
      password.isConnected
    ) {
      if (['password', 'text'].includes(preservedType)) {
        password.type = preservedType;
      }
      password.value = preservedValue;
      if (preservedSelection) password.setSelectionRange(...preservedSelection);
    }
    preservedValue = '';
    preservedType = '';
  }

  function releaseEditorLease(
    reason = 'lease_released',
    preservePassword = false,
  ) {
    const leaseId = runtime.editLeaseId;
    runtime.editLeaseId = '';
    refreshEditorCopyAuthorization();
    detachEditorDomLease(leaseId, reason, preservePassword);
    releaseNativeSecretLease(leaseId);
  }

  function refreshEditorCopyAuthorization() {
    const password = byId('mf-password');
    if (!(password instanceof HTMLInputElement)) return;
    const fields = runtime.editorFieldMeta?.fields;
    const ready = Boolean(
      activeEditModal() &&
      runtime.editLeaseId &&
      fields &&
      Object.values(fields).every((field) => field.loaded || field.touched),
    );
    if (ready) password.dataset.pdmCopyAuthorized = 'edit';
    else delete password.dataset.pdmCopyAuthorized;
  }

  function cancelPendingCreate() {
    const targetRequestId = runtime.pendingCreate;
    runtime.pendingCreate = '';
    if (
      !targetRequestId ||
      !runtime.bridge ||
      !runtime.ready ||
      runtime.pageEpoch <= 0
    ) {
      return;
    }
    runtime.bridge.cancelRequestV1(
      requestId(),
      runtime.pageEpoch,
      targetRequestId,
      () => {},
    );
  }

  function cancelPendingEditOpen() {
    const targetRequestId = runtime.pendingEditOpen;
    runtime.pendingEditOpen = '';
    runtime.editOpenPurpose = '';
    runtime.editOpenRecordId = 0;
    runtime.editOpenRevision = '';
    runtime.editGenerateAfterOpen = false;
    if (
      !targetRequestId ||
      !runtime.bridge ||
      !runtime.ready ||
      runtime.pageEpoch <= 0
    ) {
      return;
    }
    runtime.bridge.cancelRequestV1(
      requestId(),
      runtime.pageEpoch,
      targetRequestId,
      () => {},
    );
  }

  function scrubEditForm(reason) {
    runtime.healthEditRecordId = 0;
    cancelFieldReads('editor');
    runtime.editorFieldMeta = null;
    runtime.editorPreparing = false;
    const modal = activeEditModal();
    releaseGeneratedLease('form', reason);
    releaseEditorLease(reason);
    if (runtime.editSubmittedLeaseId) {
      detachEditorDomLease(
        runtime.editSubmittedLeaseId,
        reason,
        false,
      );
      releaseNativeSecretLease(runtime.editSubmittedLeaseId);
      runtime.editSubmittedLeaseId = '';
    }
    clearEditCooldown();
    if (modal) {
      for (const id of [
        'mf-platform',
        'mf-account',
        'mf-password',
        'mf-notes',
        'mf-totp',
      ]) {
        const element = byId(id);
        if (
          element instanceof HTMLInputElement ||
          element instanceof HTMLTextAreaElement
        ) {
          element.value = '';
          element.defaultValue = '';
        }
      }
    }
    runtime.pendingEditSave = '';
    runtime.editModalActive = false;
    runtime.editRecordId = 0;
    runtime.editRevision = '';
    runtime.editHasTotp = false;
    runtime.editTotpAction = 'KEEP';
    runtime.editPasswordDirty = false;
    runtime.editConflict = false;
    runtime.editReloadRevision = '';
    runtime.editGenerateAfterOpen = false;
  }

  function closeEditRecordDialog(reason = 'modal_close') {
    if (runtime.pendingEditSave) return;
    const guideTarget = runtime.healthGuideEditTarget;
    cancelPendingEditOpen();
    runtime.pendingGenerate = '';
    runtime.generateTarget = '';
    scrubEditForm(reason);
    closeDemoModal();
    runtime.healthEditRecordId = 0;
    if (guideTarget && runtime.healthGuide && reason !== 'session_invalidated') {
      runtime.healthGuideEditTarget = null;
      pauseHealthGuidance();
    }
    if (reason === 'modal_close' || reason === 'navigation') {
      restoreHealthSingleOrigin();
      runtime.healthSingleOrigin = null;
    }
    refreshControls();
  }

  function scrubCreateForm(reason) {
    const modal = activeCreateModal();
    releaseGeneratedLease('form', reason);
    clearCreateCooldown();
    if (modal) {
      for (const id of [
        'mf-platform',
        'mf-account',
        'mf-password',
        'mf-notes',
        'mf-totp',
      ]) {
        const element = byId(id);
        if (
          element instanceof HTMLInputElement ||
          element instanceof HTMLTextAreaElement
        ) {
          element.value = '';
          element.defaultValue = '';
        }
      }
    }
    runtime.createModalActive = false;
  }

  function closeCreateRecordDialog(reason = 'modal_close') {
    if (
      runtime.pendingCreate &&
      !['manual_lock', 'session_invalidated', 'page_unload'].includes(reason)
    ) {
      return false;
    }
    cancelPendingCreate();
    runtime.pendingGenerate = '';
    runtime.generateTarget = '';
    scrubCreateForm(reason);
    closeDemoModal();
    refreshControls();
    return true;
  }

  function showCreateFieldError(
    id,
    text,
    fixedZh = '',
    fixedEn = '',
    i18nKey = '',
  ) {
    const error = byId(`${id}-err`);
    if (!error) return;
    setRuntimeText(error, text, fixedZh, fixedEn, i18nKey);
    error.classList.add('show');
    error.setAttribute('aria-hidden', 'false');
    const input = byId(id);
    if (input) {
      input.setAttribute('aria-describedby', `${id}-err`);
      input.setAttribute('aria-invalid', 'true');
    }
  }

  function showCreateFormError(
    text,
    fixedZh = '',
    fixedEn = '',
    i18nKey = '',
  ) {
    const error = byId('mf-save-err');
    if (!error) return;
    error.classList.remove('pending');
    error.style.removeProperty('color');
    error.setAttribute('role', 'status');
    error.setAttribute('aria-live', 'polite');
    error.setAttribute('aria-atomic', 'true');
    const visible = setRuntimeText(
      error,
      text,
      fixedZh,
      fixedEn,
      i18nKey,
    );
    error.classList.toggle('show', visible);
    error.setAttribute('aria-hidden', visible ? 'false' : 'true');
  }

  function openCreateRecordDialog(sourceLeaseId = '') {
    if (
      runtime.state !== 'UNLOCKED' ||
      !runtime.ready ||
      !runtime.editorLauncher ||
      runtime.editorInstanceId ||
      typeof sourceLeaseId !== 'string'
    ) {
      return;
    }
    const id = requestId();
    runtime.editorLauncher.openPasswordCreatorV1(
      id,
      sourceLeaseId,
      (ack) => {
        if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
          showErrorToast(ack && ack.errorCode);
          refreshControls();
          return;
        }
        if (ack.status === 'FOCUSED_EXISTING') {
          showFixedToast(
            '请先保存或取消当前编辑。',
            'Save or cancel the current edit first.',
            'info',
          );
          return;
        }
        if (
          ack.status !== 'OPENING' ||
          typeof ack.instanceId !== 'string' ||
          !ack.instanceId
        ) {
          showErrorToast('INTERNAL_FAILURE');
          return;
        }
        runtime.editorIntentId = id;
        runtime.editorInstanceId = ack.instanceId;
        runtime.editorTarget = {
          recordId: 0,
          revision: '',
          purpose: 'create',
        };
        refreshControls();
      },
    );
  }

  function updateEditTotpUi() {
    const hint = byId('mf-totp-hint');
    const remove = byId('mf-totp-remove');
    if (hint) {
      if (runtime.editTotpAction === 'CLEAR') {
        setRuntimeText(
          hint,
          '',
          '保存后将移除现有 TOTP；密钥不会显示在界面中。',
          'Saving will remove the existing TOTP. Its secret is never displayed.',
        );
      } else if (runtime.editHasTotp) {
        setRuntimeText(
          hint,
          '',
          '当前已启用；留空保留，输入新 Base32 密钥则替换。',
          'Currently enabled. Leave empty to keep it, or enter a new Base32 secret to replace it.',
        );
      } else {
        setRuntimeText(
          hint,
          '',
          '当前未启用；输入 Base32 密钥即可启用。',
          'Currently disabled. Enter a Base32 secret to enable it.',
        );
      }
    }
    if (remove instanceof HTMLButtonElement) {
      remove.hidden = !runtime.editHasTotp;
      if (runtime.editTotpAction === 'CLEAR') {
        setRuntimeText(remove, '', '撤销移除', 'Undo removal');
      } else {
        setRuntimeText(
          remove,
          '',
          '移除现有 TOTP',
          'Remove current TOTP',
        );
      }
    }
  }

  function updateEditRecoveryUi() {
    const actions = byId('mf-edit-actions');
    const reload = byId('mf-edit-reload');
    const retry = byId('mf-edit-retry');
    if (!actions) return;
    const canReload = Boolean(
      runtime.editConflict &&
      runtime.editReloadRevision
    );
    const canRetry = Boolean(
      !runtime.editConflict &&
      !runtime.editLeaseId &&
      !runtime.pendingEditOpen &&
      !runtime.pendingEditSave
    );
    actions.hidden = !canReload && !canRetry;
    if (reload instanceof HTMLButtonElement) {
      reload.hidden = !runtime.editConflict;
      reload.disabled = !canReload;
    }
    if (retry instanceof HTMLButtonElement) {
      retry.hidden = !canRetry;
    }
  }

  function setEditConflict() {
    runtime.editConflict = true;
    runtime.editReloadRevision = '';
    showCreateFormError(
      '',
      '记录已在别处发生变化。你的未提交内容仍保留；请加载最新内容后再编辑。',
      'The record changed elsewhere. Your unsaved input is preserved; load the latest version before editing again.',
    );
    updateEditRecoveryUi();
    resetVaultPagePosition();
    requestVaultPage();
  }

  function handleEditorOpenError(purpose, errorCode) {
    if (
      errorCode === 'SESSION_REQUIRED' ||
      errorCode === 'STALE_SESSION' ||
      errorCode === 'STALE_PAGE'
    ) {
      applyLocked('session_invalidated');
      return;
    }
    if (purpose === 'initial') {
      showErrorToast(errorCode);
      if (runtime.healthGuideEditTarget) {
        runtime.healthGuideEditTarget = null;
        runtime.healthEditRecordId = 0;
        pauseHealthGuidance();
        return;
      }
      if (runtime.healthSingleOrigin) {
        runtime.healthEditRecordId = 0;
        restoreHealthSingleOrigin();
        runtime.healthSingleOrigin = null;
        return;
      }
      if (
        errorCode === 'NOT_FOUND' ||
        errorCode === 'REVISION_CONFLICT'
      ) {
        resetVaultPagePosition();
        requestVaultPage();
      }
      return;
    }
    if (errorCode === 'NOT_FOUND') {
      closeEditRecordDialog('lease_released');
      showFixedToast(
        '记录已不存在，编辑器已关闭。',
        'The record no longer exists. The editor was closed.',
        'error',
      );
      resetVaultPagePosition();
      requestVaultPage();
      return;
    }
    if (errorCode === 'REVISION_CONFLICT') {
      setEditConflict();
      return;
    }
    showCreateFormError(errorText(errorCode));
    updateEditRecoveryUi();
    refreshControls();
  }

  function requestRecordEditor(
    record,
    purpose = 'initial',
    generateAfterOpen = false,
  ) {
    const recordId = Number(record && record.recordId);
    const revision = String(record && record.revision || '');
    const initial = purpose === 'initial';
    if (
      runtime.state !== 'UNLOCKED' ||
      !runtime.ready ||
      !runtime.editorLauncher ||
      !Number.isSafeInteger(recordId) ||
      recordId < 1 ||
      !isRevision(revision) ||
      !initial
    ) {
      return;
    }
    const id = requestId();
    runtime.editorLauncher.openPasswordEditorV1(
      id,
      recordId,
      revision,
      Boolean(generateAfterOpen),
      (ack) => {
        if (
          !ack ||
          ack.accepted !== true ||
          ack.errorCode !== 'OK'
        ) {
          handleEditorOpenError(purpose, ack && ack.errorCode);
          refreshControls();
          return;
        }
        if (ack.status === 'FOCUSED_EXISTING') {
          showFixedToast(
            '请先保存或取消当前编辑。',
            'Save or cancel the current edit first.',
            'info',
          );
          return;
        }
        if (
          ack.status !== 'OPENING' ||
          typeof ack.instanceId !== 'string' ||
          !ack.instanceId
        ) {
          handleEditorOpenError(purpose, 'INTERNAL_FAILURE');
          return;
        }
        runtime.editorIntentId = id;
        runtime.editorInstanceId = ack.instanceId;
        runtime.editorTarget = {recordId, revision, purpose};
        refreshControls();
      },
    );
  }

  function clearIndependentEditorState() {
    runtime.editorIntentId = '';
    runtime.editorInstanceId = '';
    runtime.editorTarget = null;
  }

  function onIndependentEditorDataChanged(
    pageEpoch,
    sessionEpoch,
    vaultRevision,
    noteRevision,
    healthRevision,
  ) {
    if (
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch ||
      !isRevision(vaultRevision) ||
      !isRevision(noteRevision) ||
      !isRevision(healthRevision)
    ) {
      return;
    }
    runtime.vaultRevision = vaultRevision;
    runtime.noteRevision = noteRevision;
    runtime.healthRevision = healthRevision;
    runtime.ratingVaultDirty = runtime.ratingHealthDirty = true;
    queueRatingRefresh();
  }

  function onIndependentEditorFinished(
    intentId,
    instanceId,
    outcome,
    recordId,
    revision,
  ) {
    if (
      intentId !== runtime.editorIntentId ||
      instanceId !== runtime.editorInstanceId ||
      !runtime.editorTarget ||
      runtime.editorTarget.recordId !== recordId
    ) {
      return;
    }
    const purpose = runtime.editorTarget.purpose;
    const kind = runtime.editorTarget.kind || 'PASSWORD';
    const guideTarget = runtime.healthGuideEditTarget;
    const healthEdit = runtime.healthEditRecordId === recordId;
    clearIndependentEditorState();
    runtime.healthEditRecordId = 0;
    if (kind === 'NOTE') {
      if (outcome === 'SAVED' && purpose === 'create') {
        resetNotePagePosition(); requestNotePage();
        showI18nToast('toast.note.dialogAdded', 'success');
      } else if (outcome === 'SAVED') {
        const item = runtime.noteItems.find((value) => value.noteId === recordId);
        if (item && isRevision(revision)) {
          item.revision = revision;
          clearSelectedNoteDetails();
          requestNoteDetails(item);
        } else {
          resetNotePagePosition(); requestNotePage();
        }
        showI18nToast('toast.note.saved', 'success');
      } else if (outcome === 'DELETED') {
        resetNotePagePosition(); requestNotePage(0, recordId);
        showI18nToast('toast.note.deleted.generic', 'success');
      }
      refreshControls();
      return;
    }
    if (outcome === 'SAVED') {
      clearSelectedDetailContent();
      if (purpose === 'create') {
        resetVaultPagePosition(true);
        requestVaultPage();
        showI18nToast('toast.pwd.added', 'success');
      } else if (
        guideTarget && runtime.healthGuide &&
        guideTarget.guidanceId === runtime.healthGuide.guidanceId &&
        guideTarget.recordId === recordId &&
        runtime.healthGuide.states[guideTarget.globalIndex] === 0 &&
        runtime.healthGuide.items[
          guideTarget.globalIndex - runtime.healthGuide.pageIndex * 100
        ]?.issueId === guideTarget.issueId
      ) {
        runtime.healthGuide.states[guideTarget.globalIndex] = 1;
        resetVaultPagePosition(true);
        requestVaultPage();
        runtime.healthGuideEditTarget = null;
        const localIndex = (
          guideTarget.globalIndex - runtime.healthGuide.pageIndex * 100
        );
        runtime.healthGuide.itemIndex = localIndex + 1;
        if (runtime.healthGuide.states.every((value) => value !== 0)) {
          finishHealthGuidance();
        } else {
          showHealthGuidanceProgress();
        }
      } else if (healthEdit && runtime.healthSingleOrigin) {
        resetVaultPagePosition(true);
        requestVaultPage();
        requestHealthOverview(runtime.healthSingleOrigin);
      } else {
        resetVaultPagePosition(true);
        requestVaultPage();
      }
      if (purpose !== 'create') {
        showI18nToast('toast.pwd.updated', 'success');
      }
    } else if (outcome === 'DISCARDED' || outcome === 'OPEN_FAILED') {
      if (guideTarget && runtime.healthGuide) {
        runtime.healthGuideEditTarget = null;
        pauseHealthGuidance();
      } else if (runtime.healthSingleOrigin) {
        restoreHealthSingleOrigin();
        runtime.healthSingleOrigin = null;
      }
    }
    refreshControls();
  }

  function reauthorizeOpenEditRecord() {
    if (
      !activeEditModal() ||
      runtime.editConflict ||
      runtime.pendingEditOpen ||
      runtime.pendingEditSave
    ) {
      updateEditRecoveryUi();
      return;
    }
    requestRecordEditor(
      {
        recordId: runtime.editRecordId,
        revision: runtime.editRevision,
      },
      'reauthorize',
      false,
    );
  }

  function settleSubmittedEditLease(preservePassword) {
    const leaseId = runtime.editSubmittedLeaseId;
    runtime.editSubmittedLeaseId = '';
    refreshEditorCopyAuthorization();
    detachEditorDomLease(
      leaseId,
      'lease_consumed',
      preservePassword,
    );
  }

  function handleEditWriteFailure(
    errorCode,
    errorArgumentIndex,
    retryAfterMs,
  ) {
    if (
      errorCode === 'SESSION_REQUIRED' ||
      errorCode === 'STALE_SESSION' ||
      errorCode === 'STALE_PAGE'
    ) {
      closeEditRecordDialog('session_invalidated');
      applyLocked('session_invalidated');
      return;
    }
    if (errorCode === 'NOT_FOUND') {
      closeEditRecordDialog('lease_released');
      showFixedToast(
        '记录已不存在，编辑器已关闭。',
        'The record no longer exists. The editor was closed.',
        'error',
      );
      resetVaultPagePosition();
      requestVaultPage();
      return;
    }
    if (errorCode === 'REVISION_CONFLICT') {
      setEditConflict();
      beginEditCooldown(retryAfterMs);
      return;
    }
    if (errorCode === 'PLATFORM_CONFLICT') {
      showCreateFieldError(
        'mf-platform',
        errorText('PLATFORM_CONFLICT'),
      );
      byId('mf-platform')?.focus({preventScroll: true});
    } else if (
      errorCode === 'INVALID_ARGUMENT' &&
      (errorArgumentIndex === 12 || errorArgumentIndex === 13)
    ) {
      showCreateFieldError(
        'mf-totp',
        '',
        'TOTP 密钥格式无效，请检查后重试。',
        'The TOTP secret is invalid. Check it and try again.',
      );
      byId('mf-totp')?.focus({preventScroll: true});
    } else {
      if (errorCode === 'DATABASE_IO_FAILED') {
        showCreateFormError(
          '',
          '',
          '',
          'dialog.pwd.error.save_failed',
        );
      } else {
        showCreateFormError(errorText(errorCode));
      }
    }
    beginEditCooldown(retryAfterMs);
    reauthorizeOpenEditRecord();
  }

  function onRecordUpdated(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    errorArgumentIndex,
    retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingEditSave ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch ||
      !activeEditModal()
    ) {
      scrubRecordWriteResult(result);
      settleSubmittedEditLease(false);
      return;
    }
    runtime.pendingEditSave = '';
    settleSubmittedEditLease(true);
    if (errorCode !== 'OK') {
      scrubRecordWriteResult(result);
      handleEditWriteFailure(
        errorCode,
        errorArgumentIndex,
        retryAfterMs,
      );
      refreshControls();
      return;
    }
    const item = normalizeRecordWriteItem(result && result.item);
    if (
      !item ||
      item.recordId !== runtime.editRecordId ||
      !isRevision(result.vaultRevision) ||
      !isRevision(result.healthRevision)
    ) {
      scrubRecordWriteResult(result);
      showCreateFormError(errorText('INTERNAL_FAILURE'));
      updateEditRecoveryUi();
      refreshControls();
      return;
    }
    const healthEdit = runtime.healthEditRecordId === item.recordId;
    const guideTarget = runtime.healthGuideEditTarget;
    const focusKeys = vaultRecordFocusKeys(item.recordId);
    const restoreVaultFocus = state.currentNav === 'vault' && !healthEdit && !guideTarget;
    scrubEditForm('save_complete');
    runtime.healthEditRecordId = 0;
    closeDemoModal();
    clearSelectedDetailContent();
    runtime.selectedRecordId = item.recordId;
    runtime.selectedRevision = item.revision;
    runtime.selectedDetails = null;
    runtime.vaultRevision = result.vaultRevision;
    showI18nToast('toast.pwd.updated', 'success');
    renderM4Vault(restoreVaultFocus ? focusKeys : null);
    if (
      guideTarget && runtime.healthGuide &&
      guideTarget.guidanceId === runtime.healthGuide.guidanceId &&
      guideTarget.recordId === item.recordId &&
      runtime.healthGuide.states[guideTarget.globalIndex] === 0 &&
      runtime.healthGuide.items[guideTarget.globalIndex - runtime.healthGuide.pageIndex * 100]?.issueId === guideTarget.issueId
    ) {
      runtime.healthGuide.states[guideTarget.globalIndex] = 1;
      runtime.healthGuideEditTarget = null;
      const localIndex = guideTarget.globalIndex - runtime.healthGuide.pageIndex * 100;
      runtime.healthGuide.itemIndex = localIndex + 1;
      if (runtime.healthGuide.states.every((value) => value !== 0)) {
        finishHealthGuidance();
      } else {
        showHealthGuidanceProgress();
      }
      refreshControls();
      return;
    }
    if (healthEdit) {
      requestHealthOverview(runtime.healthSingleOrigin);
      refreshControls();
      return;
    }
    resetVaultPagePosition(true);
    requestVaultPage();
    refreshControls();
  }

  return {
    clearCreateCooldown, clearEditCooldown, suppressBlockedRecordSaveMultiClick,
    releaseNativeSecretLease, detachEditorDomLease, cancelPendingEditOpen, scrubEditForm,
    closeEditRecordDialog, closeCreateRecordDialog, showCreateFormError, openCreateRecordDialog,
    updateEditTotpUi, updateEditRecoveryUi, requestRecordEditor, clearIndependentEditorState,
    onIndependentEditorDataChanged, onIndependentEditorFinished, onRecordUpdated,
  };
};
