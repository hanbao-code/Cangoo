'use strict';

// 修改主密码的表单、请求和进度。全局锁定与完成结算由主窗口统一处理。
const createProductChangeKey = ({
  runtime, refreshControls, byId, setRuntimeText, setRuntimeI18nText, activeChangeKeyModal,
  releaseGeneratedLease, closeDemoModal, renderDemoChangeKeyDialog, failClosed,
  cancelPendingGeneratedPassword, requestId, showFixedToast, clearRuntimeToasts, errorText,
}) => {
  const local = {
    changeKeyCooldownTimer: 0,
    changeKeyBusyRevealTimer: 0,
  };

  function clearChangeKeyCooldown() {
    if (local.changeKeyCooldownTimer) {
      window.clearTimeout(local.changeKeyCooldownTimer);
      local.changeKeyCooldownTimer = 0;
    }
    runtime.changeKeyCooldownUntil = 0;
  }

  function beginChangeKeyCooldown(retryAfterMs) {
    clearChangeKeyCooldown();
    if (!Number.isSafeInteger(retryAfterMs) || retryAfterMs <= 0) {
      refreshControls();
      return;
    }
    const bounded = Math.min(86400000, retryAfterMs);
    runtime.changeKeyCooldownUntil = Date.now() + bounded;
    local.changeKeyCooldownTimer = window.setTimeout(() => {
      local.changeKeyCooldownTimer = 0;
      runtime.changeKeyCooldownUntil = 0;
      refreshControls();
    }, bounded);
    refreshControls();
  }

  function showChangeKeyCurrentError(
    text,
    fixedZh = '',
    fixedEn = '',
    i18nKey = '',
  ) {
    const error = byId('kf-current-err');
    if (!error) return;
    const visible = setRuntimeText(
      error,
      text,
      fixedZh,
      fixedEn,
      i18nKey,
    );
    error.classList.toggle('show', visible);
    error.setAttribute('aria-hidden', visible ? 'false' : 'true');
    const input = byId('kf-current');
    if (input) {
      input.setAttribute('aria-describedby', 'kf-current-err');
      input.setAttribute('aria-invalid', visible ? 'true' : 'false');
    }
  }

  function showChangeKeyFormError(
    text,
    fixedZh = '',
    fixedEn = '',
    i18nKey = '',
  ) {
    const error = byId('kf-form-error');
    if (!error) return;
    runtime.changeKeyBusyVisible = false;
    error.classList.remove('pending');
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

  function clearChangeKeyBusyPresentation() {
    if (local.changeKeyBusyRevealTimer) {
      window.clearTimeout(local.changeKeyBusyRevealTimer);
      local.changeKeyBusyRevealTimer = 0;
    }
    runtime.changeKeyBusyVisible = false;
    const status = byId('kf-form-error');
    if (!status || !status.classList.contains('pending')) return;
    setRuntimeText(status, '');
    status.classList.remove('show', 'pending');
    status.setAttribute('aria-hidden', 'true');
  }

  function resetChangeKeyProgress() {
    clearChangeKeyBusyPresentation();
    runtime.changeKeyProgressPhase = '';
    const button = byId('kf-confirm-btn');
    if (button) {
      setRuntimeI18nText(button, 'dialog.button.confirm');
      button.removeAttribute('title');
      button.setAttribute('aria-busy', 'false');
    }
  }

  function scrubChangeKeyForm(reason) {
    const modal = activeChangeKeyModal();
    releaseGeneratedLease('form', reason);
    clearChangeKeyCooldown();
    resetChangeKeyProgress();
    if (modal) {
      for (const id of ['kf-current', 'kf-new', 'kf-confirm']) {
        const input = byId(id);
        if (input instanceof HTMLInputElement) {
          input.value = '';
          input.defaultValue = '';
          input.type = 'password';
          input.removeAttribute('data-pdm-sensitive');
        }
      }
      showChangeKeyCurrentError('');
      showChangeKeyFormError('');
    }
    runtime.pendingChangeKey = '';
    runtime.changeKeyModalActive = false;
  }

  function closeChangeKeyDialog(reason = 'modal_close', force = false) {
    if (!force && runtime.pendingChangeKey) return;
    runtime.pendingGenerate = '';
    runtime.generateTarget = '';
    scrubChangeKeyForm(reason);
    closeDemoModal();
    refreshControls();
  }

  function openChangeKeyDialog() {
    if (
      runtime.state !== 'UNLOCKED' ||
      !runtime.ready ||
      runtime.pendingChangeKey ||
      activeChangeKeyModal()
    ) {
      return;
    }
    runtime.changeKeyTerminalReason = '';
    renderDemoChangeKeyDialog();
    const modal = byId('active-modal');
    const current = byId('kf-current');
    const next = byId('kf-new');
    const confirm = byId('kf-confirm');
    if (
      !modal ||
      !(current instanceof HTMLInputElement) ||
      !(next instanceof HTMLInputElement) ||
      !(confirm instanceof HTMLInputElement)
    ) {
      closeDemoModal();
      failClosed();
      return;
    }
    modal.dataset.pdmM4ChangeKey = 'true';
    runtime.changeKeyModalActive = true;
    for (const input of [current, next, confirm]) {
      input.dataset.pdmSensitive = 'true';
    }
    current.addEventListener('input', () => {
      showChangeKeyCurrentError('');
      showChangeKeyFormError('');
    });
    next.addEventListener('input', () => {
      cancelPendingGeneratedPassword('change-key');
      if (
        runtime.formGeneratedLeaseId &&
        runtime.formGeneratedElement === next
      ) {
        releaseGeneratedLease('form', 'lease_released', true);
      }
      showChangeKeyFormError('');
      checkDbPasswordMatch();
      refreshControls();
    });
    confirm.addEventListener('input', () => {
      showChangeKeyFormError('');
      checkDbPasswordMatch();
      refreshControls();
    });
    showChangeKeyCurrentError('');
    showChangeKeyFormError('');
    resetChangeKeyProgress();
    checkDbPasswordMatch();
    refreshControls();
  }

  function submitChangeKey() {
    const modal = activeChangeKeyModal();
    const currentInput = byId('kf-current');
    const newInput = byId('kf-new');
    const confirmInput = byId('kf-confirm');
    if (
      !modal ||
      !runtime.bridge ||
      runtime.state !== 'UNLOCKED' ||
      runtime.sessionEpoch <= 0 ||
      runtime.pendingChangeKey ||
      (runtime.pendingGenerate && runtime.generateTarget === 'change-key') ||
      runtime.changeKeyCooldownUntil > Date.now() ||
      !(currentInput instanceof HTMLInputElement) ||
      !(newInput instanceof HTMLInputElement) ||
      !(confirmInput instanceof HTMLInputElement)
    ) {
      return;
    }
    if (newInput.value !== confirmInput.value) {
      showChangeKeyFormError(
        '',
        '两次输入的新密码不一致。',
        'The new passwords do not match.',
      );
      confirmInput.focus({preventScroll: true});
      return;
    }
    showChangeKeyCurrentError('');
    showChangeKeyFormError('');
    let currentPassword = currentInput.value;
    let newPassword = newInput.value;
    let confirmPassword = confirmInput.value;
    const id = requestId();
    runtime.pendingChangeKey = id;
    runtime.changeKeyProgressPhase = 'QUEUED';
    // The modal stays visually unchanged; the ongoing operation is
    // announced only through the small centered toast.  applyLocked
    // clears runtime toasts exactly at the terminal transition.
    showFixedToast('正在修改…', 'Changing…');
    byId('kf-confirm-btn')?.setAttribute('aria-busy', 'true');
    refreshControls();
    runtime.bridge.changeDatabasePasswordV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      currentPassword,
      newPassword,
      confirmPassword,
      (ack) => {
        if (
          !ack ||
          ack.accepted !== true ||
          ack.errorCode !== 'OK'
        ) {
          if (runtime.pendingChangeKey === id) {
            runtime.pendingChangeKey = '';
            clearRuntimeToasts();
            resetChangeKeyProgress();
            showChangeKeyFormError(errorText(ack && ack.errorCode));
            refreshControls();
          }
        }
      },
    );
    currentPassword = '';
    newPassword = '';
    confirmPassword = '';
  }

  function onRequestProgress(
    pageEpoch,
    sessionEpoch,
    request,
    phase,
    completed,
    total,
  ) {
    if (
      request !== runtime.pendingChangeKey ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch ||
      ![
        'QUEUED', 'DERIVING_KEY', 'READING', 'VALIDATING',
        'ENCRYPTING', 'WRITING', 'COMMITTING', 'RESTORING',
        'FINALIZING',
      ].includes(phase) ||
      !Number.isSafeInteger(completed) ||
      !Number.isSafeInteger(total) ||
      completed < 0 ||
      total < 0 ||
      completed > total
    ) {
      return;
    }
    runtime.changeKeyProgressPhase = phase;
    const button = byId('kf-confirm-btn');
    if (button) {
      button.setAttribute('aria-busy', 'true');
    }
  }

  return {
    clearChangeKeyCooldown, beginChangeKeyCooldown, showChangeKeyCurrentError,
    showChangeKeyFormError, resetChangeKeyProgress, scrubChangeKeyForm, closeChangeKeyDialog,
    openChangeKeyDialog, submitChangeKey, onRequestProgress,
  };
};
