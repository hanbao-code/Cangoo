'use strict';

// 收藏、删除确认与提交结果。
const createProductRecordActions = ({
  byId, setRuntimeText, runtime, closeDemoModal, refreshControls, activeCreateModal,
  activeEditModal, isRevision, openDemoModal, showErrorToast, recordFieldCharacterCount,
  requestId, errorText, applyLocked, showFixedToast, resetVaultPagePosition, requestVaultPage,
  vaultDeleteFocusKeys, clearSelectedDetails, showCompositeI18nToast, currentRecordForAction,
  scrubRecordWriteResult, handleRecordActionError, normalizeRecordWriteItem,
  clearSelectedDetailContent, renderM4Vault,
}) => {
  function activeDeleteModal() {
    const overlay = byId('active-modal');
    if (
      !overlay ||
      overlay.dataset.pdmM4Delete !== 'true' ||
      !overlay.querySelector('#m4-delete-confirm')
    ) {
      return null;
    }
    return overlay;
  }

  function showDeleteError(
    text,
    fixedZh = '',
    fixedEn = '',
    i18nKey = '',
  ) {
    const error = byId('m4-delete-error');
    if (!error) return;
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

  function clearDeleteRecordState() {
    runtime.pendingDeletePrepare = '';
    runtime.pendingDeleteCommit = '';
    runtime.deleteModalActive = false;
    runtime.deleteRecordId = 0;
    runtime.deleteRevision = '';
    runtime.deleteLabel = '';
  }

  function closeDeleteRecordDialog(
    reason = 'modal_close',
    force = false,
  ) {
    void reason;
    if (
      !force &&
      (runtime.pendingDeletePrepare || runtime.pendingDeleteCommit)
    ) {
      return;
    }
    clearDeleteRecordState();
    closeDemoModal();
    refreshControls();
  }

  function openDeleteRecordDialog(details) {
    if (
      runtime.state !== 'UNLOCKED' ||
      !runtime.ready ||
      !runtime.bridge ||
      activeCreateModal() ||
      activeEditModal() ||
      activeDeleteModal() ||
      runtime.pendingDeletePrepare ||
      runtime.pendingDeleteCommit ||
      !details ||
      !Number.isSafeInteger(details.recordId) ||
      !isRevision(details.revision) ||
      typeof details.platform !== 'string' ||
      details.platform.length < 1
    ) {
      return;
    }
    const html = `
      <div class="modal-header">
        <div class="modal-title">${t('dialog.delete.title')}</div>
        <button class="modal-close" data-pdm-onclick="closeModal()">✕</button>
      </div>
      <div class="modal-body">
        <div class="delete-confirm-icon">${svgIcon('warning', 32)}</div>
        <div class="delete-confirm-text" id="m4-delete-text"></div>
        <div class="delete-confirm-desc" id="m4-delete-desc">${t('dialog.delete.desc')}</div>
        <div class="modal-form-error" id="m4-delete-error"
             aria-hidden="true"></div>
      </div>
      <div class="modal-footer">
        <div class="modal-footer-right">
          <button class="btn btn-sm delete-cancel"
                  data-pdm-onclick="closeModal()">
            ${t('dialog.button.cancel')}
          </button>
          <button class="btn btn-danger btn-sm" id="m4-delete-confirm"
                  data-pdm-onclick="confirmDeleteRecord(${details.recordId})">
            ${t('dialog.button.delete')}
          </button>
        </div>
      </div>
    `;
    const overlay = openDemoModal(
      html,
      {
        closeOnBackdrop: false,
        initialFocusSelector: '.delete-cancel',
      },
    );
    if (!overlay) {
      showErrorToast('INTERNAL_FAILURE');
      return;
    }
    overlay.dataset.pdmM4Delete = 'true';
    overlay.querySelector('.modal')?.setAttribute(
      'aria-describedby',
      'm4-delete-text m4-delete-desc',
    );
    const text = byId('m4-delete-text');
    if (text) {
      text.textContent = t('dialog.delete.confirm').replace(
        '{platform}',
        details.platform,
      );
    }
    runtime.deleteModalActive = true;
    runtime.deleteRecordId = details.recordId;
    runtime.deleteRevision = details.revision;
    runtime.deleteLabel = details.platform;
    refreshControls();
  }

  function normalizeDeleteChallenge(result) {
    if (
      !result ||
      typeof result.deleteTicket !== 'string' ||
      !/^[A-Za-z0-9_-]{16,64}$/.test(result.deleteTicket) ||
      typeof result.entityLabel !== 'string' ||
      result.entityLabel.includes('\0') ||
      recordFieldCharacterCount(result.entityLabel, 256) < 1 ||
      recordFieldCharacterCount(result.entityLabel, 256) > 256 ||
      new TextEncoder().encode(result.entityLabel).length > 1024 ||
      !Number.isSafeInteger(result.expiresInMs) ||
      result.expiresInMs < 1 ||
      result.expiresInMs > 60000
    ) {
      return null;
    }
    return {
      deleteTicket: result.deleteTicket,
      entityLabel: result.entityLabel,
    };
  }

  function submitDeleteRecord() {
    if (
      !activeDeleteModal() ||
      runtime.state !== 'UNLOCKED' ||
      !runtime.ready ||
      !runtime.bridge ||
      runtime.pendingDeletePrepare ||
      runtime.pendingDeleteCommit ||
      !Number.isSafeInteger(runtime.deleteRecordId) ||
      !isRevision(runtime.deleteRevision)
    ) {
      return;
    }
    showDeleteError('');
    const id = requestId();
    runtime.pendingDeletePrepare = id;
    refreshControls();
    runtime.bridge.prepareDeleteRecordV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      runtime.deleteRecordId,
      runtime.deleteRevision,
      (ack) => {
        if (
          runtime.pendingDeletePrepare === id &&
          (
            !ack ||
            ack.accepted !== true ||
            ack.errorCode !== 'OK'
          )
        ) {
          runtime.pendingDeletePrepare = '';
          showDeleteError(errorText(ack && ack.errorCode));
          refreshControls();
        }
      },
    );
  }

  function onDeletePrepared(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingDeletePrepare ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch ||
      !activeDeleteModal()
    ) {
      if (result && typeof result === 'object') {
        result.deleteTicket = '';
      }
      return;
    }
    runtime.pendingDeletePrepare = '';
    if (errorCode !== 'OK') {
      if (
        errorCode === 'SESSION_REQUIRED' ||
        errorCode === 'STALE_SESSION' ||
        errorCode === 'STALE_PAGE'
      ) {
        closeDeleteRecordDialog('session_invalidated', true);
        applyLocked('session_invalidated');
        return;
      }
      if (
        errorCode === 'NOT_FOUND' ||
        errorCode === 'REVISION_CONFLICT'
      ) {
        closeDeleteRecordDialog('record_changed');
        if (errorCode === 'NOT_FOUND') {
          showFixedToast(
            '记录已不存在，列表将自动刷新。',
            'The record no longer exists. The list will refresh.',
            'error',
          );
        } else {
          showErrorToast(errorCode);
        }
        resetVaultPagePosition();
        requestVaultPage();
        return;
      }
      showDeleteError(errorText(errorCode));
      refreshControls();
      return;
    }
    const challenge = normalizeDeleteChallenge(result);
    if (result && typeof result === 'object') {
      result.deleteTicket = '';
    }
    if (!challenge) {
      showDeleteError(errorText('INTERNAL_FAILURE'));
      refreshControls();
      return;
    }
    runtime.deleteLabel = challenge.entityLabel;
    const id = requestId();
    runtime.pendingDeleteCommit = id;
    refreshControls();
    runtime.bridge.deleteRecordV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      challenge.deleteTicket,
      (ack) => {
        challenge.deleteTicket = '';
        if (
          runtime.pendingDeleteCommit === id &&
          (
            !ack ||
            ack.accepted !== true ||
            ack.errorCode !== 'OK'
          )
        ) {
          runtime.pendingDeleteCommit = '';
          showDeleteError(errorText(ack && ack.errorCode));
          refreshControls();
        }
      },
    );
  }

  function onRecordDeleted(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingDeleteCommit ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch ||
      !activeDeleteModal()
    ) {
      return;
    }
    runtime.pendingDeleteCommit = '';
    if (errorCode !== 'OK') {
      if (
        errorCode === 'SESSION_REQUIRED' ||
        errorCode === 'STALE_SESSION' ||
        errorCode === 'STALE_PAGE'
      ) {
        closeDeleteRecordDialog('session_invalidated', true);
        applyLocked('session_invalidated');
        return;
      }
      if (
        errorCode === 'NOT_FOUND' ||
        errorCode === 'REVISION_CONFLICT'
      ) {
        closeDeleteRecordDialog('record_changed');
        if (errorCode === 'NOT_FOUND') {
          showFixedToast(
            '记录已不存在，列表将自动刷新。',
            'The record no longer exists. The list will refresh.',
            'error',
          );
        } else {
          showErrorToast(errorCode);
        }
        resetVaultPagePosition();
        requestVaultPage();
        return;
      }
      showDeleteError(errorText(errorCode));
      refreshControls();
      return;
    }
    const validResult = Boolean(
      result &&
      result.deletedId === runtime.deleteRecordId &&
      isRevision(result.dataRevision) &&
      isRevision(result.healthRevision)
    );
    if (!validResult) {
      closeDeleteRecordDialog('invalid_completion');
      showErrorToast('INTERNAL_FAILURE');
      resetVaultPagePosition();
      requestVaultPage();
      return;
    }
    const focusKeys = vaultDeleteFocusKeys(runtime.deleteRecordId);
    const label = runtime.deleteLabel;
    closeDeleteRecordDialog('delete_complete');
    clearSelectedDetails();
    showCompositeI18nToast(
      'toast.deleted.prefix',
      label,
      '',
      'success',
    );
    resetVaultPagePosition();
    requestVaultPage();
    window.pdmFocusVisibility?.restore(null, focusKeys);
  }

  function requestRecordFavorite(record, favorite) {
    record = currentRecordForAction(record);
    if (
      !record ||
      !Number.isSafeInteger(record.recordId) ||
      !isRevision(record.revision) ||
      typeof favorite !== 'boolean' ||
      runtime.state !== 'UNLOCKED' ||
      !runtime.ready ||
      !runtime.bridge ||
      runtime.pendingFavorite
    ) {
      return;
    }
    const id = requestId();
    runtime.pendingFavorite = id;
    runtime.pendingFavoriteRecordId = record.recordId;
    refreshControls();
    runtime.bridge.setRecordFavoriteV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      record.recordId,
      record.revision,
      favorite,
      (ack) => {
        if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
          if (runtime.pendingFavorite === id) {
            runtime.pendingFavorite = '';
            showErrorToast(ack && ack.errorCode);
            refreshControls();
          }
        }
      },
    );
  }

  function onRecordFavoriteSet(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingFavorite ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch
    ) {
      scrubRecordWriteResult(result);
      return;
    }
    const expectedRecordId = runtime.pendingFavoriteRecordId;
    runtime.pendingFavorite = '';
    runtime.pendingFavoriteRecordId = 0;
    if (errorCode !== 'OK') {
      scrubRecordWriteResult(result);
      handleRecordActionError(errorCode);
      refreshControls();
      return;
    }
    const item = normalizeRecordWriteItem(result && result.item);
    if (
      !item || item.recordId !== expectedRecordId ||
      !isRevision(result.vaultRevision) ||
      !isRevision(result.healthRevision)
    ) {
      scrubRecordWriteResult(result);
      showErrorToast('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    runtime.vaultRevision = result.vaultRevision;
    if (runtime.selectedRecordId === item.recordId) {
      clearSelectedDetailContent();
      runtime.selectedRevision = item.revision;
      if (runtime.vaultFilter === 'FAVORITE' && !item.favorite) {
        clearSelectedDetails();
      }
      renderM4Vault();
    }
    resetVaultPagePosition(true);
    requestVaultPage();
    showFixedToast(
      item.favorite ? '已收藏' : '已取消收藏',
      item.favorite ? 'Added to favorites' : 'Removed from favorites',
      'success',
    );
    refreshControls();
  }

  return {
    activeDeleteModal, clearDeleteRecordState, closeDeleteRecordDialog, openDeleteRecordDialog,
    normalizeDeleteChallenge, submitDeleteRecord, onDeletePrepared, onRecordDeleted,
    requestRecordFavorite, onRecordFavoriteSet,
  };
};
