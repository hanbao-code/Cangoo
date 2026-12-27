'use strict';

// 动态验证码与恢复码的显示、复制和使用状态。
const createProductRecordCodes = ({
  runtime, requestId, fixedText, handleRecordActionError, onRecordCopied, appendStaticIcon,
  releaseReturnedLease, normalizeSecretLease, byId, scrubRecordWriteResult,
  normalizeRecordWriteItem, isRevision, releaseActiveReveal, cancelFieldReads,
  currentRecordDetailIdentity, showFixedToast, queueRatingRefresh,
}) => {
  const local = {
    pendingTotpCopyTarget: null,
    pendingRecoveryReveal: '',
    recoveryRevealTarget: null,
    recoveryCopyTarget: null,
  };

  function stopRecordTotp() {
    const current = runtime.totpDisplay;
    runtime.totpDisplay = null;
    if (!current) return;
    window.clearInterval(current.timer);
    if (current.request && runtime.bridge && current.page === runtime.pageEpoch) {
      runtime.bridge.cancelRequestV1(requestId(), current.page, current.request, () => {});
    }
    if (current.transientId) window.pdmSensitiveDom.clearTransient(current.transientId, 'navigation');
    current.text.textContent = '';
  }

  function totpIsCurrent(current) {
    return current && runtime.totpDisplay === current && runtime.state === 'UNLOCKED' &&
      runtime.ready && state.currentNav === 'vault' && !document.hidden && current.text.isConnected &&
      runtime.selectedRecordId === current.recordId && runtime.selectedRevision === current.revision &&
      runtime.pageEpoch === current.page && runtime.sessionEpoch === current.session;
  }

  function startRecordTotp(record, text, ring, retry) {
    stopRecordTotp();
    const current = {
      recordId: record.recordId, revision: record.revision, text, ring, retry,
      page: runtime.pageEpoch, session: runtime.sessionEpoch, request: '', requestWall: 0,
      transientId: 0, deadline: 0, timer: 0, failed: false,
    };
    runtime.totpDisplay = current;
    current.timer = window.setInterval(() => {
      if (!totpIsCurrent(current)) {
        stopRecordTotp();
        return;
      }
      if (current.deadline && performance.now() >= current.deadline) current.text.textContent = '';
      if (current.request && Math.floor(Date.now() / 30000) !== Math.floor(current.requestWall / 30000)) {
        runtime.bridge.cancelRequestV1(requestId(), current.page, current.request, () => {});
        current.request = '';
      }
      if (!current.failed) requestRecordTotp(current);
    }, 1000);
    requestRecordTotp(current);
  }

  function requestRecordTotp(current) {
    if (!totpIsCurrent(current) || current.request) return;
    current.failed = false;
    current.retry.hidden = true;
    current.request = requestId();
    current.requestWall = Date.now();
    const sent = current.request;
    runtime.bridge.getRecordTotpCodeV1(sent, current.page, current.session, current.recordId, current.revision,
      (ack) => {
        if (runtime.totpDisplay === current && current.request === sent && (!ack || ack.accepted !== true)) {
          current.request = '';
          current.failed = true;
          current.retry.hidden = false;
          current.text.textContent = fixedText('验证码暂不可用', 'Code unavailable');
        }
      });
  }

  function onRecordTotpCode(request, page, session, errorCode, _argument, _retry, result) {
    const current = runtime.totpDisplay;
    if (!totpIsCurrent(current) || current.request !== request || current.page !== page || current.session !== session) {
      if (result) result.code = '';
      return;
    }
    current.request = '';
    if (errorCode !== 'OK' || !result || typeof result.code !== 'string' || !/^\d{6}$/.test(result.code) ||
        !Number.isInteger(result.remainingSeconds) || result.remainingSeconds < 1 || result.remainingSeconds > 30) {
      if (result) result.code = '';
      current.failed = true;
      current.retry.hidden = false;
      current.text.textContent = fixedText('验证码暂不可用', 'Code unavailable');
      return;
    }
    const wall = Date.now();
    // 主线程跨周期才处理旧回调时丢弃；网页只用同一系统时钟呈现，不生成验证码。
    if (Math.floor(wall / 30000) !== Math.floor(current.requestWall / 30000)) {
      result.code = '';
      current.text.textContent = '';
      requestRecordTotp(current);
      return;
    }
    const ttl = Math.min(result.remainingSeconds * 1000, 30000 - (wall % 30000));
    if (current.transientId) window.pdmSensitiveDom.clearTransient(current.transientId, 'navigation');
    current.transientId = window.pdmSensitiveDom.bindTransient('TOTP', Math.max(1, Math.floor(ttl)), [current.text]);
    current.text.textContent = `${result.code.slice(0, 3)} ${result.code.slice(3)}`;
    result.code = '';
    current.deadline = performance.now() + ttl;
    const remaining = Math.ceil(ttl / 1000);
    current.ring.classList.toggle('urgent', remaining <= 5);
    current.ring.title = fixedText(`剩余 ${remaining} 秒`, `${remaining} seconds remaining`);
    current.ring.querySelector('.fg').setAttribute('stroke-dashoffset', String(62.83 * (1 - remaining / 30)));
  }

  function copyRecordTotp(record) {
    if (!runtime.bridge || runtime.state !== 'UNLOCKED' || runtime.pendingTotpCopy ||
        runtime.selectedRecordId !== record.recordId || runtime.selectedRevision !== record.revision) return;
    const id = requestId();
    runtime.pendingTotpCopy = id;
    local.pendingTotpCopyTarget = {recordId: record.recordId, revision: record.revision};
    runtime.bridge.copyRecordTotpV1(id, runtime.pageEpoch, runtime.sessionEpoch, record.recordId, record.revision,
      (ack) => {
        if (runtime.pendingTotpCopy === id && (!ack || ack.accepted !== true)) {
          runtime.pendingTotpCopy = '';
          local.pendingTotpCopyTarget = null;
          handleRecordActionError(ack?.errorCode || 'INTERNAL_FAILURE');
        }
      });
  }

  function onRecordTotpCopied(request, page, session, errorCode, _argument, _retry, result) {
    const target = local.pendingTotpCopyTarget;
    if (request !== runtime.pendingTotpCopy || !target || target.recordId !== runtime.selectedRecordId ||
        target.revision !== runtime.selectedRevision) return;
    onRecordCopied('pendingTotpCopy', 'TOTP', 'vault.detail.totp', request, page, session, errorCode, result);
    local.pendingTotpCopyTarget = null;
  }

  function cancelTotpCopy() {
    const pending = runtime.pendingTotpCopy;
    runtime.pendingTotpCopy = '';
    local.pendingTotpCopyTarget = null;
    if (pending && runtime.bridge && runtime.ready) {
      runtime.bridge.cancelRequestV1(requestId(), runtime.pageEpoch, pending, () => {});
    }
  }

  function recoveryTargetCurrent(target) {
    return target && runtime.state === 'UNLOCKED' && runtime.ready &&
      state.currentNav === 'vault' && !document.hidden &&
      runtime.pageEpoch === target.page && runtime.sessionEpoch === target.session &&
      runtime.selectedRecordId === target.recordId && runtime.selectedRevision === target.revision &&
      runtime.selectedDetails?.recoveryUsed.length > target.index;
  }

  function clearRecoveryReveal(reason = 'manual_hide') {
    const pending = local.pendingRecoveryReveal;
    local.pendingRecoveryReveal = '';
    local.recoveryRevealTarget = null;
    if (pending && runtime.bridge && runtime.ready) {
      runtime.bridge.cancelRequestV1(requestId(), runtime.pageEpoch, pending, () => {});
    }
    const active = runtime.activeRecoveryReveal;
    runtime.activeRecoveryReveal = null;
    if (!active) return;
    window.pdmSensitiveDom?.clearLease(active.leaseId, reason);
    if (active.text.isConnected) {
      active.text.textContent = '••••••••';
      active.text.setAttribute('aria-label', fixedText(`第 ${active.index + 1} 条恢复码，已遮掩`, `Recovery code ${active.index + 1}, hidden`));
    }
    if (active.button.isConnected) {
      active.button.replaceChildren();
      appendStaticIcon(active.button, 'eye', 15);
      const label = fixedText('查看恢复码', 'Show recovery code');
      active.button.title = label;
      active.button.setAttribute('aria-label', label);
      active.button.setAttribute('aria-pressed', 'false');
    }
    if (runtime.bridge && runtime.ready && runtime.state === 'UNLOCKED') {
      runtime.bridge.releaseSecretLeaseV1(requestId(), runtime.pageEpoch, active.leaseId, () => {});
    }
  }

  function clearRecoveryActions(reason = 'navigation') {
    clearRecoveryReveal(reason);
    for (const field of ['pendingRecoveryCopy', 'pendingRecoveryMark']) {
      const pending = runtime[field];
      runtime[field] = '';
      if (pending && runtime.bridge && runtime.ready) {
        runtime.bridge.cancelRequestV1(requestId(), runtime.pageEpoch, pending, () => {});
      }
    }
    local.recoveryCopyTarget = null;
    runtime.recoveryMarkTarget = null;
  }

  function toggleRecoveryReveal(record, index, text, button) {
    const active = runtime.activeRecoveryReveal;
    if (active?.recordId === record.recordId && active.revision === record.revision && active.index === index) {
      clearRecoveryReveal();
      return;
    }
    if (!runtime.bridge || local.pendingRecoveryReveal || !text.isConnected || !button.isConnected ||
        !recoveryTargetCurrent({recordId: record.recordId, revision: record.revision, index,
          page: runtime.pageEpoch, session: runtime.sessionEpoch})) return;
    clearRecoveryReveal('navigation');
    const id = requestId();
    const target = {recordId: record.recordId, revision: record.revision, index, text, button,
      page: runtime.pageEpoch, session: runtime.sessionEpoch};
    local.pendingRecoveryReveal = id;
    local.recoveryRevealTarget = target;
    runtime.bridge.revealRecoveryCodeV1(id, target.page, target.session, target.recordId, target.revision, index,
      (ack) => {
        if (local.pendingRecoveryReveal !== id || (ack?.accepted === true && ack.errorCode === 'OK')) return;
        local.pendingRecoveryReveal = '';
        local.recoveryRevealTarget = null;
        handleRecordActionError(ack?.errorCode || 'INTERNAL_FAILURE');
      });
  }

  function onRecoveryCodeRevealed(request, page, session, errorCode, _argument, _retry, result) {
    const target = local.recoveryRevealTarget;
    if (request !== local.pendingRecoveryReveal || !recoveryTargetCurrent(target) ||
        target.page !== page || target.session !== session || !target.text.isConnected || !target.button.isConnected) {
      releaseReturnedLease(result);
      return;
    }
    local.pendingRecoveryReveal = '';
    local.recoveryRevealTarget = null;
    if (errorCode !== 'OK') {
      releaseReturnedLease(result);
      handleRecordActionError(errorCode);
      return;
    }
    const lease = normalizeSecretLease(result);
    if (!lease || !lease.value || lease.longFields.length) {
      releaseReturnedLease(result);
      handleRecordActionError('INTERNAL_FAILURE');
      return;
    }
    try {
      window.pdmSensitiveDom.bindLease(lease.secretLeaseId, 'REVEAL', lease.expiresInMs, [target.text], false);
      target.text.textContent = lease.value;
      target.text.setAttribute('aria-label', fixedText(`第 ${target.index + 1} 条恢复码，已显示`, `Recovery code ${target.index + 1}, visible`));
      target.button.replaceChildren();
      appendStaticIcon(target.button, 'eye-closed', 15);
      const label = fixedText('隐藏恢复码', 'Hide recovery code');
      target.button.title = label;
      target.button.setAttribute('aria-label', label);
      target.button.setAttribute('aria-pressed', 'true');
      runtime.activeRecoveryReveal = {...target, leaseId: lease.secretLeaseId};
    } catch (_error) {
      releaseReturnedLease(result);
      target.text.textContent = '••••••••';
      handleRecordActionError('INTERNAL_FAILURE');
    } finally {
      lease.value = '';
      if (result && typeof result === 'object') result.value = '';
    }
  }

  function copyRecoveryCode(record, index) {
    if (!runtime.bridge || runtime.pendingRecoveryCopy || !recoveryTargetCurrent({
      recordId: record.recordId, revision: record.revision, index,
      page: runtime.pageEpoch, session: runtime.sessionEpoch,
    })) return;
    const id = requestId();
    runtime.pendingRecoveryCopy = id;
    local.recoveryCopyTarget = {recordId: record.recordId, revision: record.revision, index};
    runtime.bridge.copyRecoveryCodeV1(id, runtime.pageEpoch, runtime.sessionEpoch, record.recordId, record.revision, index,
      (ack) => {
        if (runtime.pendingRecoveryCopy !== id || (ack?.accepted === true && ack.errorCode === 'OK')) return;
        runtime.pendingRecoveryCopy = '';
        local.recoveryCopyTarget = null;
        handleRecordActionError(ack?.errorCode || 'INTERNAL_FAILURE');
      });
  }

  function onRecoveryCodeCopied(request, page, session, errorCode, _argument, _retry, result) {
    const target = local.recoveryCopyTarget;
    if (request !== runtime.pendingRecoveryCopy || !recoveryTargetCurrent({...target, page, session})) return;
    local.recoveryCopyTarget = null;
    onRecordCopied('pendingRecoveryCopy', 'RECOVERY_CODE', 'vault.detail.recovery',
      request, page, session, errorCode, result);
  }

  function recoveryFollowSurface(intent) {
    if (intent.view === 'SPLIT') {
      const scroller = byId('split-list');
      return [scroller, scroller?.querySelector('.split-item.active')];
    }
    const detail = document.querySelector(
      `#view-list .list-item[data-id="${intent.recordId}"] > .item-detail`
    );
    return [document.querySelector('.content'),
      detail?.querySelector('.recovery-code-list')?.children[intent.index]];
  }

  function recoveryFollowCurrent(intent) {
    return intent && runtime.state === 'UNLOCKED' && runtime.ready && !document.hidden &&
      state.currentNav === 'vault' && runtime.pageEpoch === intent.page &&
      runtime.sessionEpoch === intent.session && runtime.vaultView === intent.view &&
      runtime.vaultQuery === intent.query && runtime.vaultFilter === intent.filter &&
      runtime.vaultSort === intent.sort && runtime.selectedRecordId === intent.recordId &&
      runtime.selectedRevision === intent.revision &&
      runtime.selectedDetails?.revision === intent.revision &&
      (intent.view === 'SPLIT' ? state.splitSelectedId : state.expandedId) === intent.recordId;
  }

  function recoveryFollowVisible(intent) {
    const [scroller, target] = recoveryFollowSurface(intent);
    if (!scroller?.isConnected || !target?.isConnected) return false;
    const bounds = scroller.getBoundingClientRect();
    const row = target.getBoundingClientRect();
    return row.bottom > bounds.top && row.top < bounds.bottom;
  }

  function restoreRecoveryFollow(intent) {
    if (!recoveryFollowCurrent(intent)) return;
    const [scroller, codeRow] = recoveryFollowSurface(intent);
    if (!scroller?.isConnected || !codeRow?.isConnected) return;
    let target = codeRow;
    if (intent.view === 'LIST') {
      const card = document.querySelector(`#view-list .list-item[data-id="${intent.recordId}"]`);
      if (card?.isConnected) {
        const cardBounds = card.getBoundingClientRect();
        if (cardBounds.bottom - cardBounds.top <= scroller.clientHeight) target = card;
      }
    }
    const bounds = scroller.getBoundingClientRect();
    const row = target.getBoundingClientRect();
    const top = bounds.top + scroller.clientTop;
    const bottom = top + scroller.clientHeight;
    if (row.top >= top && row.bottom <= bottom) return;
    scroller.scrollTop += row.top < top ? row.top - top : row.bottom - bottom;
  }

  function setRecoveryCodeUsed(record, index, used, button) {
    if (!runtime.bridge || runtime.pendingRecoveryMark || !recoveryTargetCurrent({
      recordId: record.recordId, revision: record.revision, index,
      page: runtime.pageEpoch, session: runtime.sessionEpoch,
    }) || !button?.isConnected) return;
    const id = requestId();
    runtime.pendingRecoveryMark = id;
    runtime.recoveryMarkTarget = {recordId: record.recordId, revision: record.revision, index, used, button};
    runtime.bridge.setRecoveryCodeUsedV1(id, runtime.pageEpoch, runtime.sessionEpoch,
      record.recordId, record.revision, index, used, (ack) => {
        if (runtime.pendingRecoveryMark !== id || (ack?.accepted === true && ack.errorCode === 'OK')) return;
        runtime.pendingRecoveryMark = '';
        runtime.recoveryMarkTarget = null;
        handleRecordActionError(ack?.errorCode || 'INTERNAL_FAILURE');
      });
  }

  function onRecoveryCodeUsed(request, page, session, errorCode, _argument, _retry, result) {
    const target = runtime.recoveryMarkTarget;
    if (request !== runtime.pendingRecoveryMark) {
      scrubRecordWriteResult(result);
      return;
    }
    if (!recoveryTargetCurrent({...target, page, session})) {
      runtime.pendingRecoveryMark = '';
      runtime.recoveryMarkTarget = null;
      if (runtime.state === 'UNLOCKED' && page === runtime.pageEpoch && session === runtime.sessionEpoch) {
        runtime.ratingVaultDirty = true;
        queueRatingRefresh();
      }
      scrubRecordWriteResult(result);
      return;
    }
    runtime.pendingRecoveryMark = '';
    runtime.recoveryMarkTarget = null;
    if (errorCode !== 'OK') {
      scrubRecordWriteResult(result);
      handleRecordActionError(errorCode);
      return;
    }
    const item = normalizeRecordWriteItem(result?.item);
    if (!item || item.recordId !== target.recordId || !isRevision(result.vaultRevision) ||
        !isRevision(result.healthRevision) || item.revision === target.revision ||
        item.favorite !== runtime.selectedDetails?.favorite) {
      scrubRecordWriteResult(result);
      handleRecordActionError('INTERNAL_FAILURE');
      return;
    }
    const details = runtime.selectedDetails;
    const usage = [...details.recoveryUsed];
    usage[target.index] = target.used;
    const nextDetails = Object.freeze({...details, revision: item.revision,
      recoveryUsed: Object.freeze(usage)});
    const detail = runtime.vaultView === 'SPLIT' ? byId('split-detail') :
      document.querySelector(`#view-list .list-item[data-id="${target.recordId}"] > .item-detail`);
    const interruptedReads = Array.from(detail?.querySelectorAll?.(
      '.detail-value.pdm-complete-field .btn-sm[aria-busy="true"]'
    ) || []);
    const follow = {recordId: item.recordId, index: target.index, revision: item.revision,
      page: runtime.pageEpoch, session: runtime.sessionEpoch, view: runtime.vaultView,
      query: runtime.vaultQuery, filter: runtime.vaultFilter, sort: runtime.vaultSort};
    const wasVisible = recoveryFollowVisible(follow);
    releaseActiveReveal('navigation');
    clearRecoveryActions('navigation');
    stopRecordTotp();
    cancelTotpCopy();
    cancelFieldReads('detail');
    runtime.selectedDetails = nextDetails;
    runtime.selectedRevision = item.revision;
    runtime.vaultItems = runtime.vaultItems.map((summary) => summary.recordId === item.recordId &&
      summary.revision === target.revision ? Object.freeze({...summary, revision: item.revision}) : summary);
    runtime.vaultRevision = result.vaultRevision;
    runtime.healthRevision = result.healthRevision;
    runtime.recoveryInvalidListRequest = runtime.pendingList;
    runtime.recoveryInvalidRatingRequest = runtime.pendingRatingLocation;
    runtime.recoveryFollow = wasVisible && recoveryFollowCurrent(follow) ? follow : null;
    const mark = target.button.isConnected ? target.button : detail?.querySelector(
      `[data-pdm-native-focus-key="vault-action:${target.recordId}:${runtime.vaultView === 'SPLIT' ? 'split-detail' : 'list-detail'}-recovery-${target.index}-mark"]`
    );
    const status = mark?.closest('.recovery-code-item')?.querySelector('.recovery-code-status');
    if (detail && mark && status) {
      detail.pdmSetDetailRecord?.(nextDetails);
      detail.pdmDetailIdentity = currentRecordDetailIdentity(nextDetails, runtime.vaultView === 'SPLIT');
      status.textContent = target.used ? fixedText('已标记已用', 'Marked used') :
        fixedText('未标记已用', 'Not marked used');
      mark.replaceChildren();
      appendStaticIcon(mark, target.used ? 'repeat' : 'check', 15);
      const label = target.used ? fixedText('撤销已用标记', 'Undo used mark') :
        fixedText('标记已用', 'Mark used');
      mark.title = label;
      mark.setAttribute('aria-label', label);
      if (nextDetails.hasTotp && !document.hidden) {
        const totp = detail.querySelector('.detail-value.totp');
        if (totp) startRecordTotp(nextDetails, totp.querySelector('.text'),
          totp.querySelector('.totp-ring'), totp.querySelector('.btn-sm'));
      }
      if (interruptedReads.length) window.queueMicrotask(() => {
        if (detail.pdmDetailIdentity !== currentRecordDetailIdentity(nextDetails,
            runtime.vaultView === 'SPLIT') || document.hidden) return;
        for (const button of interruptedReads) {
          if (button.isConnected) button.pdmActivateLongFieldRead?.();
        }
      });
    }
    runtime.ratingVaultDirty = runtime.ratingHealthDirty = true;
    queueRatingRefresh();
    showFixedToast(target.used ? '已标记已用' : '已撤销已用标记',
      target.used ? 'Marked used' : 'Used mark removed', 'success');
  }

  return {
    stopRecordTotp, startRecordTotp, requestRecordTotp, onRecordTotpCode, copyRecordTotp,
    onRecordTotpCopied, cancelTotpCopy, clearRecoveryActions, toggleRecoveryReveal,
    onRecoveryCodeRevealed, copyRecoveryCode, onRecoveryCodeCopied, recoveryFollowCurrent,
    recoveryFollowVisible, restoreRecoveryFollow, setRecoveryCodeUsed, onRecoveryCodeUsed,
  };
};
