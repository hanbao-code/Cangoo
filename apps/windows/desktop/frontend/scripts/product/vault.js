'use strict';

// 密码列表、详情请求、当前选择和评级变更后的刷新。
const createProductVault = ({
  runtime, requestId, cancelFieldReads, stopRecordTotp, cancelTotpCopy, releaseActiveReveal,
  clearRecoveryActions, byId, currentRecordForAction, isRevision, refreshControls, showErrorToast,
  normalizeVaultLocation, acknowledge, applyLocked, normalizeVaultPage, recoveryFollowCurrent,
  recoveryFollowVisible, activeEditModal, restoreRecoveryFollow, handleRecordActionError,
  normalizeRecordDetails, cancelHealthLocate, clearPendingSort, requestHealthSummary,
  renderM4Vault, setProductCurrentDatabaseInfo, updateEditRecoveryUi,
}) => {
  const local = {
    ratingRefreshQueued: false,
    ratingLocationKey: '',
  };

  function cancelPendingRecordDetails() {
    const pending = runtime.pendingDetails;
    if (pending) runtime.retiredDetailsRequest = pending;
    runtime.pendingDetails = '';
    runtime.pendingDetailsTarget = null;
    runtime.queuedDetailsTarget = null;
    if (pending && runtime.bridge && runtime.ready && runtime.pageEpoch > 0) {
      runtime.bridge.cancelRequestV1(
        requestId(),
        runtime.pageEpoch,
        pending,
        () => {},
      );
    }
  }

  function clearSelectedDetailContent() {
    runtime.recoveryFollow = null;
    cancelFieldReads('detail');
    cancelFieldReads('name');
    stopRecordTotp();
    cancelTotpCopy();
    releaseActiveReveal('navigation');
    clearRecoveryActions('navigation');
    runtime.selectedDetails = null;
    cancelPendingRecordDetails();
    document.querySelectorAll('#view-list .item-detail, #split-detail').forEach((detail) => {
      detail.replaceChildren();
      detail.pdmDetailIdentity = '';
      delete detail.pdmSetDetailRecord;
      delete detail.dataset.pdmDetailReady;
    });
  }

  function clearSelectedDetails() {
    clearSelectedDetailContent();
    runtime.selectedRecordId = 0;
    runtime.selectedRevision = '';
    state.expandedId = null;
    state.splitSelectedId = null;
  }

  function clearVaultAuthority() {
    runtime.pendingStrengthRetries.clear();
    runtime.pendingRatingLocation = local.ratingLocationKey = '';
    runtime.recoveryInvalidListRequest = runtime.recoveryInvalidRatingRequest = '';
    runtime.recoveryFollow = null;
    runtime.ratingVaultDirty = runtime.ratingHealthDirty = false;
    cancelHealthLocate();
    runtime.healthEditRecordId = 0;
    cancelFieldReads();
    for (const id of ['view-list', 'split-list']) {
      const list = byId(id);
      if (list) delete list.pdmRowsIdentity;
    }
    clearPendingSort();
    stopRecordTotp();
    runtime.pendingTotpCopy = '';
    runtime.recordTextModal = null;
    runtime.pendingFavoriteRecordId = 0;
    if (runtime.searchTimer) {
      window.clearTimeout(runtime.searchTimer);
      runtime.searchTimer = 0;
    }
    runtime.pendingList = '';
    runtime.pendingListKey = '';
    runtime.pendingFavorite = '';
    runtime.pendingReveal = '';
    runtime.revealTarget = null;
    runtime.pendingAccountCopy = '';
    runtime.pendingPasswordCopy = '';
    clearRecoveryActions('session_invalidated');
    runtime.pendingClipboardClear = '';
    clearSelectedDetails();
    runtime.retiredDetailsRequest = '';
    runtime.vaultItems = [];
    runtime.vaultCounts = {
      all: 0,
      favorite: 0,
      weak: 0,
      duplicate: 0,
      similar: 0,
    };
    runtime.vaultTotal = 0;
    runtime.vaultRevision = '';
    runtime.vaultNextCursor = '';
    runtime.vaultCursor = '';
    runtime.vaultCursorHistory = [];
  }

  function requestStrengthRetry(record) {
    record = currentRecordForAction(record);
    if (runtime.state !== 'UNLOCKED' || !runtime.ready || !runtime.bridge ||
        !record || !Number.isSafeInteger(record.recordId) || !isRevision(record.revision) ||
        runtime.pendingStrengthRetries.has(record.recordId)) return;
    const id = requestId();
    runtime.pendingStrengthRetries.set(record.recordId, id);
    refreshControls();
    runtime.bridge.retryRecordStrengthV1(id, runtime.pageEpoch, runtime.sessionEpoch,
      record.recordId, record.revision, (ack) => {
        if (ack?.accepted !== true) onStrengthRetried(id, runtime.pageEpoch, runtime.sessionEpoch,
          ack?.errorCode || 'INTERNAL_FAILURE', 0, 0, null);
      });
  }

  function onStrengthRetried(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    if (pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) return;
    const entry = [...runtime.pendingStrengthRetries].find(([_id, pending]) => pending === request);
    if (!entry) return;
    runtime.pendingStrengthRetries.delete(entry[0]);
    if (errorCode !== 'OK') showErrorToast(errorCode);
    else if (!result || result.recordId !== entry[0] || !isRevision(result.revision) ||
        !['WEAK', 'FAIR', 'STRONG', 'PENDING', 'CHECKING', 'FAILED'].includes(result.strength)) {
      showErrorToast('INTERNAL_FAILURE');
    }
    runtime.ratingVaultDirty = runtime.ratingHealthDirty = true;
    refreshControls();
    queueRatingRefresh();
  }

  function queueRatingRefresh() {
    if (local.ratingRefreshQueued) return;
    local.ratingRefreshQueued = true;
    Promise.resolve().then(() => {
      local.ratingRefreshQueued = false;
      if (runtime.state !== 'UNLOCKED' || !runtime.ready || document.hidden) return;
      if (state.currentNav === 'vault' && runtime.ratingVaultDirty &&
          !runtime.pendingList && !runtime.pendingRatingLocation) {
        runtime.ratingVaultDirty = false;
        if (!requestRatingVaultLocation()) requestVaultPage();
      }
      if (state.currentNav === 'security' && runtime.ratingHealthDirty &&
          !runtime.pendingHealthSummary && !runtime.pendingHealthOverview) {
        runtime.ratingHealthDirty = false;
        requestHealthSummary(true);
      }
    });
  }

  function requestRatingVaultLocation() {
    if (!runtime.vaultCursor || !globalSearchFits(runtime.vaultQuery)) return false;
    const anchor = runtime.vaultItems.find(item => item.recordId === runtime.selectedRecordId)
      || runtime.vaultItems[0];
    if (!anchor) {
      resetVaultPagePosition(true);
      return false;
    }
    const id = requestId();
    runtime.pendingRatingLocation = id;
    local.ratingLocationKey = currentVaultRequestKey();
    runtime.bridge.locateVaultAnchorV1(id, runtime.pageEpoch, runtime.sessionEpoch,
      anchor.recordId, runtime.vaultQuery, runtime.vaultFilter, runtime.vaultSort, (ack) => {
        if (ack?.accepted !== true) onRatingVaultLocated(id, runtime.pageEpoch, runtime.sessionEpoch,
          ack?.errorCode || 'INTERNAL_FAILURE', 0, 0, null);
      });
    return true;
  }

  function onRatingVaultLocated(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    if (request !== runtime.pendingRatingLocation ||
        pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) return;
    if (request === runtime.recoveryInvalidRatingRequest) {
      runtime.recoveryInvalidRatingRequest = '';
      runtime.pendingRatingLocation = local.ratingLocationKey = '';
      scrubVaultPageResult(result?.page);
      runtime.ratingVaultDirty = true;
      queueRatingRefresh();
      return;
    }
    const key = local.ratingLocationKey;
    runtime.pendingRatingLocation = local.ratingLocationKey = '';
    if (key !== currentVaultRequestKey()) {
      scrubVaultPageResult(result?.page);
      queueRatingRefresh();
      return;
    }
    const location = errorCode === 'OK' ? normalizeVaultLocation(result) : null;
    if (location) {
      runtime.vaultCursor = location.cursor;
      runtime.vaultCursorHistory = [...location.cursorHistory];
      runtime.pendingList = request;
      runtime.pendingListKey = currentVaultRequestKey();
      onVaultListed(request, pageEpoch, sessionEpoch, 'OK', 0, 0, result.page);
    } else if (errorCode === 'NOT_FOUND' || errorCode === 'INVALID_ARGUMENT') {
      resetVaultPagePosition(true);
      requestVaultPage();
    } else {
      runtime.vaultError = errorCode === 'OK' ? 'INTERNAL_FAILURE' : errorCode;
      renderM4Vault();
    }
    queueRatingRefresh();
  }

  function selectVaultRecord(summary, splitMode) {
    summary = currentRecordForAction(summary);
    if (runtime.state !== 'UNLOCKED') return;
    if (
      !splitMode &&
      runtime.selectedRecordId === summary.recordId &&
      state.expandedId === summary.recordId
    ) {
      cancelPendingRecordDetails();
      clearSelectedDetails();
      renderM4Vault();
      return;
    }
    const target = Object.freeze({
      recordId: summary.recordId,
      revision: summary.revision,
      splitMode: Boolean(splitMode),
    });
    if (runtime.retiredDetailsRequest) {
      runtime.queuedDetailsTarget = target;
      renderM4Vault();
      return;
    }
    if (runtime.pendingDetails) {
      runtime.queuedDetailsTarget = target;
      runtime.bridge.cancelRequestV1(
        requestId(),
        runtime.pageEpoch,
        runtime.pendingDetails,
        () => {},
      );
      renderM4Vault();
      return;
    }
    requestRecordDetails(summary, splitMode);
  }

  function resetVaultPagePosition(preserveSelection = false) {
    runtime.vaultCursor = '';
    runtime.vaultCursorHistory = [];
    runtime.vaultNextCursor = '';
    if (!preserveSelection) clearSelectedDetails();
  }

  function currentVaultRequestKey() {
    return JSON.stringify([
      runtime.vaultQuery,
      runtime.vaultFilter,
      runtime.vaultSort,
      runtime.vaultCursor,
    ]);
  }

  function scrubVaultPageResult(result) {
    if (!result || !Array.isArray(result.items)) return;
    for (const item of result.items) {
      if (item && typeof item === 'object') {
        item.accountDisplay = '';
      }
    }
  }

  function requestVaultPage() {
    if (
      !globalSearchFits(runtime.vaultQuery) ||
      runtime.state !== 'UNLOCKED' ||
      !runtime.ready ||
      !runtime.bridge ||
      runtime.pendingList
    ) {
      return;
    }
    if (runtime.healthRescanVaultDirty) resetVaultPagePosition(true);
    const id = requestId();
    runtime.pendingList = id;
    if (runtime.healthRescanVaultDirty) runtime.healthRescanVaultRequest = id;
    runtime.pendingListKey = currentVaultRequestKey();
    if (runtime.vaultItems.length === 0) renderM4Vault();
    runtime.bridge.listVaultSummariesV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      runtime.vaultQuery,
      runtime.vaultFilter,
      runtime.vaultSort,
      runtime.vaultCursor,
      100,
      (ack) => {
        if (!acknowledge(ack, 'pendingList', id)) {
          renderM4Vault();
        }
      },
    );
  }

  function requestRecordDetails(summary, splitMode = false) {
    if (
      runtime.state !== 'UNLOCKED' ||
      !runtime.ready ||
      !runtime.bridge ||
      runtime.pendingDetails ||
      runtime.retiredDetailsRequest
    ) {
      return;
    }
    const id = requestId();
    runtime.pendingDetails = id;
    runtime.pendingDetailsTarget = Object.freeze({
      recordId: summary.recordId,
      revision: summary.revision,
      splitMode: Boolean(splitMode),
    });
    renderM4Vault();
    runtime.bridge.getRecordDetailsV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      summary.recordId,
      summary.revision,
      (ack) => {
        if (
          runtime.pendingDetails === id &&
          (!ack || ack.accepted !== true || ack.errorCode !== 'OK')
        ) {
          runtime.pendingDetails = '';
          runtime.pendingDetailsTarget = null;
          const queued = runtime.queuedDetailsTarget;
          runtime.queuedDetailsTarget = null;
          if (queued) {
            const next = runtime.vaultItems.find(
              (item) => item.recordId === queued.recordId && item.revision === queued.revision,
            );
            if (next) requestRecordDetails(next, queued.splitMode);
          } else {
            showErrorToast(ack && ack.errorCode);
            renderM4Vault();
          }
        }
      },
    );
  }

  function loadNextVaultPage() {
    if (
      !globalSearchFits(runtime.vaultQuery) ||
      runtime.pendingList ||
      !runtime.vaultNextCursor
    ) {
      return;
    }
    runtime.vaultCursorHistory.push(runtime.vaultCursor);
    runtime.vaultCursor = runtime.vaultNextCursor;
    runtime.vaultNextCursor = '';
    clearSelectedDetails();
    requestVaultPage();
  }

  function loadPreviousVaultPage() {
    if (
      !globalSearchFits(runtime.vaultQuery) ||
      runtime.pendingList ||
      runtime.vaultCursorHistory.length === 0
    ) {
      return;
    }
    runtime.vaultCursor = runtime.vaultCursorHistory.pop();
    runtime.vaultNextCursor = '';
    clearSelectedDetails();
    requestVaultPage();
  }

  function queueVaultReload() {
    if (runtime.searchTimer) {
      window.clearTimeout(runtime.searchTimer);
    }
    runtime.searchTimer = 0;
    if (!globalSearchFits(runtime.vaultQuery)) return;
    runtime.searchTimer = window.setTimeout(() => {
      runtime.searchTimer = 0;
      if (runtime.pendingList) {
        queueVaultReload();
        return;
      }
      resetVaultPagePosition();
      requestVaultPage();
    }, 120);
  }

  function onVaultListed(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingList ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch
    ) {
      if (request === runtime.recoveryInvalidListRequest) runtime.recoveryInvalidListRequest = '';
      scrubVaultPageResult(result);
      return;
    }
    if (request === runtime.recoveryInvalidListRequest) {
      runtime.recoveryInvalidListRequest = '';
      runtime.pendingList = runtime.pendingListKey = '';
      if (runtime.healthRescanVaultRequest === request) runtime.healthRescanVaultRequest = '';
      scrubVaultPageResult(result);
      runtime.ratingVaultDirty = true;
      queueRatingRefresh();
      return;
    }
    const completedKey = runtime.pendingListKey;
    runtime.pendingList = '';
    queueRatingRefresh();
    runtime.pendingListKey = '';
    if (errorCode === 'INVALID_ARGUMENT' && runtime.vaultCursor &&
        completedKey === currentVaultRequestKey() && runtime.vaultItems.length) {
      runtime.ratingVaultDirty = true;
      queueRatingRefresh();
      return;
    }
    if (completedKey !== currentVaultRequestKey()) {
      scrubVaultPageResult(result);
      queueVaultReload();
      renderM4Vault();
      return;
    }
    if (errorCode !== 'OK') {
      renderM4Vault();
      if (
        errorCode === 'SESSION_REQUIRED' ||
        errorCode === 'STALE_SESSION' ||
        errorCode === 'STALE_PAGE'
      ) {
        applyLocked('session_invalidated');
        return;
      }
      showErrorToast(errorCode);
      return;
    }
    const page = normalizeVaultPage(result);
    scrubVaultPageResult(result);
    if (!page) {
      showErrorToast('INTERNAL_FAILURE');
      renderM4Vault();
      return;
    }
    const follow = runtime.recoveryFollow;
    const shouldFollow = recoveryFollowCurrent(follow) && recoveryFollowVisible(follow) &&
      page.items.some((item) => item.recordId === follow.recordId && item.revision === follow.revision);
    runtime.recoveryFollow = null;
    runtime.vaultItems = page.items;
    runtime.vaultTotal = page.total;
    runtime.vaultNextCursor = page.nextCursor;
    runtime.vaultCounts = page.counts;
    runtime.vaultRevision = page.vaultRevision;
    if (request === runtime.healthRescanVaultRequest) {
      runtime.healthRescanVaultDirty = false;
      runtime.healthRescanVaultRequest = '';
    }
    if (runtime.selectedRecordId && !page.items.some((item) => item.recordId === runtime.selectedRecordId)) {
      clearSelectedDetails();
    }
    if (state.currentNav === 'settings') {
      setProductCurrentDatabaseInfo();
    }
    if (activeEditModal() && runtime.editConflict) {
      const latest = runtime.vaultItems.find(
        (item) => item.recordId === runtime.editRecordId,
      );
      runtime.editReloadRevision = latest ? latest.revision : '';
      updateEditRecoveryUi();
    }
    const selected = runtime.vaultItems.find((item) => item.recordId === runtime.selectedRecordId);
    if (selected && runtime.selectedDetails?.recordId === selected.recordId &&
        runtime.selectedDetails.revision === selected.revision &&
        (runtime.selectedDetails.strength !== selected.strength ||
          runtime.selectedDetails.updatedDate !== selected.updatedDate)) {
      runtime.selectedDetails = Object.freeze({...runtime.selectedDetails,
        strength: selected.strength, updatedDate: selected.updatedDate});
    }
    if (selected && !runtime.pendingDetails && (!runtime.selectedDetails || runtime.selectedDetails.revision !== selected.revision)) {
      clearSelectedDetailContent();
      runtime.selectedRevision = selected.revision;
      requestRecordDetails(selected, runtime.vaultView === 'SPLIT');
    } else {
      renderM4Vault();
      if (shouldFollow) restoreRecoveryFollow(follow);
    }
    refreshControls();
  }

  function onRecordDetails(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request === runtime.retiredDetailsRequest &&
      pageEpoch === runtime.pageEpoch &&
      sessionEpoch === runtime.sessionEpoch
    ) {
      runtime.retiredDetailsRequest = '';
      if (result && typeof result === 'object') {
        result.account = '';
        result.notes = '';
      }
      const queued = runtime.queuedDetailsTarget;
      runtime.queuedDetailsTarget = null;
      const next = queued && runtime.vaultItems.find(
        (item) => item.recordId === queued.recordId && item.revision === queued.revision,
      );
      if (next) requestRecordDetails(next, queued.splitMode);
      else renderM4Vault();
      return;
    }
    if (
      request !== runtime.pendingDetails ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch
    ) {
      if (result && typeof result === 'object') {
        result.account = '';
        result.notes = '';
      }
      return;
    }
    const target = runtime.pendingDetailsTarget;
    runtime.pendingDetails = '';
    runtime.pendingDetailsTarget = null;
    const queued = runtime.queuedDetailsTarget;
    runtime.queuedDetailsTarget = null;
    if (queued) {
      if (result && typeof result === 'object') {
        result.account = '';
        result.notes = '';
      }
      const next = runtime.vaultItems.find(
        (item) => item.recordId === queued.recordId && item.revision === queued.revision,
      );
      if (next) requestRecordDetails(next, queued.splitMode);
      else renderM4Vault();
      return;
    }
    if (!target) {
      if (result && typeof result === 'object') {
        result.account = '';
        result.notes = '';
      }
      return;
    }
    if (errorCode !== 'OK') {
      const missing = errorCode === 'NOT_FOUND';
      const conflict = errorCode === 'REVISION_CONFLICT';
      const latest = runtime.vaultItems.find((item) => item.recordId === target.recordId);
      if (conflict && latest && latest.revision !== target.revision) {
        requestRecordDetails(latest, target.splitMode);
        return;
      }
      if (missing || conflict) {
        handleRecordActionError(errorCode);
        return;
      }
      renderM4Vault();
      if (
        errorCode === 'SESSION_REQUIRED' ||
        errorCode === 'STALE_SESSION' ||
        errorCode === 'STALE_PAGE'
      ) {
        applyLocked('session_invalidated');
        return;
      }
      showErrorToast(errorCode);
      return;
    }
    const details = normalizeRecordDetails(result);
    if (result && typeof result === 'object') {
      result.account = '';
      result.notes = '';
    }
    if (
      !details ||
      details.recordId !== target.recordId ||
      details.revision !== target.revision
    ) {
      renderM4Vault();
      showErrorToast('INTERNAL_FAILURE');
      return;
    }
    const summary = runtime.vaultItems.find(
      (item) => item.recordId === target.recordId && item.revision === target.revision,
    );
    if (!summary) {
      renderM4Vault();
      showErrorToast('INTERNAL_FAILURE');
      return;
    }
    clearSelectedDetails();
    runtime.selectedRecordId = target.recordId;
    runtime.selectedRevision = target.revision;
    runtime.selectedDetails = Object.freeze({...details, strength: summary.strength});
    if (target.splitMode) {
      state.splitSelectedId = target.recordId;
      state.expandedId = null;
    } else {
      state.expandedId = target.recordId;
      state.splitSelectedId = null;
    }
    renderM4Vault();
    refreshControls();
  }

  return {
    clearSelectedDetailContent, clearSelectedDetails, clearVaultAuthority, requestStrengthRetry,
    onStrengthRetried, queueRatingRefresh, onRatingVaultLocated, selectVaultRecord,
    resetVaultPagePosition, requestVaultPage, loadNextVaultPage, loadPreviousVaultPage,
    queueVaultReload, onVaultListed, onRecordDetails,
  };
};
