'use strict';

// 记事列表、卡片、长正文与独立编辑入口。
const createProductNotes = ({
  runtime, isRevision, recordFieldCharacterCount, requestId, showErrorToast, byId,
  refreshControls, fixedText, focusKeyForElement, setEnabled, preserveProductFocus,
  showFixedToast, errorText, showI18nToast, applyLocked, closeDemoModal, openDemoModal,
  projectNoteSort,
}) => {
  const local = {
    noteListFocusKeys: [],
    noteListFocusGuard: null,
    noteFieldRead: null,
    noteDraft: null,
    noteEditReturnToOverview: false,
    noteEditRequestedId: 0,
    noteDelete: null,
    noteCreateReturnFocus: '',
    noteCreateCooldownTimer: 0,
    notePageTarget: 0,
  };

  function noteDeleteFocusKeys(noteId) {
    const index = runtime.noteItems.findIndex((item) => item.noteId === noteId);
    const neighbor = index >= 0
      ? (runtime.noteItems[index + 1] || runtime.noteItems[index - 1])
      : null;
    return neighbor
      ? [`note-action:${neighbor.noteId}:read`, 'note-sort-trigger', 'global-search']
      : ['note-sort-trigger', 'global-search'];
  }

  function clearSelectedNoteDetails() {
    cancelNoteFieldRead();
    runtime.pendingNoteDetails = '';
    if (runtime.selectedNoteDetails) {
      runtime.selectedNoteDetails.title = '';
      runtime.selectedNoteDetails.content = '';
    }
    runtime.selectedNoteId = 0;
    runtime.selectedNoteRevision = '';
    runtime.selectedNoteDetails = null;
    local.noteDraft = null;
    local.noteEditRequestedId = 0;
    local.noteEditReturnToOverview = false;
    state.expandedId = null;
  }

  function clearNoteAuthority() {
    if (runtime.noteSearchTimer) {
      window.clearTimeout(runtime.noteSearchTimer);
      runtime.noteSearchTimer = 0;
    }
    runtime.pendingNoteList = '';
    runtime.pendingNoteListKey = '';
    clearNoteListFocus();
    runtime.pendingNoteSave = '';
    runtime.pendingNoteFavorite = '';
    runtime.pendingNoteFavoriteId = 0;
    runtime.pendingNoteDeletePrepare = '';
    runtime.pendingNoteDeleteCommit = '';
    local.noteDelete = null;
    clearSelectedNoteDetails();
    for (const item of runtime.noteItems) {
      item.title = '';
      item.contentPreview = '';
    }
    runtime.noteItems = [];
    runtime.noteTotal = 0;
    runtime.noteAllCount = 0;
    runtime.noteFavoriteCount = 0;
    runtime.noteRevision = '';
    runtime.noteNextCursor = '';
    runtime.noteCursor = '';
    runtime.noteCursorHistory = [];
    runtime.notePageInvalidated = false;
    local.notePageTarget = 0;
    runtime.noteQuery = '';
    runtime.noteFilter = 'ALL';
    notes.splice(0, notes.length);
  }

  function normalizeNoteSummary(value) {
    const longFields = normalizedNoteLongFields(value?.longFields);
    const expectedKeys = ['contentPreview', 'favorite', 'longFields', 'noteId',
      'previewTruncated', 'revision', 'title', 'updatedDate'];
    if (
      !value ||
      typeof value !== 'object' ||
      JSON.stringify(Object.keys(value).sort()) !== JSON.stringify(expectedKeys) ||
      !Number.isSafeInteger(value.noteId) ||
      value.noteId < 1 ||
      !isRevision(value.revision) || !longFields ||
      typeof value.title !== 'string' ||
      (!longFields.includes('TITLE') && !noteFieldFits('TITLE', value.title)) ||
      (longFields.includes('TITLE') && !noteFieldFits('TITLE', value.title)) ||
      typeof value.contentPreview !== 'string' ||
      value.contentPreview.includes('\0') ||
      recordFieldCharacterCount(value.contentPreview, 160) > 160 ||
      new TextEncoder().encode(value.contentPreview).length > 640 ||
      typeof value.previewTruncated !== 'boolean' ||
      typeof value.favorite !== 'boolean' ||
      typeof value.updatedDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value.updatedDate)
    ) {
      return null;
    }
    return {
      noteId: value.noteId,
      revision: value.revision,
      title: value.title,
      contentPreview: value.contentPreview,
      previewTruncated: value.previewTruncated,
      longFields,
      favorite: value.favorite,
      updatedDate: value.updatedDate,
    };
  }

  function normalizeNotePage(value) {
    const counts = value?.counts;
    if (
      !value ||
      typeof value !== 'object' ||
      !Array.isArray(value.items) ||
      value.items.length > 100 ||
      !Number.isSafeInteger(value.total) ||
      value.total < value.items.length ||
      !counts || typeof counts !== 'object' ||
      JSON.stringify(Object.keys(counts).sort()) !== '["all","favorite"]' ||
      !Number.isSafeInteger(counts.all) || counts.all < value.total ||
      !Number.isSafeInteger(counts.favorite) || counts.favorite < 0 || counts.favorite > counts.all ||
      typeof value.nextCursor !== 'string' ||
      value.nextCursor.length > 128 ||
      !/^[A-Za-z0-9_-]*$/.test(value.nextCursor) ||
      !isRevision(value.noteRevision)
    ) {
      return null;
    }
    const items = [];
    const ids = new Set();
    for (const valueItem of value.items) {
      const item = normalizeNoteSummary(valueItem);
      if (!item || ids.has(item.noteId)) return null;
      ids.add(item.noteId);
      items.push(item);
    }
    return {
      items,
      total: value.total,
      counts: {all: counts.all, favorite: counts.favorite},
      nextCursor: value.nextCursor,
      noteRevision: value.noteRevision,
    };
  }

  function normalizeNoteDetails(value) {
    const longFields = normalizedNoteLongFields(value?.longFields);
    const expectedKeys = ['content', 'favorite', 'longFields', 'noteId', 'revision',
      'title', 'updatedDate'];
    if (
      !value ||
      typeof value !== 'object' ||
      JSON.stringify(Object.keys(value).sort()) !== JSON.stringify(expectedKeys) ||
      !Number.isSafeInteger(value.noteId) ||
      value.noteId < 1 ||
      !isRevision(value.revision) || !longFields ||
      typeof value.title !== 'string' || typeof value.content !== 'string' ||
      (!longFields.includes('TITLE') && !noteFieldFits('TITLE', value.title)) ||
      (!longFields.includes('CONTENT') && !noteFieldFits('CONTENT', value.content)) ||
      (longFields.includes('TITLE') && !noteFieldFits('TITLE', value.title)) ||
      (longFields.includes('CONTENT') && !noteFieldFits('CONTENT', value.content)) ||
      typeof value.favorite !== 'boolean' ||
      typeof value.updatedDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value.updatedDate)
    ) {
      return null;
    }
    return {
      noteId: value.noteId,
      revision: value.revision,
      title: value.title,
      content: value.content,
      longFields,
      favorite: value.favorite,
      updatedDate: value.updatedDate,
    };
  }

  function scrubNotePageResult(result) {
    if (!result || !Array.isArray(result.items)) return;
    for (const item of result.items) {
      if (!item || typeof item !== 'object') continue;
      item.title = '';
      item.contentPreview = '';
      item.longFields = [];
    }
  }

  function scrubNoteDetailsResult(result) {
    if (!result || typeof result !== 'object') return;
    result.title = '';
    result.content = '';
    result.longFields = [];
  }

  const NOTE_FIELDS = Object.freeze({
    TITLE: {key: 'title', limit: 256, bytes: 1024},
    CONTENT: {key: 'content', limit: 65536, bytes: 262144},
  });

  function normalizedNoteLongFields(value) {
    if (!Array.isArray(value) || value.length > 2 || new Set(value).size !== value.length) return null;
    if (value.some((field) => !NOTE_FIELDS[field])) return null;
    return Object.freeze([...value]);
  }

  function noteFieldFits(field, value) {
    const definition = NOTE_FIELDS[field];
    return Boolean(definition && typeof value === 'string' && !value.includes('\0') &&
      recordFieldCharacterCount(value, definition.limit) <= definition.limit &&
      new TextEncoder().encode(value).length <= definition.bytes);
  }

  function noteDraftDirty() {
    const draft = local.noteDraft;
    return Boolean(draft && (draft.title !== draft.originalTitle || draft.content !== draft.originalContent));
  }

  function cancelNoteFieldRead() {
    const read = local.noteFieldRead;
    local.noteFieldRead = null;
    runtime.pendingNoteFieldRead = '';
    if (!read) return;
    read.cancelled = true;
    if (read.request && runtime.bridge && read.page === runtime.pageEpoch) {
      runtime.bridge.cancelRequestV1(requestId(), read.page, read.request, () => {});
    }
    if (read.readId && runtime.bridge && read.page === runtime.pageEpoch && read.session === runtime.sessionEpoch) {
      runtime.bridge.releaseNoteFieldReadV1(requestId(), read.page, read.session, read.readId, () => {});
    }
  }

  function noteFieldReadCurrent(read) {
    return Boolean(read && !read.cancelled && runtime.state === 'UNLOCKED' &&
      local.noteFieldRead === read && read.page === runtime.pageEpoch &&
      read.session === runtime.sessionEpoch && runtime.selectedNoteId === read.noteId &&
      runtime.selectedNoteRevision === read.revision && runtime.selectedNoteDetails);
  }

  function syncNoteSummaryFromDetails(details) {
    const item = runtime.noteItems.find(
      (value) => value.noteId === details?.noteId,
    );
    if (!item || details.longFields.length) return;
    item.revision = details.revision;
    item.title = details.title;
    item.contentPreview = details.content.slice(0, 160);
    item.favorite = details.favorite;
    item.longFields = [...(details.summaryLongFields || [])];
    item.previewTruncated = (
      details.content.length > 160 || item.longFields.includes('TITLE')
    );
    item.updatedDate = details.updatedDate;
  }

  function readNoteField(details, field) {
    if (!details.longFields.includes(field) || local.noteFieldRead || !runtime.bridge) return;
    const read = {noteId: details.noteId, revision: details.revision, field,
      page: runtime.pageEpoch, session: runtime.sessionEpoch, readId: '', offset: 0,
      request: '', text: '', cancelled: false};
    local.noteFieldRead = read;
    requestNoteFieldChunk(read);
  }

  function requestNoteFieldChunk(read) {
    if (!noteFieldReadCurrent(read)) {
      cancelNoteFieldRead();
      return;
    }
    const id = requestId();
    read.request = id;
    runtime.pendingNoteFieldRead = id;
    runtime.bridge.readNoteFieldChunkV1(id, read.page, read.session, read.noteId,
      read.revision, read.field, read.readId, read.offset, (ack) => {
        if (noteFieldReadCurrent(read) && read.request === id && (!ack || ack.accepted !== true || ack.errorCode !== 'OK')) {
          finishNoteFieldRead(read, false, ack?.errorCode || 'INTERNAL_FAILURE');
        }
      });
  }

  function finishNoteFieldRead(read, success, errorCode = '') {
    if (local.noteFieldRead !== read) return;
    const details = runtime.selectedNoteDetails;
    local.noteFieldRead = null;
    runtime.pendingNoteFieldRead = '';
    if (read.readId && runtime.bridge && read.page === runtime.pageEpoch && read.session === runtime.sessionEpoch) {
      runtime.bridge.releaseNoteFieldReadV1(requestId(), read.page, read.session, read.readId, () => {});
    }
    if (success && details && details.noteId === read.noteId && details.revision === read.revision) {
      details[NOTE_FIELDS[read.field].key] = read.text;
      details.longFields = details.longFields.filter((field) => field !== read.field);
      if (local.noteEditRequestedId !== details.noteId) renderM4Notes();
      if (details.longFields.length) readNoteField(details, details.longFields[0]);
      else {
        syncNoteSummaryFromDetails(details);
        renderM4Notes();
      }
      return;
    }
    clearSelectedNoteDetails();
    if (errorCode) showErrorToast(errorCode);
    renderM4Notes();
  }

  function onNoteFieldChunk(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    const read = local.noteFieldRead;
    if (!read || read.request !== request || read.page !== pageEpoch || read.session !== sessionEpoch || !noteFieldReadCurrent(read)) {
      if (result && typeof result === 'object') {
        result.text = '';
        if (result.readId && runtime.bridge) runtime.bridge.releaseNoteFieldReadV1(requestId(), pageEpoch, sessionEpoch, result.readId, () => {});
      }
      return;
    }
    read.request = '';
    runtime.pendingNoteFieldRead = '';
    if (errorCode !== 'OK') {
      if (result) result.text = '';
      finishNoteFieldRead(read, false, errorCode);
      return;
    }
    const text = result?.text;
    const count = typeof text === 'string' ? recordFieldCharacterCount(text, 8192) : -1;
    const valid = typeof text === 'string' && count <= 8192 && new TextEncoder().encode(text).length <= 32768 &&
      typeof result.readId === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(result.readId) &&
      (!read.readId || read.readId === result.readId) && Number.isSafeInteger(result.nextOffset) &&
      result.nextOffset === read.offset + count && typeof result.done === 'boolean' &&
      (result.done || result.nextOffset > read.offset);
    if (!valid) {
      if (result) result.text = '';
      finishNoteFieldRead(read, false, 'INTERNAL_FAILURE');
      return;
    }
    read.readId = result.readId;
    read.offset = result.nextOffset;
    read.text += text;
    result.text = '';
    if (result.done) finishNoteFieldRead(read, true);
    else requestNoteFieldChunk(read);
  }

  function currentNoteRequestKey() {
    return JSON.stringify([
      runtime.pageEpoch,
      runtime.sessionEpoch,
      runtime.noteQuery,
      runtime.noteFilter,
      runtime.noteSort,
      runtime.noteCursor,
    ]);
  }

  function resetNotePagePosition() {
    runtime.noteCursor = '';
    runtime.noteNextCursor = '';
    runtime.noteCursorHistory = [];
    runtime.notePageInvalidated = false;
    local.notePageTarget = 0;
    clearSelectedNoteDetails();
  }

  function setNoteChipState() {
    projectNoteSort(runtime.noteSort);
    const all = byId('ncount-all'); if (all) all.textContent = String(runtime.noteAllCount);
    const favorite = byId('ncount-fav'); if (favorite) favorite.textContent = String(runtime.noteFavoriteCount);
    document.querySelectorAll('#page-notes .chip[data-nfilter]').forEach(
      (chip) => {
        const active = String(chip.dataset.nfilter || '').toUpperCase() === runtime.noteFilter;
        chip.classList.toggle('active', active);
        chip.setAttribute('aria-pressed', String(active));
      },
    );
  }

  function setProductNoteFilter(value) {
    if (runtime.state !== 'UNLOCKED' || noteWritePending()) return;
    if (noteDraftDirty()) {
      showUnsavedNoteWarning();
      return;
    }
    const normalized = String(value || '').toUpperCase();
    if (
      !['ALL', 'FAVORITE'].includes(normalized) ||
      normalized === runtime.noteFilter
    ) {
      return;
    }
    runtime.noteFilter = normalized;
    state.noteFilter = normalized.toLowerCase();
    resetNotePagePosition();
    queueNoteReload();
    setNoteChipState();
  }

  function acceptNoteAck(ack, pendingField, render) {
    if (ack && ack.accepted === true && ack.errorCode === 'OK') {
      return true;
    }
    runtime[pendingField] = '';
    if (pendingField === 'pendingNoteList') {
      runtime.pendingNoteListKey = '';
    }
    showErrorToast(ack && ack.errorCode);
    render();
    refreshControls();
    return false;
  }

  function noteCardText(value, fallback = '') {
    return escapeHtml(typeof value === 'string' ? value : fallback);
  }

  function noteCardElement(item) {
    const preparingEdit = local.noteEditRequestedId === item.noteId && local.noteEditReturnToOverview;
    const details = runtime.selectedNoteDetails?.noteId === item.noteId &&
      runtime.selectedNoteRevision === item.revision && !preparingEdit ? runtime.selectedNoteDetails : null;
    const draft = local.noteDraft?.noteId === item.noteId ? local.noteDraft : null;
    const reading = Boolean(runtime.pendingNoteDetails && runtime.selectedNoteId === item.noteId && !preparingEdit);
    const open = Boolean(details || reading);
    const editing = Boolean(draft);
    const title = draft?.title ?? details?.title ?? item.title;
    const content = draft?.content ?? details?.content ?? item.contentPreview;
    const loadingField = details?.longFields?.[0] || '';
    const card = document.createElement('article');
    card.setAttribute('role', 'group');
    card.className = `note-card${open ? ' is-open' : ''}${editing ? ' is-editing' : ''}`;
    card.dataset.id = String(item.noteId);
    card.dataset.pdmSensitive = 'true';
    card.dataset.previewTruncated = String(item.previewTruncated || item.longFields.length > 0);
    if (editing && runtime.pendingNoteSave) {
      card.tabIndex = -1;
      card.dataset.pdmNativeFocusKey = `note-action:${item.noteId}:pending`;
    }
    if (preparingEdit) card.setAttribute('aria-busy', 'true');
    let body = `
      <div class="note-card-preview" data-pdm-sensitive="true">${noteCardText(item.contentPreview)}</div>
      <div class="note-card-actions"><button type="button" class="btn-link" data-note-card-action="read">${escapeHtml(t('notes.cards.read'))}</button></div>`;
    if (reading) {
      body = `<div class="note-card-body" tabindex="0" aria-busy="true" data-pdm-sensitive="true">${escapeHtml(fixedText('正在读取记事…', 'Loading note…'))}</div>`;
    } else if (details && !editing) {
      body = `
        <div class="note-card-body" tabindex="0" data-pdm-sensitive="true" ${loadingField ? 'aria-busy="true"' : ''}>${noteCardText(loadingField ? fixedText('正在读取完整内容…', 'Loading full content…') : content)}</div>
        <div class="note-card-actions"><button type="button" class="btn-link" data-note-card-action="back" hidden>${escapeHtml(t('notes.cards.back'))}</button></div>`;
    } else if (editing) {
      const dirty = noteDraftDirty();
      const feedbackId = `note-form-feedback-${item.noteId}`;
      body = `
        <div class="note-card-editor">
          <input class="input" value="${noteCardText(title)}" aria-label="${escapeHtml(t('notes.input.title'))}" aria-describedby="${feedbackId}" data-note-card-input="title" data-pdm-sensitive="true">
          <textarea aria-label="${escapeHtml(t('notes.input.content'))}" aria-describedby="${feedbackId}" data-note-card-input="content" data-pdm-sensitive="true">${noteCardText(content)}</textarea>
          <div class="note-form-feedback" id="${feedbackId}" role="status"></div>
        </div>
          <div class="note-card-actions"><button type="button" class="btn btn-danger btn-sm" data-note-card-action="delete">${escapeHtml(t('notes.button.delete'))}</button><span class="note-card-actions-spacer"></span><button type="button" class="btn btn-sm" data-note-card-action="cancel">${escapeHtml(t('dialog.button.cancel'))}</button><button type="button" class="btn btn-primary btn-sm" data-note-card-action="save" ${dirty && !runtime.pendingNoteSave && !runtime.pendingNoteFavorite ? '' : 'disabled'}>${escapeHtml(t('notes.button.save'))}</button></div>`;
    }
    card.innerHTML = `
      <div class="note-card-heading"><h2 class="note-card-title" data-pdm-sensitive="true">${noteCardText(title)}</h2><button type="button" class="note-card-favorite ${item.favorite ? 'active' : ''}" aria-pressed="${String(item.favorite)}" aria-label="${escapeHtml(t('dialog.label.favorite'))}" data-note-card-action="favorite">${svgIcon('star', 18)}</button></div>
      ${body}
      <footer class="note-card-footer"><span data-pdm-sensitive="true">${escapeHtml(t('notes.cards.updated'))} ${noteCardText(item.updatedDate)}</span>${editing || reading ? '' : `<button type="button" class="note-card-edit" data-note-card-action="edit">${svgIcon('pencil', 16)} ${escapeHtml(t('vault.button.edit'))}</button>`}</footer>`;
    const cardTitle = card.querySelector('.note-card-title');
    if (cardTitle) {
      cardTitle.id = `note-card-title-${item.noteId}`;
      card.setAttribute('aria-labelledby', cardTitle.id);
    }
    card.querySelectorAll('button,[tabindex],input,textarea').forEach((element) => {
      // 旧编辑按钮在重读期间暂时消失。只让同一条记事的等待区承接原焦点。
      const keepEditFocus = reading && element.classList.contains('note-card-body') &&
        focusKeyForElement(document.activeElement) === `note-action:${item.noteId}:edit`;
      const action = element.dataset.noteCardAction || element.dataset.noteCardInput ||
        (keepEditFocus ? 'edit' : 'body');
      element.dataset.pdmNativeFocusKey = `note-action:${item.noteId}:${action}`;
    });
    card.querySelectorAll('[data-note-card-input]').forEach((input) => input.addEventListener('input', () => {
      if (!local.noteDraft || local.noteDraft.noteId !== item.noteId) return;
      local.noteDraft[input.dataset.noteCardInput] = input.value;
      const feedback = card.querySelector('.note-form-feedback');
      if (feedback) feedback.textContent = '';
      input.removeAttribute('aria-invalid');
      const save = card.querySelector('[data-note-card-action="save"]');
      if (save) setEnabled(save, noteDraftDirty() && !runtime.pendingNoteSave && !runtime.pendingNoteFavorite);
    }));
    card.querySelectorAll('[data-note-card-action]').forEach((button) => button.addEventListener('click', () => {
      const action = button.dataset.noteCardAction;
      if (action === 'read') activateNote(item);
      else if (action === 'back') closeNoteCard();
      else if (action === 'cancel') cancelNoteEdit();
      else if (action === 'edit') beginNoteEdit(item);
      else if (action === 'save') saveNoteCard();
      else if (action === 'favorite') requestNoteFavorite(item, !item.favorite);
      else if (action === 'delete') openDeleteNoteDialog(item);
    }));
    return card;
  }

  function notePager(container) {
    if (runtime.noteTotal <= 100) return;
    const footer = document.createElement('div');
    footer.className = 'detail-footer';
    footer.innerHTML = `<span class="detail-time">${escapeHtml(fixedText(`共 ${runtime.noteTotal} 条`, `${runtime.noteTotal} notes`))}</span>`;
    const actions = document.createElement('div');
    actions.className = 'detail-buttons';
    for (const [direction, enabled, key, label, handler] of [
      ['previous', Boolean(runtime.noteCursorHistory.length), 'previous', fixedText('上一页', 'Previous'), loadPreviousNotePage],
      ['next', (runtime.noteCursorHistory.length + 1) * 100 < runtime.noteTotal, 'next', fixedText('下一页', 'Next'), loadNextNotePage],
    ]) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'btn btn-sm'; button.textContent = label;
      button.disabled = !enabled || Boolean(runtime.pendingNoteList);
      button.dataset.pdmNotePager = direction;
      button.dataset.pdmNativeFocusKey = `note-page:${key}`;
      button.addEventListener('click', handler);
      actions.append(button);
    }
    footer.append(actions); container.append(footer);
  }

  function patchNoteCard(noteId) {
    setNoteChipState();
    const item = runtime.noteItems.find((value) => value.noteId === noteId);
    const grid = byId('notes-list')?.querySelector('.notes-cards');
    const oldCard = grid?.querySelector(`:scope > .note-card[data-id="${noteId}"]`);
    if (!item || !grid || !oldCard) { renderM4Notes(); return; }
    preserveProductFocus(grid, () => oldCard.replaceWith(noteCardElement(item)));
    const card = grid.querySelector(`:scope > .note-card[data-id="${noteId}"]`);
    if (
      runtime.pendingNoteSave
      && card instanceof HTMLElement
      && card.contains(document.activeElement)
    ) {
      card.focus({preventScroll: true});
    }
    window.requestAnimationFrame(() => window.pdmLayoutNotesCards?.(byId('notes-list')));
    refreshControls();
  }

  function invalidateNotePages() {
    runtime.notePageInvalidated = true;
  }

  function renderM4NotesBody() {
    const wrap = byId('notes-list');
    if (!wrap) return;
    byId('page-notes')?.classList.add('pdm-m4-notes-cards');
    setNoteChipState();
    if (state.currentNav === 'notes') syncGlobalSearchStatus(runtime.noteTotal, runtime.noteQuery);
    wrap.replaceChildren();
    if (runtime.state !== 'UNLOCKED') {
      wrap.innerHTML = `<div class="empty-state"><div class="icon">${svgIcon('lock', 40)}</div><div>${escapeHtml(t('startup.empty.notes'))}</div></div>`;
      return;
    }
    if (runtime.pendingNoteList && !runtime.noteItems.length) {
      wrap.innerHTML = `<div class="empty-state"><div class="icon">${svgIcon('notebook', 40)}</div><div>${escapeHtml(fixedText('正在读取记事…', 'Loading notes…'))}</div></div>`;
      return;
    }
    if (!runtime.noteItems.length) {
      wrap.innerHTML = `<div class="empty-state"><div class="icon">${svgIcon('notebook', 48)}</div><div>${escapeHtml(t('notes.empty'))}</div></div>`;
      return;
    }
    const grid = document.createElement('div');
    grid.className = 'notes-cards'; grid.setAttribute('aria-label', fixedText('记事卡片', 'Note cards'));
    runtime.noteItems.forEach((item) => grid.append(noteCardElement(item)));
    wrap.append(grid); notePager(wrap);
    window.requestAnimationFrame(() => {
      window.pdmLayoutNotesCards?.(wrap);
    });
    refreshControls();
  }

  function renderM4Notes() {
    return preserveProductFocus(byId('page-notes'), renderM4NotesBody);
  }

  function closeNoteCard() {
    if (noteDraftDirty()) { showUnsavedNoteWarning(); return; }
    clearSelectedNoteDetails(); renderM4Notes();
    if (runtime.notePageInvalidated) requestNotePage();
  }

  function beginNoteEdit(item) {
    if (
      !item || runtime.state !== 'UNLOCKED' || !runtime.ready ||
      !runtime.editorLauncher || noteDraftDirty()
    ) {
      if (noteDraftDirty()) showUnsavedNoteWarning();
      return;
    }
    const id = requestId();
    runtime.editorLauncher.openNoteEditorV1(
      id,
      item.noteId,
      item.revision,
      (ack) => {
        if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
          showErrorToast(ack && ack.errorCode); refreshControls(); return;
        }
        if (ack.status === 'FOCUSED_EXISTING') {
          showFixedToast('请先保存或取消当前编辑。', 'Save or cancel the current edit first.', 'info');
          return;
        }
        if (ack.status !== 'OPENING' || typeof ack.instanceId !== 'string' || !ack.instanceId) {
          showErrorToast('INTERNAL_FAILURE'); return;
        }
        runtime.editorIntentId = id;
        runtime.editorInstanceId = ack.instanceId;
        runtime.editorTarget = {
          kind: 'NOTE', recordId: item.noteId, revision: item.revision,
          purpose: 'edit',
        };
        refreshControls();
      },
    );
  }

  function cancelNoteEdit() {
    const draft = local.noteDraft;
    if (!draft || runtime.pendingNoteSave || runtime.pendingNoteFavorite) return;
    if (local.noteEditReturnToOverview) {
      clearSelectedNoteDetails();
      renderM4Notes();
      if (runtime.notePageInvalidated) requestNotePage();
      return;
    }
    local.noteDraft = null;
    patchNoteCard(draft.noteId);
  }

  function noteWritePending() {
    return Boolean(runtime.pendingNoteSave || runtime.pendingNoteFavorite || runtime.pendingNoteCreate ||
      runtime.pendingNoteDeletePrepare || runtime.pendingNoteDeleteCommit);
  }

  function noteWriteFailure(errorCode) {
    const feedback = byId('notes-list')?.querySelector('.note-card.is-editing .note-form-feedback');
    if (errorCode === 'REVISION_CONFLICT') errorCode = fixedText(
      '记事已被修改，当前输入已保留。请先取消编辑、重新打开最新记事，再重试。',
      'This note changed. Your input is preserved. Cancel editing and reopen the latest note before retrying.',
    );
    if (feedback) feedback.textContent = /^[A-Z_]+$/.test(errorCode) ? errorText(errorCode) : errorCode;
    else showErrorToast(errorCode);
  }

  function showUnsavedNoteWarning() {
    showI18nToast('notes.cards.unsaved', 'warning');
    const draft = local.noteDraft;
    if (!draft) return;
    noteWriteFailure(t('notes.cards.unsaved'));
    window.pdmFocusVisibility?.restore(
      null,
      [`note-action:${draft.noteId}:title`],
    );
  }

  function saveNoteCard() {
    const draft = local.noteDraft;
    if (!draft || runtime.pendingNoteSave || runtime.pendingNoteFavorite || !noteDraftDirty() || !runtime.bridge) return;
    const titleAction = draft.title === draft.originalTitle ? 'KEEP' : 'REPLACE';
    const contentAction = draft.content === draft.originalContent ? 'KEEP' : 'REPLACE';
    const invalidField = !draft.title.trim() ||
      (titleAction === 'REPLACE' && !noteFieldFits('TITLE', draft.title.trim())) ? 'title' :
      (contentAction === 'REPLACE' && !noteFieldFits('CONTENT', draft.content)) ? 'content' : '';
    if (invalidField) {
      noteWriteFailure(fixedText('修改后的标题或内容超出输入限制。', 'Changed title or content exceeds the input limit.'));
      const invalidInput = byId('notes-list')?.querySelector(
        `.note-card.is-editing [data-note-card-input="${invalidField}"]`,
      );
      invalidInput?.setAttribute('aria-invalid', 'true');
      window.pdmFocusVisibility?.restore(
        null,
        [`note-action:${draft.noteId}:${invalidField}`],
      );
      return;
    }
    if (titleAction === 'REPLACE') draft.title = draft.title.trim();
    const id = requestId();
    runtime.pendingNoteSave = id;
    runtime.bridge.updateNoteFieldsV1(id, runtime.pageEpoch, runtime.sessionEpoch, draft.noteId,
      draft.revision, titleAction, titleAction === 'REPLACE' ? draft.title : '', contentAction,
      contentAction === 'REPLACE' ? draft.content : '', runtime.selectedNoteDetails?.favorite === true, (ack) => {
        if (runtime.pendingNoteSave === id && (!ack || ack.accepted !== true || ack.errorCode !== 'OK')) {
          runtime.pendingNoteSave = ''; patchNoteCard(draft.noteId); noteWriteFailure(ack?.errorCode || 'INTERNAL_FAILURE');
          window.pdmFocusVisibility?.restore(
            null,
            [`note-action:${draft.noteId}:title`],
          );
        }
      });
    patchNoteCard(draft.noteId);
  }

  function replaceNoteSummary(item) {
    const index = runtime.noteItems.findIndex((value) => value.noteId === item.noteId);
    if (index < 0) return false;
    const old = runtime.noteItems[index];
    runtime.noteFavoriteCount = Math.max(0, runtime.noteFavoriteCount + Number(item.favorite) - Number(old.favorite));
    old.title = ''; old.contentPreview = '';
    runtime.noteItems[index] = item;
    return true;
  }

  function requestNoteFavorite(item, favorite) {
    if (!item || runtime.pendingNoteFavorite || runtime.pendingNoteSave || !runtime.bridge || runtime.state !== 'UNLOCKED') return;
    const id = requestId(); runtime.pendingNoteFavorite = id; runtime.pendingNoteFavoriteId = item.noteId;
    runtime.bridge.setNoteFavoriteV1(id, runtime.pageEpoch, runtime.sessionEpoch, item.noteId, item.revision, favorite, (ack) => {
      if (runtime.pendingNoteFavorite === id && (!ack || ack.accepted !== true || ack.errorCode !== 'OK')) {
        runtime.pendingNoteFavorite = ''; runtime.pendingNoteFavoriteId = 0; showErrorToast(ack?.errorCode || 'INTERNAL_FAILURE'); patchNoteCard(item.noteId);
      }
    });
    patchNoteCard(item.noteId);
  }

  function onNoteFavoriteSet(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    if (request !== runtime.pendingNoteFavorite || pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) { scrubNoteWriteResult(result); return; }
    const favoriteId = runtime.pendingNoteFavoriteId;
    runtime.pendingNoteFavorite = '';
    runtime.pendingNoteFavoriteId = 0;
    if (errorCode !== 'OK') { scrubNoteWriteResult(result); showErrorToast(errorCode); patchNoteCard(favoriteId); return; }
    const write = normalizeNoteWriteResult(result);
    if (!write || !replaceNoteSummary(write.item)) { scrubNoteWriteResult(result); showErrorToast('INTERNAL_FAILURE'); return; }
    runtime.noteRevision = write.noteRevision;
    invalidateNotePages();
    if (runtime.selectedNoteId === write.item.noteId && runtime.selectedNoteDetails) {
      cancelNoteFieldRead();
      runtime.selectedNoteDetails.favorite = write.item.favorite;
      runtime.selectedNoteDetails.revision = write.item.revision;
      runtime.selectedNoteRevision = write.item.revision;
      if (local.noteDraft) local.noteDraft.revision = write.item.revision;
    }
    scrubNoteWriteResult(result); patchNoteCard(write.item.noteId);
    if (runtime.noteFilter === 'FAVORITE' && !write.item.favorite && !local.noteDraft) {
      clearSelectedNoteDetails(); requestNotePage();
    }
  }

  function requestNotePage(targetPage = runtime.noteCursorHistory.length, deletedId = 0) {
    if (!globalSearchFits(runtime.noteQuery)) return;
    if (runtime.state !== 'UNLOCKED' || state.currentNav !== 'notes' || !runtime.ready || !runtime.bridge || runtime.pendingNoteList || noteDraftDirty() || noteWritePending()) return;
    if (runtime.notePageInvalidated) {
      local.notePageTarget = Math.max(0, targetPage);
      runtime.noteCursor = '';
      runtime.noteCursorHistory = [];
      runtime.noteNextCursor = '';
      runtime.notePageInvalidated = false;
    }
    if (deletedId && window.pdmFocusVisibility &&
        document.activeElement?.closest('.note-card')?.dataset.id === String(deletedId)) {
      // 等待列表时不能再操作已删卡片。若用户移走焦点，回执不得把焦点拉回来。
      const list = byId('notes-list');
      list.tabIndex = -1;
      list.focus({preventScroll: true});
      local.noteListFocusKeys = noteDeleteFocusKeys(deletedId);
      local.noteListFocusGuard = list;
      list.addEventListener('blur', clearNoteListFocus, {once: true});
    }
    const id = requestId(); runtime.pendingNoteList = id; runtime.pendingNoteListKey = currentNoteRequestKey();
    if (!runtime.noteItems.length) renderM4Notes();
    runtime.bridge.listNoteSummariesV1(id, runtime.pageEpoch, runtime.sessionEpoch, runtime.noteQuery,
      runtime.noteFilter, runtime.noteCursor, 100, runtime.noteSort, (ack) => acceptNoteAck(
        ack,
        'pendingNoteList',
        () => { renderM4Notes(); restoreNoteListFocus(); },
      ));
    refreshControls();
  }

  function clearNoteListFocus() {
    const list = local.noteListFocusGuard;
    local.noteListFocusKeys = [];
    local.noteListFocusGuard = null;
    list?.removeEventListener('blur', clearNoteListFocus);
    list?.removeAttribute('tabindex');
  }

  function restoreNoteListFocus() {
    if (local.noteListFocusKeys.length && state.currentNav === 'notes' &&
        document.activeElement === local.noteListFocusGuard) {
      window.pdmFocusVisibility?.restore(null, local.noteListFocusKeys);
    }
    clearNoteListFocus();
  }

  function queueNoteReload() {
    if (noteDraftDirty()) { showUnsavedNoteWarning(); return; }
    if (runtime.noteSearchTimer) window.clearTimeout(runtime.noteSearchTimer);
    runtime.noteSearchTimer = 0;
    if (!globalSearchFits(runtime.noteQuery)) return;
    runtime.noteSearchTimer = window.setTimeout(() => { runtime.noteSearchTimer = 0; if (runtime.pendingNoteList) { queueNoteReload(); return; } resetNotePagePosition(); requestNotePage(); }, 120);
  }

  function onNotesListed(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    if (request !== runtime.pendingNoteList || pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) { scrubNotePageResult(result); return; }
    const key = runtime.pendingNoteListKey; runtime.pendingNoteList = ''; runtime.pendingNoteListKey = '';
    if (key !== currentNoteRequestKey()) { clearNoteListFocus(); scrubNotePageResult(result); queueNoteReload(); return; }
    if (errorCode !== 'OK') {
      scrubNotePageResult(result);
      if (errorCode === 'INVALID_ARGUMENT' && runtime.noteCursor) {
        resetNotePagePosition(); requestNotePage(); return;
      }
      renderM4Notes();
      if (['SESSION_REQUIRED', 'STALE_SESSION', 'STALE_PAGE'].includes(errorCode)) applyLocked('session_invalidated');
      else { showErrorToast(errorCode); restoreNoteListFocus(); }
      return;
    }
    const page = normalizeNotePage(result);
    if (!page) {
      scrubNotePageResult(result); showErrorToast('INTERNAL_FAILURE'); restoreNoteListFocus(); return;
    }
    if (runtime.noteCursorHistory.length < local.notePageTarget && page.nextCursor) {
      runtime.noteCursorHistory.push(runtime.noteCursor);
      runtime.noteCursor = page.nextCursor;
      scrubNotePageResult(result);
      requestNotePage();
      return;
    }
    local.notePageTarget = 0;
    clearSelectedNoteDetails();
    runtime.noteItems.forEach((item) => { item.title = ''; item.contentPreview = ''; });
    runtime.noteItems = page.items; runtime.noteTotal = page.total; runtime.noteNextCursor = page.nextCursor; runtime.noteRevision = page.noteRevision; runtime.notePageInvalidated = false;
    runtime.noteAllCount = page.counts.all;
    runtime.noteFavoriteCount = page.counts.favorite;
    renderM4Notes();
    restoreNoteListFocus();
  }

  function loadNextNotePage() {
    if (!globalSearchFits(runtime.noteQuery)) return;
    if (runtime.pendingNoteList || noteDraftDirty()) return;
    if (runtime.notePageInvalidated) { clearSelectedNoteDetails(); requestNotePage(runtime.noteCursorHistory.length + 1); return; }
    if (!runtime.noteNextCursor) return;
    runtime.noteCursorHistory.push(runtime.noteCursor); runtime.noteCursor = runtime.noteNextCursor; runtime.noteNextCursor = ''; clearSelectedNoteDetails(); requestNotePage();
  }

  function loadPreviousNotePage() {
    if (!globalSearchFits(runtime.noteQuery)) return;
    if (runtime.pendingNoteList || noteDraftDirty()) return;
    if (runtime.notePageInvalidated) { clearSelectedNoteDetails(); requestNotePage(Math.max(0, runtime.noteCursorHistory.length - 1)); return; }
    if (!runtime.noteCursorHistory.length) return;
    runtime.noteCursor = runtime.noteCursorHistory.pop(); runtime.noteNextCursor = ''; clearSelectedNoteDetails(); requestNotePage();
  }

  function requestNoteDetails(item) {
    if (runtime.state !== 'UNLOCKED' || !runtime.ready || !runtime.bridge || runtime.pendingNoteDetails) return;
    const id = requestId(); runtime.pendingNoteDetails = id; runtime.selectedNoteId = item.noteId; runtime.selectedNoteRevision = item.revision;
    if (local.noteEditRequestedId === item.noteId && local.noteEditReturnToOverview) {
      byId('notes-list')?.querySelector(`.note-card[data-id="${item.noteId}"]`)?.setAttribute('aria-busy', 'true');
      refreshControls();
    } else patchNoteCard(item.noteId);
    runtime.bridge.getNoteV1(id, runtime.pageEpoch, runtime.sessionEpoch, item.noteId, item.revision,
      (ack) => {
        if (runtime.pendingNoteDetails === id) acceptNoteAck(ack, 'pendingNoteDetails', () => {
          clearSelectedNoteDetails(); renderM4Notes();
        });
      });
  }

  function activateNote(item) {
    if (noteDraftDirty() || runtime.pendingNoteList || runtime.pendingNoteDetails || runtime.pendingNoteCreate || runtime.pendingLock || runtime.pendingOpen) {
      if (noteDraftDirty()) showUnsavedNoteWarning(); return;
    }
    if (runtime.selectedNoteId === item.noteId) { closeNoteCard(); return; }
    clearSelectedNoteDetails(); requestNoteDetails(item);
  }

  function onNoteDetails(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    if (request !== runtime.pendingNoteDetails || pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) { scrubNoteDetailsResult(result); return; }
    runtime.pendingNoteDetails = '';
    if (errorCode !== 'OK') {
      scrubNoteDetailsResult(result); clearSelectedNoteDetails(); renderM4Notes();
      if (['SESSION_REQUIRED', 'STALE_SESSION', 'STALE_PAGE'].includes(errorCode)) applyLocked('session_invalidated');
      else if (['REVISION_CONFLICT', 'NOT_FOUND'].includes(errorCode)) { showErrorToast(errorCode); resetNotePagePosition(); requestNotePage(); }
      else showErrorToast(errorCode);
      return;
    }
    const details = normalizeNoteDetails(result);
    if (!details || details.noteId !== runtime.selectedNoteId || details.revision !== runtime.selectedNoteRevision) { scrubNoteDetailsResult(result); clearSelectedNoteDetails(); showErrorToast('INTERNAL_FAILURE'); renderM4Notes(); return; }
    details.summaryLongFields = [...details.longFields];
    runtime.selectedNoteDetails = details; state.expandedId = details.noteId + 1000;
    if (details.longFields.length) {
      renderM4Notes();
      readNoteField(details, details.longFields[0]);
    }
    else {
      syncNoteSummaryFromDetails(details);
      renderM4Notes();
    }
  }

  function activeNoteDeleteModal() {
    const modal = byId('active-modal');
    return modal?.dataset.pdmM4NoteDelete === 'true' ? modal : null;
  }

  function closeDeleteNoteDialog(force = false) {
    if (!force && (runtime.pendingNoteDeletePrepare || runtime.pendingNoteDeleteCommit)) return;
    runtime.pendingNoteDeletePrepare = '';
    runtime.pendingNoteDeleteCommit = '';
    local.noteDelete = null;
    closeDemoModal();
    refreshControls();
  }

  function openDeleteNoteDialog(item) {
    if (!item || noteDraftDirty() || local.noteDelete || !runtime.bridge) {
      if (noteDraftDirty()) showUnsavedNoteWarning();
      return;
    }
    const overlay = openDemoModal(`
      <div class="modal-header"><div class="modal-title">${escapeHtml(t('dialog.note.delete.title'))}</div><button type="button" class="modal-close">✕</button></div>
      <div class="modal-body"><div class="delete-confirm-icon">${svgIcon('warning', 32)}</div><div class="delete-confirm-text" id="note-delete-text" data-pdm-sensitive="true">${escapeHtml(t('dialog.note.delete.confirm').replace('{title}', item.title))}</div><div class="delete-confirm-desc" id="note-delete-desc">${escapeHtml(t('dialog.note.delete.desc'))}</div><div class="modal-form-error" id="note-delete-error"></div></div>
      <div class="modal-footer"><div class="modal-footer-right"><button type="button" class="btn btn-sm delete-cancel" data-note-delete-action="cancel">${escapeHtml(t('dialog.button.cancel'))}</button><button type="button" class="btn btn-danger btn-sm" data-note-delete-action="confirm">${escapeHtml(t('dialog.button.delete'))}</button></div></div>`,
      {closeOnBackdrop: false, initialFocusSelector: '.delete-cancel'});
    if (!overlay) { showErrorToast('INTERNAL_FAILURE'); return; }
    overlay.dataset.pdmM4NoteDelete = 'true';
    overlay.querySelector('.modal')?.setAttribute(
      'aria-describedby',
      'note-delete-text note-delete-desc',
    );
    local.noteDelete = {noteId: item.noteId, revision: item.revision, title: item.title};
    overlay.querySelector('.modal-close')?.addEventListener('click', () => closeDeleteNoteDialog());
    overlay.querySelector('[data-note-delete-action="cancel"]')?.addEventListener('click', () => closeDeleteNoteDialog());
    overlay.querySelector('[data-note-delete-action="confirm"]')?.addEventListener('click', submitDeleteNote);
    refreshControls();
  }

  function noteDeleteError(code) {
    const target = byId('note-delete-error');
    if (target) {
      target.setAttribute('role', 'status');
      target.setAttribute('aria-live', 'polite');
      target.setAttribute('aria-atomic', 'true');
      target.textContent = errorText(code);
    }
    else showErrorToast(code);
  }

  function submitDeleteNote() {
    const pending = local.noteDelete;
    if (!pending || runtime.pendingNoteDeletePrepare || runtime.pendingNoteDeleteCommit || !activeNoteDeleteModal() || !runtime.bridge) return;
    const id = requestId(); runtime.pendingNoteDeletePrepare = id;
    runtime.bridge.prepareDeleteNoteV1(id, runtime.pageEpoch, runtime.sessionEpoch, pending.noteId, pending.revision, (ack) => {
      if (runtime.pendingNoteDeletePrepare === id && (!ack || ack.accepted !== true || ack.errorCode !== 'OK')) {
        runtime.pendingNoteDeletePrepare = ''; noteDeleteError(ack?.errorCode || 'INTERNAL_FAILURE');
      }
    });
  }

  function activeNoteCreateModal() {
    const modal = byId('active-modal');
    return (
      modal &&
      modal.dataset.pdmM4NoteCreate === 'true'
    ) ? modal : null;
  }

  function clearNoteCreateCooldown() {
    if (local.noteCreateCooldownTimer) {
      window.clearTimeout(local.noteCreateCooldownTimer);
      local.noteCreateCooldownTimer = 0;
    }
    runtime.noteCreateCooldownUntil = 0;
  }

  function cancelPendingNoteCreate() {
    const targetRequestId = runtime.pendingNoteCreate;
    runtime.pendingNoteCreate = '';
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

  function scrubNoteCreateForm() {
    const modal = activeNoteCreateModal();
    clearNoteCreateCooldown();
    if (modal) {
      for (const id of ['nf-title', 'nf-content']) {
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
    local.noteCreateReturnFocus = '';
    runtime.noteCreateModalActive = false;
  }

  function closeCreateNoteDialog() {
    cancelPendingNoteCreate();
    scrubNoteCreateForm();
    closeDemoModal();
    refreshControls();
  }

  function openCreateNoteDialog() {
    if (
      runtime.state !== 'UNLOCKED' ||
      state.currentNav !== 'notes' ||
      !runtime.ready ||
      !runtime.editorLauncher ||
      noteDraftDirty()
    ) {
      if (noteDraftDirty()) showUnsavedNoteWarning();
      return;
    }
    const id = requestId();
    runtime.editorLauncher.openNoteCreatorV1(id, (ack) => {
      if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
        showErrorToast(ack && ack.errorCode); refreshControls(); return;
      }
      if (ack.status === 'FOCUSED_EXISTING') {
        showFixedToast('请先保存或取消当前编辑。', 'Save or cancel the current edit first.', 'info');
        return;
      }
      if (ack.status !== 'OPENING' || typeof ack.instanceId !== 'string' || !ack.instanceId) {
        showErrorToast('INTERNAL_FAILURE'); return;
      }
      runtime.editorIntentId = id;
      runtime.editorInstanceId = ack.instanceId;
      runtime.editorTarget = {kind: 'NOTE', recordId: 0, revision: '', purpose: 'create'};
      refreshControls();
    });
  }

  function normalizeNoteWriteResult(result) {
    if (
      !result ||
      typeof result !== 'object' ||
      !isRevision(result.noteRevision)
    ) {
      return null;
    }
    const item = normalizeNoteSummary(result.item);
    return item ? {item, noteRevision: result.noteRevision} : null;
  }

  function scrubNoteWriteResult(result) {
    if (!result || typeof result !== 'object') return;
    if (result.item && typeof result.item === 'object') {
      result.item.title = '';
      result.item.contentPreview = '';
      result.item.longFields = [];
    }
  }

  return {
    clearSelectedNoteDetails, clearNoteAuthority, normalizeNoteSummary, noteFieldFits,
    noteDraftDirty, readNoteField, onNoteFieldChunk, resetNotePagePosition, setProductNoteFilter,
    renderM4Notes, beginNoteEdit, noteWritePending, showUnsavedNoteWarning, onNoteFavoriteSet,
    requestNotePage, queueNoteReload, onNotesListed, loadNextNotePage, loadPreviousNotePage,
    requestNoteDetails, onNoteDetails, activeNoteDeleteModal, closeDeleteNoteDialog,
    activeNoteCreateModal, clearNoteCreateCooldown, scrubNoteCreateForm, closeCreateNoteDialog,
    openCreateNoteDialog,
  };
};
