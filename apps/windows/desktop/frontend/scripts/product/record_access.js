'use strict';

// 密码显示、复制、剪贴板状态和读取资格的释放。
const createProductRecordAccess = ({
  cancelFieldReads, runtime, appendStaticIcon, requestId, normalizedLongFields,
  recordFieldCharacterCount, recordFieldFits, showErrorToast, currentRecordForAction, isRevision,
  refreshControls, byId, setRuntimeText, showFixedToast, applyLocked, readRecordField,
  showCompositeI18nToast, clearSelectedDetails, renderM4Vault,
  resetVaultPagePosition, requestVaultPage,
}) => {
  function releaseActiveReveal(reason = 'manual_hide') {
    cancelFieldReads('reveal');
    const active = runtime.activeReveal;
    runtime.activeReveal = null;
    runtime.pendingReveal = '';
    runtime.revealTarget = null;
    if (!active) return;
    if (window.pdmSensitiveDom) {
      window.pdmSensitiveDom.clearLease(active.leaseId, reason);
    }
    if (active.textElement && active.textElement.isConnected) {
      active.textElement.textContent = (
        active.hasPassword ? '••••••••••••' : ''
      );
      active.textElement.removeAttribute('data-pdm-sensitive');
    }
    if (active.button && active.button.isConnected) {
      active.button.replaceChildren();
      appendStaticIcon(active.button, 'eye', 15);
      syncRecordRevealAccessibility(active.button, false);
    }
    if (
      runtime.bridge &&
      runtime.ready &&
      runtime.state === 'UNLOCKED' &&
      runtime.pageEpoch > 0 &&
      runtime.sessionEpoch > 0
    ) {
      const id = requestId();
      runtime.bridge.releaseSecretLeaseV1(
        id,
        runtime.pageEpoch,
        active.leaseId,
        () => {},
      );
    }
  }

  function syncRecordRevealAccessibility(button, visible) {
    if (!(button instanceof HTMLElement)) return;
    const label = t(visible ? 'common.password.hide' : 'common.password.show');
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', String(visible));
  }

  function resetClipboardState() {
    runtime.clipboardKind = 'NONE';
    runtime.clipboardMode = 'COUNTDOWN';
    runtime.clipboardRemaining = 0;
    runtime.clipboardOwned = false;
    renderClipboardState();
  }

  function normalizeSecretLease(result) {
    const longFields = normalizedLongFields(result?.longFields);
    if (
      !longFields || longFields.some((field) => field !== 'PASSWORD') ||
      !result ||
      typeof result.secretLeaseId !== 'string' ||
      !/^[A-Za-z0-9_-]{16,64}$/.test(result.secretLeaseId) ||
      typeof result.value !== 'string' ||
      recordFieldCharacterCount(result.value, 1024) > 1024 ||
      !recordFieldFits('PASSWORD', result.value) ||
      !Number.isSafeInteger(result.expiresInMs) ||
      result.expiresInMs < 1 ||
      result.expiresInMs > 30000
    ) {
      return null;
    }
    return {
      secretLeaseId: result.secretLeaseId,
      value: result.value,
      expiresInMs: result.expiresInMs,
      longFields,
    };
  }

  function normalizeClipboardResult(result, allowRetry = false) {
    if (
      !result ||
      !['NONE', 'ACCOUNT', 'PASSWORD', 'TOTP', 'GENERATED_PASSWORD', 'RECOVERY_CODE', 'NOTE_SELECTION'].includes(
        result.contentKind,
      ) ||
      typeof result.owned !== 'boolean' ||
      !['COUNTDOWN', 'MANUAL'].includes(result.mode) ||
      !Number.isSafeInteger(result.remainingSeconds) ||
      result.remainingSeconds < 0 ||
      result.remainingSeconds > 60 ||
      (
        !result.owned &&
        (
          result.contentKind !== 'NONE' ||
          result.remainingSeconds !== 0
        )
      ) ||
      (
        result.owned &&
        (
          result.contentKind === 'NONE' ||
          (
            result.mode === 'COUNTDOWN' &&
            result.remainingSeconds < 1 && !allowRetry
          ) ||
          (
            result.mode === 'MANUAL' &&
            result.remainingSeconds !== 0
          )
        )
      )
    ) {
      return null;
    }
    return {
      contentKind: result.contentKind,
      owned: result.owned,
      mode: result.mode,
      remainingSeconds: result.remainingSeconds,
    };
  }

  function releaseReturnedLease(result) {
    const leaseId = result && result.secretLeaseId;
    if (result && typeof result === 'object') {
      result.value = '';
    }
    if (
      typeof leaseId !== 'string' ||
      !/^[A-Za-z0-9_-]{16,64}$/.test(leaseId) ||
      !runtime.bridge ||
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

  function toggleRecordReveal(
    details,
    textElement,
    button,
    location,
  ) {
    const active = runtime.activeReveal;
    if (
      active &&
      active.recordId === details.recordId &&
      active.revision === details.revision &&
      active.location === location
    ) {
      releaseActiveReveal('manual_hide');
      return;
    }
    if (
      runtime.state !== 'UNLOCKED' ||
      !runtime.ready ||
      !runtime.bridge ||
      runtime.pendingReveal ||
      !textElement ||
      !textElement.isConnected ||
      runtime.selectedRecordId !== details.recordId ||
      runtime.selectedRevision !== details.revision
    ) {
      return;
    }
    releaseActiveReveal('navigation');
    const id = requestId();
    runtime.pendingReveal = id;
    runtime.revealTarget = {
      recordId: details.recordId,
      revision: details.revision,
      hasPassword: details.hasPassword,
      location,
      textElement,
      button,
    };
    runtime.bridge.revealRecordPasswordV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      details.recordId,
      details.revision,
      (ack) => {
        if (
          !ack ||
          ack.accepted !== true ||
          ack.errorCode !== 'OK'
        ) {
          runtime.pendingReveal = '';
          runtime.revealTarget = null;
          showErrorToast(ack && ack.errorCode);
        }
      },
    );
  }

  function copyRecordField(record, contentKind) {
    record = currentRecordForAction(record);
    const pendingField = (
      contentKind === 'ACCOUNT'
        ? 'pendingAccountCopy'
        : 'pendingPasswordCopy'
    );
    if (
      runtime.state !== 'UNLOCKED' ||
      !runtime.ready ||
      !runtime.bridge ||
      runtime[pendingField] ||
      !Number.isSafeInteger(record.recordId) ||
      !isRevision(record.revision)
    ) {
      return;
    }
    const id = requestId();
    runtime[pendingField] = id;
    const method = (
      contentKind === 'ACCOUNT'
        ? runtime.bridge.copyRecordAccountV1
        : runtime.bridge.copyRecordPasswordV1
    );
    method.call(
      runtime.bridge,
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      record.recordId,
      record.revision,
      (ack) => {
        if (
          !ack ||
          ack.accepted !== true ||
          ack.errorCode !== 'OK'
        ) {
          runtime[pendingField] = '';
          showErrorToast(ack && ack.errorCode);
        }
      },
    );
  }

  function clearClipboardOwned() {
    if (
      !runtime.ready ||
      !runtime.bridge ||
      runtime.pendingClipboardClear ||
      !runtime.clipboardOwned
    ) {
      return;
    }
    const id = requestId();
    runtime.pendingClipboardClear = id;
    refreshControls();
    runtime.bridge.clearClipboardV1(
      id,
      runtime.pageEpoch,
      (ack) => {
        if (
          !ack ||
          ack.accepted !== true ||
          ack.errorCode !== 'OK'
        ) {
          runtime.pendingClipboardClear = '';
          showErrorToast(ack && ack.errorCode);
          refreshControls();
        }
      },
    );
  }

  function renderClipboardState() {
    const status = byId('clipboard-status');
    if (!status) return;
    status.replaceChildren();
    if (!runtime.clipboardOwned) {
      const ready = document.createElement('span');
      ready.dataset.i18n = 'status.clipboard.ready';
      ready.textContent = t('status.clipboard.ready');
      status.append(ready);
      return;
    }
    const value = document.createElement('span');
    if (runtime.clipboardMode === 'COUNTDOWN') {
      value.className = (
        `clipboard-countdown ${
          runtime.clipboardRemaining <= 5 ? 'danger' : ''
        }`
      ).trim();
      if (runtime.clipboardRemaining === 0) {
        setRuntimeText(value, '', '剪贴板清空失败，正在重试', 'Retrying clipboard clear');
      } else {
        value.textContent = t('status.clipboard.countdown').replace(
          '{n}',
          String(runtime.clipboardRemaining),
        );
      }
    } else {
      setRuntimeText(
        value,
        '',
        '剪贴板: 等待手动清空',
        'Clipboard: waiting for manual clear',
      );
    }
    const clear = document.createElement('button');
    clear.className = 'clear-clip-btn';
    clear.type = 'button';
    clear.dataset.pdmM4VaultAction = 'true';
    clear.textContent = t('status.clipboard.clearNow');
    clear.addEventListener('click', clearClipboardOwned);
    status.append(value, clear);
  }

  function handleRecordActionError(errorCode) {
    if (
      errorCode === 'NOT_FOUND' ||
      errorCode === 'REVISION_CONFLICT'
    ) {
      clearSelectedDetails();
      renderM4Vault();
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
    if (
      errorCode === 'SESSION_REQUIRED' ||
      errorCode === 'STALE_SESSION' ||
      errorCode === 'STALE_PAGE'
    ) {
      applyLocked('session_invalidated');
      return;
    }
    showErrorToast(errorCode);
  }

  function onRecordPasswordRevealed(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingReveal ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch
    ) {
      releaseReturnedLease(result);
      return;
    }
    const target = runtime.revealTarget;
    runtime.pendingReveal = '';
    runtime.revealTarget = null;
    if (errorCode !== 'OK') {
      releaseReturnedLease(result);
      handleRecordActionError(errorCode);
      return;
    }
    const lease = normalizeSecretLease(result);
    if (result && typeof result === 'object') {
      result.value = '';
    }
    if (!lease) {
      releaseReturnedLease(result);
      handleRecordActionError('INTERNAL_FAILURE');
      return;
    }
    const targetIsCurrent = (
      target &&
      runtime.state === 'UNLOCKED' &&
      runtime.ready &&
      runtime.selectedRecordId === target.recordId &&
      runtime.selectedRevision === target.revision &&
      target.textElement &&
      target.textElement.isConnected &&
      target.button &&
      target.button.isConnected &&
      (lease.value !== '' || lease.longFields.includes('PASSWORD')) === target.hasPassword
    );
    if (!targetIsCurrent) {
      releaseReturnedLease(result);
      lease.value = '';
      return;
    }
    if (lease.longFields.includes('PASSWORD')) {
      window.pdmSensitiveDom.bindLease(lease.secretLeaseId, 'REVEAL', lease.expiresInMs, [target.textElement], false);
      target.button.replaceChildren();
      appendStaticIcon(target.button, 'eye-closed', 15);
      syncRecordRevealAccessibility(target.button, true);
      runtime.activeReveal = {
        leaseId: lease.secretLeaseId, recordId: target.recordId, revision: target.revision,
        location: target.location, hasPassword: true, textElement: target.textElement, button: target.button,
      };
      readRecordField(target, 'PASSWORD', target.textElement, 'reveal', lease.secretLeaseId).then((success) => {
        if (!success && runtime.activeReveal?.leaseId === lease.secretLeaseId) releaseActiveReveal('manual_hide');
      });
      lease.value = '';
      return;
    }
    if (lease.value === '') {
      releaseReturnedLease(result);
      target.textElement.textContent = '';
      lease.value = '';
      return;
    }
    try {
      window.pdmSensitiveDom.bindLease(
        lease.secretLeaseId,
        'REVEAL',
        lease.expiresInMs,
        [target.textElement],
        false,
      );
      target.textElement.textContent = lease.value;
      target.button.replaceChildren();
      appendStaticIcon(target.button, 'eye-closed', 15);
      syncRecordRevealAccessibility(target.button, true);
      runtime.activeReveal = {
        leaseId: lease.secretLeaseId,
        recordId: target.recordId,
        revision: target.revision,
        location: target.location,
        hasPassword: target.hasPassword,
        textElement: target.textElement,
        button: target.button,
      };
    } catch (_error) {
      if (window.pdmSensitiveDom) {
        window.pdmSensitiveDom.clearLease(
          lease.secretLeaseId,
          'manual_hide',
        );
      }
      releaseReturnedLease(result);
      target.textElement.textContent = (
        target.hasPassword ? '••••••••••••' : ''
      );
      handleRecordActionError('INTERNAL_FAILURE');
    } finally {
      lease.value = '';
    }
  }

  function onRecordCopied(
    pendingField,
    expectedKind,
    labelKey,
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    result,
  ) {
    if (
      request !== runtime[pendingField] ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch
    ) {
      return;
    }
    runtime[pendingField] = '';
    if (errorCode !== 'OK') {
      if (errorCode === 'EMPTY_FIELD') {
        showFixedToast(
          expectedKind === 'ACCOUNT' ? '账号为空，未复制。' : '密码为空，未复制。',
          expectedKind === 'ACCOUNT'
            ? 'The account is empty and was not copied.'
            : 'The password is empty and was not copied.',
          'info',
        );
        return;
      }
      handleRecordActionError(errorCode);
      return;
    }
    const clipboard = normalizeClipboardResult(result);
    if (
      !clipboard ||
      !clipboard.owned ||
      clipboard.contentKind !== expectedKind
    ) {
      handleRecordActionError('INTERNAL_FAILURE');
      return;
    }
    showCompositeI18nToast(
      labelKey,
      '',
      'toast.copied.suffix',
      'success',
    );
  }

  function onClipboardCleared(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingClipboardClear ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== 0
    ) {
      return;
    }
    runtime.pendingClipboardClear = '';
    if (errorCode !== 'OK') {
      handleRecordActionError(errorCode);
      refreshControls();
      return;
    }
    const clipboard = normalizeClipboardResult(result);
    if (
      !clipboard ||
      clipboard.owned ||
      clipboard.contentKind !== 'NONE'
    ) {
      handleRecordActionError('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    runtime.clipboardKind = clipboard.contentKind;
    runtime.clipboardMode = clipboard.mode;
    runtime.clipboardRemaining = clipboard.remainingSeconds;
    runtime.clipboardOwned = clipboard.owned;
    renderClipboardState();
    showFixedToast('本次复制的内容已不在剪贴板中', 'The copied text is no longer on the clipboard.');
    refreshControls();
  }

  function onRecordAccountCopied(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    onRecordCopied(
      'pendingAccountCopy',
      'ACCOUNT',
      'vault.detail.account',
      request,
      pageEpoch,
      sessionEpoch,
      errorCode,
      result,
    );
  }

  function onRecordPasswordCopied(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    onRecordCopied(
      'pendingPasswordCopy',
      'PASSWORD',
      'vault.detail.password',
      request,
      pageEpoch,
      sessionEpoch,
      errorCode,
      result,
    );
  }

  function onClipboardStateChanged(
    pageEpoch,
    sessionEpoch,
    contentKind,
    mode,
    remainingSeconds,
    owned,
  ) {
    const sessionClipboard = (
      runtime.state === 'UNLOCKED' &&
      sessionEpoch === runtime.sessionEpoch
    );
    const generatedClipboard = (
      runtime.ready &&
      sessionEpoch === 0 &&
      ['PASSWORD', 'NONE'].includes(contentKind)
    );
    if (pageEpoch !== runtime.pageEpoch || (!sessionClipboard && !generatedClipboard)) {
      return;
    }
    // 到期时系统可能正忙。只允许状态通知携带待重试的 0 秒，复制回执仍须有有效期限。
    const clipboard = normalizeClipboardResult({
      contentKind,
      owned,
      mode,
      remainingSeconds,
    }, true);
    if (!clipboard) {
      if (sessionClipboard) applyLocked('session_invalidated');
      return;
    }
    runtime.clipboardKind = clipboard.contentKind;
    runtime.clipboardMode = clipboard.mode;
    runtime.clipboardRemaining = clipboard.remainingSeconds;
    runtime.clipboardOwned = clipboard.owned;
    renderClipboardState();
    refreshControls();
  }

  return {
    releaseActiveReveal, syncRecordRevealAccessibility, resetClipboardState, normalizeSecretLease,
    normalizeClipboardResult, releaseReturnedLease, toggleRecordReveal, copyRecordField,
    renderClipboardState, handleRecordActionError, onRecordPasswordRevealed, onRecordCopied,
    onClipboardCleared, onRecordAccountCopied, onRecordPasswordCopied, onClipboardStateChanged,
  };
};
