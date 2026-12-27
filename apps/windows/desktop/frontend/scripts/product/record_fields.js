'use strict';

// 校验记录和长字段，按请求与目标读取分片。
const createProductRecordFields = ({
  runtime, activeEditModal, requestId, errorText, showErrorToast, isRevision, isDateIso,
  hasExactKeys, showCreateFormError,
}) => {
  const local = {
    fieldReadQueue: [],
  };

  const RECORD_FIELDS = Object.freeze({
    PLATFORM: {id: 'mf-platform', key: 'platform', limit: 128, bytes: 512},
    ACCOUNT: {id: 'mf-account', key: 'account', limit: 512, bytes: 2048},
    PASSWORD: {id: 'mf-password', key: 'password', limit: 1024, bytes: 4096},
    NOTES: {id: 'mf-notes', key: 'notes', limit: 8192, bytes: 32768},
  });

  function normalizedLongFields(value, allowPassword = true) {
    if (!Array.isArray(value) || value.length > 4 || new Set(value).size !== value.length) return null;
    if (value.some((field) => !RECORD_FIELDS[field] || (!allowPassword && field === 'PASSWORD'))) return null;
    return Object.freeze([...value]);
  }

  function recordFieldCharacterCount(value, maximum) {
    // 按 Python 同样的 Unicode 码点计数，不为长备注生成逐字符数组；超限即停止。
    let count = 0;
    for (let offset = 0; offset < value.length; offset += value.codePointAt(offset) > 0xffff ? 2 : 1) {
      if (++count > maximum) return count;
    }
    return count;
  }

  function recordFieldFits(field, value) {
    if (typeof value !== 'string' || value.includes('\0')) return false;
    return recordFieldCharacterCount(value, RECORD_FIELDS[field].limit) <= RECORD_FIELDS[field].limit &&
      new TextEncoder().encode(value).length <= RECORD_FIELDS[field].bytes;
  }

  function fieldTargetValue(target) {
    return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
      ? target.value : target.textContent || '';
  }

  function setFieldTargetValue(target, value) {
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) target.value = value;
    else target.textContent = value;
  }

  function fieldReadIsCurrent(read) {
    if (!read || read.cancelled || runtime.state !== 'UNLOCKED' || !runtime.ready ||
        read.page !== runtime.pageEpoch || read.session !== runtime.sessionEpoch || !read.target.isConnected) return false;
    if (read.owner === 'editor') {
      return Boolean(activeEditModal() && runtime.editRecordId === read.recordId &&
        runtime.editRevision === read.revision && runtime.editLeaseId === read.leaseId);
    }
    if (read.owner === 'name') {
      return runtime.recordTextModal?.recordId === read.recordId && runtime.recordTextModal?.revision === read.revision;
    }
    return state.currentNav === 'vault' && runtime.selectedRecordId === read.recordId && runtime.selectedRevision === read.revision;
  }

  function releaseFieldRead(readId, page, session) {
    if (readId && runtime.bridge && runtime.ready && page === runtime.pageEpoch && session === runtime.sessionEpoch) {
      runtime.bridge.releaseRecordFieldReadV1(requestId(), page, session, readId, () => {});
    }
  }

  function cancelFieldReads(owner = '') {
    const matches = (read) => !owner || read.owner === owner;
    const cancelled = local.fieldReadQueue.filter(matches);
    local.fieldReadQueue = local.fieldReadQueue.filter((read) => !matches(read));
    if (runtime.fieldRead && matches(runtime.fieldRead)) {
      cancelled.push(runtime.fieldRead);
      runtime.fieldRead = null;
    }
    for (const read of cancelled) {
      read.cancelled = true;
      window.clearTimeout(read.timer);
      if (read.request && runtime.bridge && read.page === runtime.pageEpoch) {
        runtime.bridge.cancelRequestV1(requestId(), read.page, read.request, () => {});
      }
      releaseFieldRead(read.readId, read.page, read.session);
      if (!read.completed) setFieldTargetValue(read.target, '');
      if ('readOnly' in read.target) read.target.readOnly = read.wasReadOnly;
      read.target.removeAttribute('aria-busy');
      read.resolve(false);
    }
    if (cancelled.length) window.queueMicrotask(pumpFieldReads);
  }

  function readRecordField(record, field, target, owner, leaseId = '', completeField = null) {
    return new Promise((resolve) => {
      if (owner !== 'editor') record = currentRecordForAction(record);
      if (!runtime.bridge || local.fieldReadQueue.length >= 4) {
        resolve(false);
        return;
      }
      local.fieldReadQueue.push({
        recordId: record.recordId, revision: record.revision, field, target, owner,
        leaseId, page: runtime.pageEpoch, session: runtime.sessionEpoch,
        readId: '', offset: 0, request: '', timer: 0, cancelled: false, completed: false,
        wasReadOnly: Boolean(target.readOnly), resolve, onComplete: completeField,
        deadline: performance.now() + (owner === 'reveal' ? 30000 : 300000),
      });
      pumpFieldReads();
    });
  }

  function pumpFieldReads() {
    if (runtime.fieldRead) return;
    const read = local.fieldReadQueue.shift();
    if (!read) return;
    if (!fieldReadIsCurrent(read)) {
      read.resolve(false);
      window.queueMicrotask(pumpFieldReads);
      return;
    }
    runtime.fieldRead = read;
    setFieldTargetValue(read.target, '');
    read.target.dataset.pdmSensitive = 'true';
    read.target.setAttribute('aria-busy', 'true');
    if ('readOnly' in read.target) read.target.readOnly = true;
    read.timer = window.setTimeout(() => finishFieldRead(read, false, 'SECRET_LEASE_EXPIRED'),
      Math.max(1, read.deadline - performance.now()));
    requestFieldChunk(read);
  }

  function requestFieldChunk(read) {
    if (!fieldReadIsCurrent(read)) {
      finishFieldRead(read, false);
      return;
    }
    read.request = requestId();
    const sent = read.request;
    runtime.bridge.readRecordFieldChunkV1(sent, read.page, read.session,
      read.recordId, read.revision, read.field, read.leaseId, read.readId, read.offset,
      (ack) => {
        if (runtime.fieldRead === read && read.request === sent && (!ack || ack.accepted !== true)) {
          finishFieldRead(read, false, ack?.errorCode || 'INTERNAL_FAILURE');
        }
      });
  }

  async function finishFieldRead(read, success, errorCode = '') {
    if (runtime.fieldRead !== read) return;
    window.clearTimeout(read.timer);
    if (!success) {
      if (read.request && runtime.bridge && read.page === runtime.pageEpoch) {
        runtime.bridge.cancelRequestV1(requestId(), read.page, read.request, () => {});
      }
      releaseFieldRead(read.readId, read.page, read.session);
      setFieldTargetValue(read.target, '');
    }
    read.request = '';
    read.completed = success;
    read.target.removeAttribute('aria-busy');
    if ('readOnly' in read.target) read.target.readOnly = read.wasReadOnly;
    if (success && read.onComplete && fieldReadIsCurrent(read)) {
      try { await read.onComplete(read.target); }
      catch (_error) { success = false; errorCode = 'INTERNAL_FAILURE'; }
    }
    if (errorCode && fieldReadIsCurrent(read)) {
      if (read.owner === 'editor') showCreateFormError(errorText(errorCode));
      else showErrorToast(errorCode);
    }
    if (runtime.fieldRead === read) runtime.fieldRead = null;
    read.resolve(success && fieldReadIsCurrent(read));
    pumpFieldReads();
  }

  function onRecordFieldChunk(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    const read = runtime.fieldRead;
    if (!read || read.request !== request || read.page !== pageEpoch || read.session !== sessionEpoch || !fieldReadIsCurrent(read)) {
      if (result && typeof result === 'object') {
        result.text = '';
        releaseFieldRead(result.readId, pageEpoch, sessionEpoch);
      }
      if (read && read.request === request) finishFieldRead(read, false);
      return;
    }
    read.request = '';
    if (errorCode !== 'OK') {
      if (result) result.text = '';
      finishFieldRead(read, false, errorCode);
      return;
    }
    const text = result?.text;
    const characters = typeof text === 'string' ? recordFieldCharacterCount(text, 8192) : -1;
    const valid = typeof text === 'string' && characters <= 8192 &&
      new TextEncoder().encode(text).length <= 32768 && typeof result.readId === 'string' &&
      /^[A-Za-z0-9_-]{16,64}$/.test(result.readId) && (!read.readId || read.readId === result.readId) &&
      Number.isSafeInteger(result.nextOffset) && result.nextOffset === read.offset + characters &&
      typeof result.done === 'boolean' && (result.done || result.nextOffset > read.offset);
    if (!valid) {
      if (result) result.text = '';
      finishFieldRead(read, false, 'INTERNAL_FAILURE');
      return;
    }
    read.readId = result.readId;
    read.offset = result.nextOffset;
    setFieldTargetValue(read.target, fieldTargetValue(read.target) + text);
    result.text = '';
    if (result.done) finishFieldRead(read, true);
    else requestFieldChunk(read);
  }

  function currentRecordForAction(record) {
    const selected = runtime.selectedDetails;
    return selected && selected.recordId === record?.recordId &&
      selected.revision === runtime.selectedRevision ? selected : record;
  }

  function currentRecordDetailIdentity(details, splitMode = false) {
    if (!details || runtime.state !== 'UNLOCKED' || details.recordId !== runtime.selectedRecordId ||
        details.revision !== runtime.selectedRevision) return '';
    return [runtime.pageEpoch, runtime.sessionEpoch, details.recordId, details.revision, splitMode].join(':');
  }

  function normalizeVaultSummary(value) {
    const longFields = normalizedLongFields(value?.longFields, false);
    if (
      !longFields ||
      !value ||
      !Number.isSafeInteger(value.recordId) ||
      value.recordId < 1 ||
      !isRevision(value.revision) ||
      typeof value.platform !== 'string' ||
      !value.platform ||
      typeof value.accountDisplay !== 'string' ||
      !['WEAK', 'FAIR', 'STRONG', 'PENDING', 'CHECKING', 'FAILED'].includes(value.strength) ||
      typeof value.favorite !== 'boolean' ||
      !Number.isSafeInteger(value.duplicateGroup) ||
      value.duplicateGroup < 0 ||
      !Number.isSafeInteger(value.similarGroup) ||
      value.similarGroup < 0 ||
      typeof value.hasTotp !== 'boolean' ||
      !isDateIso(value.updatedDate) ||
      !isDateIso(value.passwordChangedDate)
    ) {
      return null;
    }
    return Object.freeze({
      recordId: value.recordId,
      revision: value.revision,
      platform: value.platform,
      accountDisplay: value.accountDisplay,
      longFields,
      strength: value.strength,
      favorite: value.favorite,
      duplicateGroup: value.duplicateGroup,
      similarGroup: value.similarGroup,
      hasTotp: value.hasTotp,
      updatedDate: value.updatedDate,
      passwordChangedDate: value.passwordChangedDate,
    });
  }

  function normalizeVaultPage(result) {
    if (
      !result ||
      !Array.isArray(result.items) ||
      result.items.length > 100 ||
      !Number.isSafeInteger(result.total) ||
      result.total < 0 ||
      result.total > 100000 ||
      typeof result.nextCursor !== 'string' ||
      !/^[A-Za-z0-9_-]{0,128}$/.test(result.nextCursor) ||
      !isRevision(result.vaultRevision) ||
      !hasExactKeys(result.counts, ['all', 'duplicate', 'favorite', 'similar', 'weak'])
    ) {
      return null;
    }
    const countNames = ['all', 'favorite', 'weak', 'duplicate', 'similar'];
    for (const name of countNames) {
      const value = result.counts[name];
      if (
        !Number.isSafeInteger(value) ||
        value < 0 ||
        value > 100000
      ) {
        return null;
      }
    }
    const items = [];
    for (const value of result.items) {
      const summary = normalizeVaultSummary(value);
      if (!summary) return null;
      items.push(summary);
    }
    return Object.freeze({
      items,
      total: result.total,
      nextCursor: result.nextCursor,
      counts: Object.freeze({
        all: result.counts.all,
        favorite: result.counts.favorite,
        weak: result.counts.weak,
        duplicate: result.counts.duplicate,
        similar: result.counts.similar,
      }),
      vaultRevision: result.vaultRevision,
    });
  }

  function normalizeVaultLocation(result) {
    if (!hasExactKeys(result, ['cursor', 'cursorHistory', 'page']) ||
        typeof result.cursor !== 'string' || !/^[A-Za-z0-9_-]{0,128}$/.test(result.cursor) ||
        !Array.isArray(result.cursorHistory) || result.cursorHistory.length > 999) return null;
    if (result.cursorHistory.some((cursor) => typeof cursor !== 'string' || !/^[A-Za-z0-9_-]{0,128}$/.test(cursor))) return null;
    const page = normalizeVaultPage(result.page);
    return page ? Object.freeze({page, cursor: result.cursor, cursorHistory: Object.freeze([...result.cursorHistory])}) : null;
  }

  function normalizeRecordWriteItem(value) {
    if (!value || !Number.isSafeInteger(value.recordId) || value.recordId < 1 ||
        !isRevision(value.revision) || typeof value.favorite !== 'boolean') return null;
    return {recordId: value.recordId, revision: value.revision, favorite: value.favorite};
  }

  function normalizeRecordDetails(result) {
    const longFields = normalizedLongFields(result?.longFields, false);
    if (
      !longFields ||
      !result ||
      !Number.isSafeInteger(result.recordId) ||
      result.recordId < 1 ||
      !isRevision(result.revision) ||
      typeof result.platform !== 'string' ||
      !result.platform ||
      typeof result.account !== 'string' ||
      typeof result.notes !== 'string' ||
      typeof result.favorite !== 'boolean' ||
      !['WEAK', 'FAIR', 'STRONG', 'PENDING', 'CHECKING', 'FAILED'].includes(result.strength) ||
      typeof result.hasPassword !== 'boolean' ||
      typeof result.hasTotp !== 'boolean' ||
      !Array.isArray(result.recoveryUsed) || result.recoveryUsed.length > 128 ||
      result.recoveryUsed.some((used) => typeof used !== 'boolean') ||
      !isDateIso(result.updatedDate) ||
      !isDateIso(result.passwordChangedDate)
    ) {
      return null;
    }
    return Object.freeze({
      recordId: result.recordId,
      revision: result.revision,
      platform: result.platform,
      account: result.account,
      notes: result.notes,
      longFields,
      favorite: result.favorite,
      strength: result.strength,
      hasPassword: result.hasPassword,
      hasTotp: result.hasTotp,
      recoveryUsed: Object.freeze([...result.recoveryUsed]),
      updatedDate: result.updatedDate,
      passwordChangedDate: result.passwordChangedDate,
    });
  }

  function scrubRecordWriteResult(result) {
    if (result && typeof result === 'object') result.item = null;
  }

  return {
    normalizedLongFields, recordFieldCharacterCount, recordFieldFits, cancelFieldReads,
    readRecordField, onRecordFieldChunk, currentRecordForAction, currentRecordDetailIdentity,
    normalizeVaultSummary, normalizeVaultPage, normalizeVaultLocation, normalizeRecordWriteItem,
    normalizeRecordDetails, scrubRecordWriteResult,
  };
};
