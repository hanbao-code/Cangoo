'use strict';

// 密码生成、生成值的使用与强度检查。
const createProductTools = ({
  runtime, requestId, byId, refreshControls, switchDemoTool, activeChangeKeyModal,
  activeCreateModal, activeEditModal, showI18nToast, errorText, showCreateFormError,
  showErrorToast, cancelFieldReads, detachEditorDomLease, openCreateRecordDialog,
  normalizeClipboardResult, renderClipboardState, showCompositeI18nToast, showFixedToast,
  hasExactKeys, releaseNativeSecretLease, recordFieldCharacterCount, recordFieldFits,
  generatorPolicyKey, clearPendingGeneratorDefaults, projectGeneratorPolicy, showSettingsFailure,
  showChangeKeyFormError,
}) => {
  const local = {
    strengthInputVersion: 0,
  };

  function generatedSlot(slot) {
    return slot === 'tool'
      ? ['toolGeneratedLeaseId', 'toolGeneratedElement']
      : ['formGeneratedLeaseId', 'formGeneratedElement'];
  }

  function releaseGeneratedLease(
    slot,
    reason = 'lease_released',
    preserveElementValue = false,
  ) {
    const [leaseField, elementField] = generatedSlot(slot);
    const leaseId = runtime[leaseField];
    const element = runtime[elementField];
    let preservedValue = '';
    let preservedType = '';
    let preservedSelection = null;
    if (
      preserveElementValue &&
      (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement
      )
    ) {
      preservedValue = element.value;
      if (element instanceof HTMLInputElement) {
        preservedType = element.type;
        preservedSelection = [element.selectionStart, element.selectionEnd, element.selectionDirection];
      }
    }
    runtime[leaseField] = '';
    runtime[elementField] = null;
    if (!leaseId) return;
    if (window.pdmSensitiveDom) {
      window.pdmSensitiveDom.clearLease(leaseId, reason);
    }
    if (
      preserveElementValue &&
      (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement
      ) &&
      element.isConnected
    ) {
      if (
        element instanceof HTMLInputElement &&
        ['password', 'text'].includes(preservedType)
      ) {
        element.type = preservedType;
      }
      element.value = preservedValue;
      if (element instanceof HTMLInputElement && preservedSelection) {
        element.setSelectionRange(...preservedSelection);
      }
    }
    preservedValue = '';
    preservedType = '';
    if (
      runtime.bridge &&
      runtime.ready &&
      runtime.pageEpoch > 0
    ) {
      runtime.bridge.releaseSecretLeaseV1(
        requestId(),
        runtime.pageEpoch,
        leaseId,
        () => {},
      );
    }
  }

  function releaseAllGeneratedLeases(reason) {
    releaseGeneratedLease('tool', reason);
    releaseGeneratedLease('form', reason);
  }

  function generatorPolicy() {
    const lengthInput = byId('gen-length-num');
    const raw = String(lengthInput?.value || '');
    const parsed = /^[0-9]+$/.test(raw) ? Number(raw) : Number.NaN;
    return {
      length: parsed,
      useLower: Boolean(state.genCharset.lower),
      useUpper: Boolean(state.genCharset.upper),
      useDigits: Boolean(state.genCharset.digit),
      useSymbols: Boolean(state.genCharset.symbol),
      avoidAmbiguous: Boolean(state.genAvoidAmbiguous),
    };
  }

  function generatorPolicyError(policy) {
    if (
      !Number.isSafeInteger(policy.length) ||
      policy.length < 1 ||
      policy.length > 1024
    ) {
      return 'tool.gen.error.length';
    }
    const selected = [
      policy.useLower,
      policy.useUpper,
      policy.useDigits,
      policy.useSymbols,
    ].filter(Boolean).length;
    if (!selected) return 'tool.gen.error.needCharset';
    return policy.length < selected ? 'tool.gen.error.tooShort' : '';
  }

  function showGeneratorConfigError(key) {
    const target = byId('gen-config-error');
    if (!target) return;
    target.hidden = !key;
    target.textContent = key ? t(key) : '';
    if (key) target.dataset.pdmGeneratorError = key;
    else delete target.dataset.pdmGeneratorError;
  }

  function syncGeneratorLength(value) {
    let parsed = Number.parseInt(value, 10);
    if (!Number.isSafeInteger(parsed)) parsed = 20;
    parsed = Math.min(1024, Math.max(1, parsed));
    const slider = byId('gen-length');
    const number = byId('gen-length-num');
    const label = byId('gen-length-val');
    if (slider) slider.value = String(Math.min(128, parsed));
    if (number) number.value = String(parsed);
    if (label) label.textContent = String(parsed);
  }

  function persistGeneratorDraft(generateAfterSave = false) {
    const policy = generatorPolicy();
    const error = generatorPolicyError(policy);
    showGeneratorConfigError(error);
    if (error) return false;
    runtime.generatorLastValidLength = policy.length;
    runtime.generatorDraftDirty = true;
    if (generateAfterSave) {
      runtime.generatorGenerateAfterSaveKey = generatorPolicyKey(policy);
    }
    if (runtime.state === 'UNLOCKED') {
      submitGeneratorDefaults(policy);
    } else if (generateAfterSave) {
      runtime.generatorGenerateAfterSaveKey = '';
      requestGeneratedPassword('tool');
    }
    refreshControls();
    return true;
  }

  function changeGeneratorLength(value) {
    runtime.generatorGenerateAfterSaveKey = '';
    const raw = String(value);
    const parsed = /^[0-9]+$/.test(raw) ? Number(raw) : Number.NaN;
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 1024) {
      showGeneratorConfigError('tool.gen.error.length');
      return;
    }
    syncGeneratorLength(parsed);
    persistGeneratorDraft();
  }

  function clampGeneratorLength() {
    const policy = generatorPolicy();
    if (!generatorPolicyError(policy) || (
      Number.isSafeInteger(policy.length) &&
      policy.length >= 1 &&
      policy.length <= 1024
    )) {
      return;
    }
    syncGeneratorLength(runtime.generatorLastValidLength);
    showGeneratorConfigError('tool.gen.error.length');
  }

  function toggleGeneratorCharset(item) {
    runtime.generatorGenerateAfterSaveKey = '';
    const key = String(item?.dataset?.charset || '');
    if (!['lower', 'upper', 'digit', 'symbol'].includes(key)) return;
    state.genCharset[key] = !state.genCharset[key];
    syncCharsetButton(item, state.genCharset[key]);
    persistGeneratorDraft();
  }

  function toggleGeneratorAvoid(checked) {
    runtime.generatorGenerateAfterSaveKey = '';
    state.genAvoidAmbiguous = Boolean(checked);
    const item = byId('gen-avoid-item');
    item?.classList.toggle('checked', state.genAvoidAmbiguous);
    const mark = item?.querySelector('.check-box');
    if (mark) mark.textContent = state.genAvoidAmbiguous ? '✓' : '';
    persistGeneratorDraft();
  }

  function resetGeneratorPolicy() {
    syncGeneratorLength(20);
    for (const key of ['lower', 'upper', 'digit', 'symbol']) {
      state.genCharset[key] = true;
      const item = document.querySelector(
        `.check-item[data-charset="${key}"]`,
      );
      if (item) syncCharsetButton(item, true);
    }
    state.genAvoidAmbiguous = false;
    const avoid = byId('gen-avoid');
    if (avoid instanceof HTMLInputElement) avoid.checked = false;
    const avoidItem = byId('gen-avoid-item');
    avoidItem?.classList.remove('checked');
    const avoidMark = avoidItem?.querySelector('.check-box');
    if (avoidMark) avoidMark.textContent = '';
    persistGeneratorDraft(true);
  }

  function failGeneratorDefaults(errorCode) {
    clearPendingGeneratorDefaults();
    runtime.queuedGeneratorPolicy = null;
    runtime.generatorGenerateAfterSaveKey = '';
    runtime.generatorDraftDirty = false;
    if (runtime.generatorCommittedPolicy) {
      projectGeneratorPolicy(runtime.generatorCommittedPolicy);
    }
    showSettingsFailure(errorCode);
    refreshControls();
  }

  function submitGeneratorDefaults(policy) {
    if (
      runtime.state !== 'UNLOCKED' ||
      !runtime.ready ||
      !runtime.bridge ||
      generatorPolicyError(policy)
    ) {
      return;
    }
    if (runtime.pendingGeneratorDefaults) {
      runtime.queuedGeneratorPolicy = (
        generatorPolicyKey(policy) === generatorPolicyKey(runtime.pendingGeneratorPolicy)
          ? null
          : Object.freeze({...policy})
      );
      return;
    }
    if (
      runtime.generatorCommittedPolicy &&
      generatorPolicyKey(policy) === generatorPolicyKey(runtime.generatorCommittedPolicy)
    ) {
      runtime.generatorDraftDirty = false;
      if (runtime.generatorGenerateAfterSaveKey === generatorPolicyKey(policy)) {
        runtime.generatorGenerateAfterSaveKey = '';
        requestGeneratedPassword('tool');
      }
      return;
    }
    const id = requestId();
    runtime.pendingGeneratorDefaults = id;
    runtime.pendingGeneratorPolicy = Object.freeze({...policy});
    runtime.bridge.setPasswordGeneratorDefaultsV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      policy.length,
      policy.useLower,
      policy.useUpper,
      policy.useDigits,
      policy.useSymbols,
      policy.avoidAmbiguous,
      (ack) => {
        if (
          runtime.pendingGeneratorDefaults === id &&
          (!ack || ack.accepted !== true || ack.errorCode !== 'OK')
        ) {
          failGeneratorDefaults(ack && ack.errorCode);
        }
      },
    );
  }

  function switchProductTool(tool) {
    if (!['gen', 'check'].includes(tool)) return;
    switchDemoTool(tool);
    if (tool === 'check' && runtime.strengthReport) {
      renderStrengthReport(runtime.strengthReport);
    } else if (tool === 'check' && runtime.pendingStrength) {
      clearStrengthSurface(false, true);
    }
    refreshControls();
  }

  function requestGeneratedPassword(target = 'tool') {
    if (
      !runtime.bridge ||
      !runtime.ready ||
      runtime.pageEpoch <= 0 ||
      runtime.pendingGenerate ||
      (
        (target === 'modal' || target === 'change-key') &&
        (
          runtime.state !== 'UNLOCKED' ||
          !(
            target === 'change-key'
              ? activeChangeKeyModal()
              : (activeCreateModal() || activeEditModal())
          )
        )
      )
    ) {
      return;
    }
    const policy = generatorPolicy();
    const policyError = generatorPolicyError(policy);
    showGeneratorConfigError(policyError);
    if (policyError) {
      showI18nToast(policyError, 'error');
      return;
    }
    const id = requestId();
    runtime.pendingGenerate = id;
    runtime.generateTarget = target;
    refreshControls();
    runtime.bridge.generatePasswordV1(
      id,
      runtime.pageEpoch,
      policy.length,
      policy.useLower,
      policy.useUpper,
      policy.useDigits,
      policy.useSymbols,
      policy.avoidAmbiguous,
      (ack) => {
        if (
          !ack ||
          ack.accepted !== true ||
          ack.errorCode !== 'OK'
        ) {
          if (runtime.pendingGenerate === id) {
            runtime.pendingGenerate = '';
            runtime.generateTarget = '';
            const message = errorText(ack && ack.errorCode);
            if (target === 'change-key') {
              showChangeKeyFormError(message);
            } else if (target === 'modal') showCreateFormError(message);
            else showErrorToast(ack && ack.errorCode);
            refreshControls();
          }
        }
      },
    );
  }

  function cancelPendingGeneratedPassword(target) {
    const pending = runtime.pendingGenerate;
    if (!pending || runtime.generateTarget !== target) return;
    runtime.pendingGenerate = '';
    runtime.generateTarget = '';
    if (runtime.bridge && runtime.pageEpoch > 0) {
      runtime.bridge.cancelRequestV1(requestId(), runtime.pageEpoch, pending, () => {});
    }
    refreshControls();
  }

  function bindGeneratedPassword(lease, target) {
    const slot = target === 'tool' ? 'tool' : 'form';
    const [leaseField, elementField] = generatedSlot(slot);
    let element = null;
    if (target === 'change-key') {
      element = byId('kf-new');
    } else if (target === 'modal') {
      element = byId('mf-password');
    } else {
      element = byId('gen-output');
    }
    if (
      !element ||
      (
        (target === 'modal' || target === 'change-key') &&
        !(
          target === 'change-key'
            ? activeChangeKeyModal()
            : (activeCreateModal() || activeEditModal())
        )
      ) ||
      !window.pdmSensitiveDom
    ) {
      return false;
    }
    const inputType = element instanceof HTMLInputElement ? element.type : '';
    if (target === 'modal' && activeEditModal()) {
      cancelFieldReads('editor');
      const original = runtime.editorFieldMeta?.fields.PASSWORD;
      if (original) original.touched = true;
      if (runtime.editLeaseId) {
        detachEditorDomLease(
          runtime.editLeaseId,
          'lease_consumed',
          false,
        );
      }
      runtime.editPasswordDirty = true;
    }
    releaseGeneratedLease(slot, 'lease_released');
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    ) {
      element.value = lease.password;
      if (element instanceof HTMLInputElement) element.type = inputType || 'password';
    } else {
      element.textContent = lease.password;
    }
    element.dataset.pdmSensitive = 'true';
    try {
      window.pdmSensitiveDom.bindLease(
        lease.secretLeaseId,
        'GENERATED',
        lease.expiresInMs,
        [element],
      );
    } catch (_error) {
      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement
      ) {
        element.value = '';
      } else {
        element.textContent = '';
      }
      return false;
    }
    runtime[leaseField] = lease.secretLeaseId;
    runtime[elementField] = element;
    if (target === 'modal' || target === 'change-key') {
      const wrap = element.closest('.password-field-wrap');
      const eye = wrap?.querySelector('.pw-action-btn');
      if (eye) eye.innerHTML = svgIcon(element.type === 'text' ? 'eye-closed' : 'eye', 16);
      showI18nToast('toast.gen.generatedNew', 'success');
    } else {
      showI18nToast('toast.gen.generated', 'success');
    }
    return true;
  }

  function moveGeneratedPasswordToCreate() {
    const output = byId('gen-output');
    if (
      runtime.state !== 'UNLOCKED' ||
      !runtime.toolGeneratedLeaseId ||
      !output ||
      !output.textContent
    ) {
      showI18nToast('toast.gen.needGenFirst', 'error');
      return;
    }
    openCreateRecordDialog(runtime.toolGeneratedLeaseId);
  }

  function copyGeneratedPassword() {
    const output = byId('gen-output');
    if (
      !runtime.ready ||
      !runtime.bridge ||
      runtime.pendingGeneratedCopy ||
      !runtime.toolGeneratedLeaseId ||
      !output?.textContent
    ) {
      if (!runtime.toolGeneratedLeaseId || !output?.textContent) {
        showI18nToast('toast.gen.needGenFirst', 'error');
      }
      return;
    }
    const id = requestId();
    runtime.pendingGeneratedCopy = id;
    refreshControls();
    runtime.bridge.copyGeneratedPasswordV1(
      id,
      runtime.pageEpoch,
      runtime.toolGeneratedLeaseId,
      (ack) => {
        if (
          runtime.pendingGeneratedCopy === id &&
          (!ack || ack.accepted !== true || ack.errorCode !== 'OK')
        ) {
          runtime.pendingGeneratedCopy = '';
          if (ack?.errorCode === 'SECRET_LEASE_EXPIRED') {
            releaseGeneratedLease('tool', 'lease_expired');
            showGeneratedPasswordExpired();
          } else {
            showErrorToast(ack && ack.errorCode);
          }
          refreshControls();
        }
      },
    );
  }

  function onGeneratedPasswordCopied(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingGeneratedCopy ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== 0
    ) {
      return;
    }
    runtime.pendingGeneratedCopy = '';
    if (errorCode !== 'OK') {
      if (errorCode === 'SECRET_LEASE_EXPIRED') {
        releaseGeneratedLease('tool', 'lease_expired');
        showGeneratedPasswordExpired();
      } else {
        showErrorToast(errorCode);
      }
      refreshControls();
      return;
    }
    const clipboard = normalizeClipboardResult(result);
    if (
      !clipboard ||
      !clipboard.owned ||
      clipboard.contentKind !== 'PASSWORD'
    ) {
      showErrorToast('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    runtime.clipboardKind = clipboard.contentKind;
    runtime.clipboardMode = clipboard.mode;
    runtime.clipboardRemaining = clipboard.remainingSeconds;
    runtime.clipboardOwned = clipboard.owned;
    renderClipboardState();
    showCompositeI18nToast(
      'vault.detail.password',
      '',
      'toast.copied.suffix',
      'success',
    );
    refreshControls();
  }

  function showGeneratedPasswordExpired() {
    showFixedToast(
      '生成的密码已过期，请重新生成。',
      'The generated password expired. Generate a new one.',
      'warning',
    );
  }

  const STRENGTH_FEEDBACK_CODES = new Set([
    'EMPTY', 'TOO_SHORT', 'ADD_WORDS', 'AVOID_REPEATS',
    'AVOID_SEQUENCES', 'AVOID_RECENT_YEARS', 'AVOID_DATES',
    'AVOID_COMMON_PASSWORD', 'AVOID_COMMON_WORD', 'AVOID_NAMES',
    'AVOID_USER_DATA', 'AVOID_KEYBOARD_PATTERN', 'AVOID_LEET_PATTERN',
    'DICTIONARY_MATCH',
  ]);

  const CRACK_TIME_BUCKETS = new Set([
    'INSTANT', 'SECONDS', 'MINUTES', 'HOURS',
    'DAYS', 'MONTHS', 'YEARS', 'CENTURIES',
  ]);

  function normalizeStrengthReport(result) {
    if (
      !hasExactKeys(result, [
        'crackTimes', 'downgraded', 'feedbackCodes', 'guesses',
        'level', 'score',
      ]) ||
      !['WEAK', 'FAIR', 'STRONG'].includes(result.level) ||
      !Number.isSafeInteger(result.score) ||
      result.score < 0 ||
      result.score > 4 ||
      !Array.isArray(result.feedbackCodes) ||
      result.feedbackCodes.length > 16 ||
      result.feedbackCodes.some((code) => !STRENGTH_FEEDBACK_CODES.has(code)) ||
      typeof result.guesses !== 'string' ||
      result.guesses.length < 1 ||
      result.guesses.length > 1025 ||
      !/^(?:0|[1-9][0-9]*)$/.test(result.guesses) ||
      typeof result.downgraded !== 'boolean' ||
      !hasExactKeys(result.crackTimes, [
        'offlineFast', 'offlineSlow', 'onlineThrottled', 'onlineUnthrottled',
      ]) ||
      Object.values(result.crackTimes).some(
        (bucket) => !CRACK_TIME_BUCKETS.has(bucket),
      )
    ) {
      return null;
    }
    return result;
  }

  function clearStrengthSurface(clearInputs = false, detecting = false) {
    runtime.strengthReport = null;
    if (clearInputs) {
      for (const id of ['check-input', 'check-platform', 'check-account']) {
        const input = byId(id);
        if (input instanceof HTMLInputElement) input.value = '';
      }
      const password = byId('check-input');
      if (password instanceof HTMLInputElement) {
        setStaticPasswordVisibility('check-input', 'check-eye', false);
      }
    }
    const fill = byId('strength-fill');
    const rating = byId('strength-rating');
    const suggestions = byId('suggestions');
    if (fill) {
      fill.style.width = '0';
      fill.style.background = '';
    }
    if (rating) {
      rating.textContent = detecting ? t('tool.check.detecting') : '—';
      rating.className = 'strength-rating';
      rating.style.color = '';
    }
    if (suggestions) suggestions.replaceChildren();
    byId('tool-check')?.setAttribute('aria-busy', detecting ? 'true' : 'false');
  }

  function cancelPendingStrength() {
    if (!runtime.pendingStrength || !runtime.bridge || runtime.pageEpoch <= 0) return;
    runtime.bridge.cancelRequestV1(
      requestId(),
      runtime.pageEpoch,
      runtime.pendingStrength,
      () => {},
    );
  }

  function strengthInputFits(value, chars, bytes) {
    return (
      typeof value === 'string' &&
      !value.includes('\0') &&
      Array.from(value).length <= chars &&
      new TextEncoder().encode(value).length <= bytes
    );
  }

  function currentStrengthInputValid() {
    const password = byId('check-input')?.value || '';
    const platform = byId('check-platform')?.value || '';
    const account = byId('check-account')?.value || '';
    return (
      strengthInputFits(password, 1024, 4096) &&
      strengthInputFits(platform.trim(), 128, 512) &&
      strengthInputFits(account, 512, 2048)
    );
  }

  function requestStrengthCheck(allowHidden = false) {
    if (
      !runtime.ready ||
      !runtime.bridge ||
      runtime.pageEpoch <= 0 ||
      runtime.pendingStrength ||
      runtime.retiredStrengthRequest ||
      (
        !allowHidden &&
        (
          state.currentNav !== 'tools' ||
          !byId('tool-check')?.classList.contains('active')
        )
      )
    ) {
      return;
    }
    let password = byId('check-input')?.value || '';
    let platform = (byId('check-platform')?.value || '').trim();
    let account = byId('check-account')?.value || '';
    if (!password || !currentStrengthInputValid()) return;
    const id = requestId();
    runtime.pendingStrength = id;
    runtime.pendingStrengthVersion = local.strengthInputVersion;
    clearStrengthSurface(false, true);
    refreshControls();
    try {
      runtime.bridge.checkPasswordStrengthV1(
        id,
        runtime.pageEpoch,
        password,
        platform,
        account,
        (ack) => {
          if (
            runtime.pendingStrength === id &&
            (!ack || ack.accepted !== true || ack.errorCode !== 'OK')
          ) {
            runtime.pendingStrength = '';
            clearStrengthSurface();
            showErrorToast(ack && ack.errorCode);
            if (runtime.pendingStrengthVersion !== local.strengthInputVersion) {
              requestStrengthCheck(true);
            }
            refreshControls();
          }
        },
      );
    } finally {
      password = '';
      platform = '';
      account = '';
    }
  }

  function onStrengthInputChanged() {
    local.strengthInputVersion += 1;
    clearStrengthSurface(false, true);
    if (!byId('check-input')?.value) {
      cancelPendingStrength();
      clearStrengthSurface(true);
      return;
    }
    if (!currentStrengthInputValid()) {
      cancelPendingStrength();
      clearStrengthSurface();
      const suggestions = byId('suggestions');
      if (suggestions) suggestions.textContent = t('tool.check.error.limit');
      return;
    }
    if (runtime.pendingStrength) {
      cancelPendingStrength();
      return;
    }
    requestStrengthCheck();
  }

  function renderStrengthReport(report) {
    clearStrengthSurface();
    runtime.strengthReport = report;
    const fill = byId('strength-fill');
    const rating = byId('strength-rating');
    const suggestions = byId('suggestions');
    const level = report.level.toLowerCase();
    if (fill) {
      fill.style.width = `${strengthBarPercent(report.guesses)}%`;
      fill.style.background = `var(--strength-${level})`;
    }
    if (rating) {
      rating.textContent = t(`tool.check.level.${level}`);
      rating.className = 'strength-rating';
      rating.style.color = `var(--strength-${level})`;
    }
    if (!suggestions) return;
    const crackTitle = document.createElement('div');
    crackTitle.className = 'strength-section-title';
    crackTitle.textContent = t('tool.check.crackTime.title');
    suggestions.append(crackTitle);
    for (const [field, labelKey] of [
      ['onlineThrottled', 'tool.check.crackTime.online_throttling'],
      ['onlineUnthrottled', 'tool.check.crackTime.online_no_throttling'],
      ['offlineSlow', 'tool.check.crackTime.offline_slow'],
      ['offlineFast', 'tool.check.crackTime.offline_fast'],
    ]) {
      const row = document.createElement('div');
      row.className = 'suggestion crack-time-row';
      const label = document.createElement('span');
      label.className = 'crack-time-label';
      label.textContent = t(labelKey);
      const value = document.createElement('span');
      value.className = 'crack-time-val';
      value.textContent = t(`tool.check.bucket.${report.crackTimes[field]}`);
      row.append(label, value);
      suggestions.append(row);
    }
    if (report.feedbackCodes.length) {
      const feedbackTitle = document.createElement('div');
      feedbackTitle.className = 'suggestion-sugg-divider';
      feedbackTitle.textContent = t('tool.check.suggestions.title');
      suggestions.append(feedbackTitle);
      for (const code of report.feedbackCodes) {
        const row = document.createElement('div');
        row.className = 'suggestion';
        row.textContent = t(`tool.check.feedback.${code}`);
        suggestions.append(row);
      }
    }
  }

  function onPasswordStrengthChecked(
    request,
    pageEpoch,
    _sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request === runtime.retiredStrengthRequest &&
      pageEpoch === runtime.pageEpoch
    ) {
      runtime.retiredStrengthRequest = '';
      if (byId('check-input')?.value) requestStrengthCheck(true);
      refreshControls();
      return;
    }
    if (request !== runtime.pendingStrength || pageEpoch !== runtime.pageEpoch) return;
    const requestedVersion = runtime.pendingStrengthVersion;
    runtime.pendingStrength = '';
    if (
      requestedVersion !== local.strengthInputVersion
    ) {
      if (byId('check-input')?.value) requestStrengthCheck(true);
      refreshControls();
      return;
    }
    if (errorCode !== 'OK') {
      clearStrengthSurface();
      showErrorToast(errorCode);
      refreshControls();
      return;
    }
    const report = normalizeStrengthReport(result);
    if (!report) {
      clearStrengthSurface();
      showErrorToast('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    renderStrengthReport(report);
    refreshControls();
  }

  function clearStrengthAuthority(discardPending = false) {
    local.strengthInputVersion += 1;
    cancelPendingStrength();
    if (discardPending) {
      runtime.retiredStrengthRequest = runtime.pendingStrength;
      runtime.pendingStrength = '';
      runtime.pendingStrengthVersion = 0;
    }
    clearStrengthSurface(true);
  }

  function onPasswordGenerated(
    request,
    pageEpoch,
    _sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingGenerate ||
      pageEpoch !== runtime.pageEpoch
    ) {
      const staleLease = normalizeGeneratedPasswordLease(result);
      if (staleLease) releaseNativeSecretLease(staleLease.secretLeaseId);
      if (result && typeof result === 'object') result.password = '';
      return;
    }
    const target = runtime.generateTarget;
    runtime.pendingGenerate = '';
    runtime.generateTarget = '';
    if (errorCode !== 'OK') {
      if (result && typeof result === 'object') result.password = '';
      const message = errorText(errorCode);
      if (target === 'change-key') {
        showChangeKeyFormError(message);
      } else if (target === 'modal') showCreateFormError(message);
      else showErrorToast(errorCode);
      refreshControls();
      return;
    }
    const lease = normalizeGeneratedPasswordLease(result);
    if (
      !lease ||
      (
        (target === 'modal' || target === 'change-key') &&
        runtime.state !== 'UNLOCKED'
      ) ||
      !bindGeneratedPassword(lease, target)
    ) {
      if (lease && runtime.bridge && runtime.pageEpoch > 0) {
        runtime.bridge.releaseSecretLeaseV1(
          requestId(),
          runtime.pageEpoch,
          lease.secretLeaseId,
          () => {},
        );
      }
      if (result && typeof result === 'object') result.password = '';
      if (target === 'change-key') {
        showChangeKeyFormError(errorText('INTERNAL_FAILURE'));
      } else if (target === 'modal') {
        showCreateFormError(errorText('INTERNAL_FAILURE'));
      } else {
        showErrorToast('INTERNAL_FAILURE');
      }
      refreshControls();
      return;
    }
    lease.password = '';
    if (result && typeof result === 'object') result.password = '';
    refreshControls();
  }

  function normalizeGeneratedPasswordLease(result) {
    if (
      !result ||
      typeof result.secretLeaseId !== 'string' ||
      !/^[A-Za-z0-9_-]{16,64}$/.test(result.secretLeaseId) ||
      typeof result.password !== 'string' ||
      result.password.length < 1 ||
      recordFieldCharacterCount(result.password) > 1024 ||
      !recordFieldFits('PASSWORD', result.password) ||
      !Number.isSafeInteger(result.expiresInMs) ||
      result.expiresInMs < 1 ||
      result.expiresInMs > 300000
    ) {
      return null;
    }
    return {
      secretLeaseId: result.secretLeaseId,
      password: result.password,
      expiresInMs: result.expiresInMs,
    };
  }

  return {
    releaseGeneratedLease, releaseAllGeneratedLeases, generatorPolicy, showGeneratorConfigError,
    syncGeneratorLength, changeGeneratorLength, clampGeneratorLength, toggleGeneratorCharset,
    toggleGeneratorAvoid, resetGeneratorPolicy, failGeneratorDefaults, submitGeneratorDefaults,
    switchProductTool, requestGeneratedPassword, cancelPendingGeneratedPassword,
    moveGeneratedPasswordToCreate, copyGeneratedPassword, onGeneratedPasswordCopied,
    clearStrengthSurface, onStrengthInputChanged, renderStrengthReport, onPasswordStrengthChecked,
    clearStrengthAuthority, onPasswordGenerated,
  };
};
