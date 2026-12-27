'use strict';

// 更新请求、用户选择与页面状态。安装资格仍由原生判断。
const createProductUpdates = ({
  hasExactKeys, recordFieldCharacterCount, runtime, byId, requestId, noteDraftDirty,
  noteWritePending, switchProductView,
}) => {
  const local = {
    updateState: null,
    updatePending: new Map(),
    queuedUpdatePolicy: null,
    queuedDownloadPolicy: null,
    updateError: '',
    updateNoticeKey: '',
  };

  function normalizeUpdateState(value) {
    const keys = ['allowMetered', 'autoDownload', 'autoNotice', 'available', 'canDownload',
      'currentVersion', 'enabled', 'error', 'intervalDays', 'lastAttemptMs', 'packageError',
      'packageKind', 'packageReceived', 'packageStatus', 'packageTotal', 'publishedAt', 'releaseNotes',
      'releaseTag', 'releaseVersion', 'remindAfterMs', 'reminder', 'resultAtMs', 'revision',
      'settingsReady', 'status'];
    if (!hasExactKeys(value, keys)) return null;
    if (!['settingsReady', 'enabled', 'available', 'autoNotice', 'canDownload', 'autoDownload', 'allowMetered']
          .every(key => typeof value[key] === 'boolean') ||
        !['revision', 'lastAttemptMs', 'resultAtMs', 'remindAfterMs'].every(key => Number.isSafeInteger(value[key]) && value[key] >= 0) ||
        !['packageReceived', 'packageTotal'].every(key => Number.isSafeInteger(value[key]) && value[key] >= 0 && value[key] <= 536870912) ||
        value.packageReceived > value.packageTotal ||
        !['INSTALLER', 'PORTABLE', 'MANUAL'].includes(value.packageKind) ||
        (value.packageKind === 'MANUAL' && value.canDownload) ||
        (value.packageError === 'RECOVERY' && value.packageKind !== 'PORTABLE') ||
        !['IDLE', 'INSPECTING', 'PREPARING', 'WAITING_NETWORK', 'CONFIRM_METERED', 'DOWNLOADING', 'VERIFYING',
          'READY', 'RECHECKING', 'CONFIRMING', 'REMOVING', 'FAILED', 'CANCELLED', 'UPDATED'].includes(value.packageStatus) ||
        !['NONE', 'NETWORK', 'TIMEOUT', 'UNAVAILABLE', 'INVALID', 'STORAGE', 'BUSY', 'CANCELLED', 'METERED',
          'EXPIRED', 'SETTINGS', 'INSTALL', 'RECOVERY'].includes(value.packageError) ||
        !Number.isInteger(value.intervalDays) || value.intervalDays < 1 || value.intervalDays > 2147483647 ||
        !['IDLE', 'CHECKING', 'UPDATE_AVAILABLE', 'UP_TO_DATE', 'NO_RELEASE', 'FAILED'].includes(value.status) ||
        !['NONE', 'SETTINGS_UNAVAILABLE', 'SETTINGS_WRITE_FAILED', 'NETWORK', 'TIMEOUT', 'INCOMPLETE', 'INVALID_RESPONSE', 'RATE_LIMITED', 'CANCELLED'].includes(value.error) ||
        !['NORMAL', 'SNOOZED', 'IGNORED'].includes(value.reminder)) return null;
    for (const [key, limit] of [['currentVersion', 32], ['releaseVersion', 32], ['releaseTag', 48], ['publishedAt', 64], ['releaseNotes', 4096]]) {
      if (typeof value[key] !== 'string' || value[key].includes('\0') || recordFieldCharacterCount(value[key], limit) > limit) return null;
    }
    const version = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$/;
    if (!version.test(value.currentVersion) || (value.releaseVersion && !version.test(value.releaseVersion))) return null;
    if (value.available && (!value.releaseVersion || !value.resultAtMs ||
        !value.publishedAt || !Number.isFinite(Date.parse(value.publishedAt)) ||
        ![ `windows-v${value.releaseVersion}`, ...(value.releaseVersion === '1.0.0' ? ['v1.0.0'] : []) ].includes(value.releaseTag))) return null;
    if (value.autoNotice && !value.available) return null;
    return Object.freeze({...value});
  }

  function acceptUpdateState(pageEpoch, result) {
    if (!runtime.ready || runtime.pageUnloading || pageEpoch !== runtime.pageEpoch) return false;
    const value = normalizeUpdateState(result);
    if (!value || (local.updateState && value.revision < local.updateState.revision)) return false;
    local.updateState = value;
    renderProductUpdates();
    return true;
  }

  function renderProductUpdates() {
    if (window.pdmBackupWindow) return;
    renderUpdateSurfaces(local.updateState, {
      ready: runtime.ready && !runtime.pageUnloading && runtime.pageEpoch > 0,
      pending: new Set(local.updatePending.keys()), error: local.updateError,
    });
    const update = local.updateState;
    if (!runtime.ready || !update?.autoNotice || !update.available || !runtime.hostWindowPresentable ||
        document.visibilityState !== 'visible' || !document.hasFocus() || byId('active-modal')) return;
    const key = `${update.releaseTag}:${update.resultAtMs}`;
    if (local.updateNoticeKey === key || local.updatePending.has('reminder')) return;
    local.updateNoticeKey = key;
    showToast(`${updateLabels().notice} (${update.releaseVersion})`, 'info');
    requestProductUpdate('reminder', [update.releaseTag, 'DISMISS'], true);
  }

  const UPDATE_METHODS = {
    state: 'getUpdateStateV1', check: 'checkUpdatesV1', policy: 'setUpdatePolicyV1',
    reminder: 'setUpdateReminderV1', open: 'openUpdateReleaseV1',
    downloadPolicy: 'setUpdateDownloadPolicyV1', package: 'updatePackageV1',
  };

  function requestProductUpdate(action, args = [], silent = false) {
    if (!runtime.ready || !runtime.bridge || runtime.pageUnloading || runtime.pageEpoch <= 0 ||
        local.updatePending.has(action) || !UPDATE_METHODS[action]) return;
    const method = runtime.bridge[UPDATE_METHODS[action]];
    if (typeof method !== 'function') return;
    const pending = {id: requestId(), page: runtime.pageEpoch, action, args, silent};
    local.updatePending.set(action, pending);
    if (!silent && local.updateError !== 'intervalInvalid') local.updateError = '';
    renderProductUpdates();
    method(pending.id, pending.page, ...args, ack => {
      if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
        finishProductUpdate(action, pending.id, pending.page, ack?.errorCode || 'INTERNAL_FAILURE', null);
      }
    });
  }

  function finishProductUpdate(action, request, pageEpoch, errorCode, result) {
    const pending = local.updatePending.get(action);
    if (!pending || pending.id !== request || pending.page !== pageEpoch || pageEpoch !== runtime.pageEpoch || runtime.pageUnloading) return;
    local.updatePending.delete(action);
    const queued = action === 'policy' ? local.queuedUpdatePolicy : null;
    if (action === 'policy') local.queuedUpdatePolicy = null;
    const nextDownload = action === 'downloadPolicy' ? local.queuedDownloadPolicy : null;
    if (action === 'downloadPolicy') local.queuedDownloadPolicy = null;
    const valid = errorCode === 'OK' && (action === 'open' ? hasExactKeys(result, []) : normalizeUpdateState(result));
    const policySaved = action === 'policy' && valid && result.settingsReady &&
      !['SETTINGS_UNAVAILABLE', 'SETTINGS_WRITE_FAILED'].includes(result.error) &&
      result.enabled === pending.args[0] && result.intervalDays === pending.args[1];
    if (!valid) {
      if (!pending.silent) local.updateError = action === 'open' ? 'openFailed' : 'requestFailed';
    } else {
      if (!pending.silent && local.updateError !== 'intervalInvalid') local.updateError = '';
      if (policySaved) {
        const input = document.querySelector('[data-update-days]');
        if (input && ((!result.enabled && !queued) || updateIntervalValue(input.value) === result.intervalDays)) {
          delete input.dataset.updateDirty;
          if (!result.enabled && !queued) input.value = String(result.intervalDays);
          if (local.updateError === 'intervalInvalid') local.updateError = '';
        }
      }
      if (action !== 'open') acceptUpdateState(pageEpoch, result);
    }
    if (policySaved && queued) submitUpdatePolicy(...queued);
    if (nextDownload && valid && result.settingsReady && result.canDownload && result.enabled &&
        !['SETTINGS_UNAVAILABLE', 'SETTINGS_WRITE_FAILED'].includes(result.error) && result.packageError !== 'SETTINGS' &&
        result.autoDownload === pending.args[0] && result.allowMetered === pending.args[1]) {
      submitDownloadPolicy(...nextDownload);
    }
    renderProductUpdates();
  }

  function updatePolicyIntent() {
    const update = local.updateState;
    return local.queuedUpdatePolicy || local.updatePending.get('policy')?.args || [update.enabled, update.intervalDays];
  }

  function submitUpdatePolicy(enabled, days) {
    if (!runtime.ready || runtime.pageUnloading || !local.updateState?.settingsReady) return;
    const pending = local.updatePending.get('policy');
    if (pending) {
      // 沿生成器的最新意图队列，避免失焦保存吞掉紧接的开关或二次输入。
      local.queuedUpdatePolicy = enabled === pending.args[0] && days === pending.args[1] ? null : [enabled, days];
      return;
    }
    if (enabled === local.updateState.enabled && days === local.updateState.intervalDays &&
        local.updateState.error !== 'SETTINGS_WRITE_FAILED') {
      const input = document.querySelector('[data-update-days]');
      if (input && updateIntervalValue(input.value) === days) delete input.dataset.updateDirty;
      renderProductUpdates();
      return;
    }
    requestProductUpdate('policy', [enabled, days]);
  }

  function saveProductUpdateInterval(input) {
    if (input.disabled || !runtime.ready || !local.updateState?.settingsReady || document.hidden) return;
    const days = updateIntervalValue(input.value);
    if (days === null) {
      local.updateError = 'intervalInvalid'; renderProductUpdates(); return;
    }
    local.updateError = '';
    submitUpdatePolicy(updatePolicyIntent()[0], days);
  }

  function submitDownloadPolicy(autoDownload, allowMetered) {
    const update = local.updateState;
    if (!update?.settingsReady || !update.canDownload || !update.enabled) return;
    const pending = local.updatePending.get('downloadPolicy');
    if (pending) {
      local.queuedDownloadPolicy = pending.args[0] === autoDownload && pending.args[1] === allowMetered
        ? null : [autoDownload, allowMetered];
    } else if (autoDownload !== update.autoDownload || allowMetered !== update.allowMetered) {
      requestProductUpdate('downloadPolicy', [autoDownload, allowMetered]);
    }
  }

  function updateInstallBlocker() {
    if (noteDraftDirty() || runtime.editorInstanceId || runtime.editorIntentId ||
        runtime.createModalActive || runtime.editModalActive || runtime.noteCreateModalActive) return 'saveFirst';
    if (runtime.transferOpening || runtime.backup || runtime.pendingChangeKey || runtime.changeKeyModalActive ||
        runtime.pendingOpen || runtime.pendingLock || runtime.pendingChoose || runtime.pendingRecent ||
        runtime.pendingRemove || runtime.pendingCreate || runtime.pendingEditOpen || runtime.pendingEditSave ||
        runtime.pendingDeletePrepare || runtime.pendingDeleteCommit || runtime.pendingFavorite || runtime.pendingRecoveryMark ||
        noteWritePending() || byId('active-modal')) return 'busy';
    return '';
  }

  function handleProductUpdate(button) {
    if (!runtime.ready || button.disabled || button.hidden || button.dataset.pdmM4Disabled === 'true' || document.hidden) return;
    const action = button.dataset.updateAction, update = local.updateState;
    if (action === 'details') {
      switchProductView('help');
      if (state.currentNav === 'help') {
        window.selectHelp?.('about');
        const details = document.querySelector('#page-help .update-release');
        if (details && !details.hidden) { details.open = true; details.scrollIntoView({block: 'nearest'}); }
      }
      return;
    }
    if (action === 'check') return requestProductUpdate('check');
    if (action === 'toggle' && update?.settingsReady) {
      const [enabled, days] = updatePolicyIntent();
      return submitUpdatePolicy(!enabled, days);
    }
    if (['auto-download', 'allow-metered'].includes(action) && update?.canDownload) {
      const [automatic, metered] = local.queuedDownloadPolicy || local.updatePending.get('downloadPolicy')?.args ||
        [update.autoDownload, update.allowMetered];
      if (action === 'auto-download') return submitDownloadPolicy(!automatic, metered);
      if (automatic) return submitDownloadPolicy(automatic, !metered);
      return;
    }
    if (!update?.available) return;
    if (action === 'open') return requestProductUpdate('open', [update.releaseTag]);
    if (action === 'snooze' || action === 'ignore') return requestProductUpdate('reminder', [update.releaseTag, action === 'snooze' ? 'SNOOZE' : 'IGNORE']);
    if (!update.canDownload || !button.checkVisibility() || !['LOCKED', 'UNLOCKED'].includes(runtime.state) ||
        !['settings', 'help'].includes(state.currentNav) || !button.closest('.page.active')) return;
    if (action === 'later') return deferUpdate(button);
    const packageAction = {
      download: 'DOWNLOAD', 'allow-once': 'ALLOW_ONCE', 'cancel-download': 'CANCEL',
      'remove-package': 'REMOVE', install: 'INSTALL',
    }[action];
    if (!packageAction) return;
    if (packageAction === 'INSTALL') {
      const blocker = updateInstallBlocker();
      if (blocker) {
        showToast(updateLabels(update.packageKind)[blocker], 'info');
        return;
      }
    }
    requestProductUpdate('package', [update.releaseTag, packageAction]);
  }

  function connectUpdateSignals(bridge) {
    for (const [action, method] of Object.entries(UPDATE_METHODS)) {
      bridge[method.replace('V1', 'CompletedV1')].connect((request, page, _session, error, _argument, _retry, result) => {
        finishProductUpdate(action, request, page, error, result);
      });
    }
    bridge.updateStateChangedV1.connect(acceptUpdateState);
  }

  function clearProductUpdates() {
    local.updateState = null;
    local.updatePending.clear();
    local.queuedUpdatePolicy = null;
    local.queuedDownloadPolicy = null;
    local.updateError = '';
    local.updateNoticeKey = '';
  }

  return {
    renderProductUpdates, requestProductUpdate, saveProductUpdateInterval, handleProductUpdate,
    connectUpdateSignals, clearProductUpdates,
  };
};
