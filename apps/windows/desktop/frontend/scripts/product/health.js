'use strict';

// 安全评级、定位、修复引导和重新扫描。
const createProductHealth = ({
  fixedText, runtime, byId, errorText, preserveProductFocus, resetVaultPagePosition,
  switchProductView, requestVaultPage, clearSelectedDetails, renderM4Vault, navigateDemoView,
  setProductGlobalSearchValue, requestId, showErrorToast, refreshControls, normalizeVaultLocation,
  selectVaultRecord, hasExactKeys, isRevision, recordFieldFits, closeDemoModal, showFixedToast,
  applyLocked, queueRatingRefresh, setProductTopbarTitle, requestRecordEditor,
}) => {
  const local = {
    healthRescanRefreshPending: false,
    healthPagerFocus: {WEAK: '', DUPLICATE: '', STALE: ''},
    healthLocateTarget: null,
    healthOverviewMode: '',
    healthGuideTargetIndex: 0,
    healthGuideRequestCursor: '',
    healthGuideResetIndex: -1,
  };

  function setHealthIssueCount(container, count, kind) {
    const label = container?.parentElement?.querySelector('.issue-count');
    if (label) {
      const key = kind === 'DUPLICATE'
        ? 'security.count.group'
        : 'security.count.items';
      label.textContent = t(key).replace('{n}', String(count));
    }
  }

  function appendHealthPager(container, kind, page) {
    if (!page.nextCursor && page.pageIndex === 0) return;
    const pager = document.createElement('div');
    pager.className = 'note-pagination';
    const previous = document.createElement('button');
    previous.type = 'button'; previous.className = 'btn btn-sm';
    previous.dataset.pdmM4HealthAction = 'true';
    previous.dataset.pdmM4HealthKind = kind;
    previous.dataset.pdmM4HealthPager = 'previous';
    previous.dataset.pdmNativeFocusKey = `health:${kind}:previous`;
    previous.textContent = fixedText('上一页', 'Previous');
    previous.disabled = page.pageIndex === 0;
    previous.addEventListener('click', () => changeHealthPage(kind, false));
    const next = document.createElement('button');
    next.type = 'button'; next.className = 'btn btn-sm';
    next.dataset.pdmM4HealthAction = 'true';
    next.dataset.pdmM4HealthKind = kind;
    next.dataset.pdmM4HealthPager = 'next';
    next.dataset.pdmNativeFocusKey = `health:${kind}:next`;
    next.textContent = fixedText('下一页', 'Next');
    next.disabled = !page.nextCursor;
    next.addEventListener('click', () => changeHealthPage(kind, true));
    pager.append(previous, next);
    container.append(pager);
  }

  function appendHealthItem(container, item, kind) {
    const row = document.createElement('div');
    row.className = 'issue-row';
    const icon = document.createElement('div');
    icon.className = kind === 'STALE'
      ? 'platform-icon pdm-inline-cc1dfa662a'
      : `platform-icon ${platformColorClass(item.platform)}`;
    icon.innerHTML = kind === 'STALE'
      ? '<svg class="svg-fill" width="14" height="14" viewBox="0 0 256 256" aria-hidden="true"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm56,112H128a8,8,0,0,1-8-8V72a8,8,0,0,1,16,0v48h48a8,8,0,0,1,0,16Z"/></svg>'
      : platformIcon(item.platform);
    const info = document.createElement('div');
    info.className = 'info';
    const name = document.createElement('div');
    name.className = 'name'; name.textContent = item.platform;
    const desc = document.createElement('div');
    desc.className = 'desc';
    if (kind === 'STALE') {
      name.textContent += ` · ${t('security.name.stale').replace('{n}', String(item.daysSinceChange))}`;
      desc.textContent = t('security.desc.stale').replace(
        '{n}',
        String(runtime.settings?.staleDays || 180),
      );
    } else {
      desc.textContent = t('security.desc.weak');
    }
    const action = document.createElement('button');
    action.type = 'button'; action.className = 'btn btn-ghost btn-sm';
    action.dataset.pdmM4HealthAction = 'true';
    action.dataset.pdmNativeFocusKey = `health:${kind}:${item.recordId}`;
    action.textContent = t('security.button.fix');
    action.addEventListener('click', () => openHealthRecord(item, kind));
    info.append(name, desc); row.append(icon, info, action); container.append(row);
  }

  function appendHealthGroup(container, group) {
    const row = document.createElement('div');
    row.className = 'issue-row';
    const icon = document.createElement('div');
    icon.className = 'platform-icon pdm-inline-7e2d119a49';
    icon.innerHTML = '<svg class="svg-fill" width="14" height="14" viewBox="0 0 256 256" aria-hidden="true"><path d="M224,48V96a8,8,0,0,1-8,8H168a8,8,0,0,1-5.66-13.66L180.65,72a79.48,79.48,0,0,0-54.72-22.09h-.45A79.52,79.52,0,0,0,69.59,72.71,8,8,0,0,1,58.41,61.27,96,96,0,0,1,192,60.7l18.36-18.36A8,8,0,0,1,224,48ZM186.41,183.29A80,80,0,0,1,75.35,184l18.31-18.31A8,8,0,0,0,88,152H40a8,8,0,0,0-8,8v48a8,8,0,0,0,13.66,5.66L64,195.3a95.42,95.42,0,0,0,66,26.76h.53a95.36,95.36,0,0,0,67.07-27.33,8,8,0,0,0-11.18-11.44Z"/></svg>';
    const info = document.createElement('div');
    info.className = 'info';
    const name = document.createElement('div');
    name.className = 'name';
    const connector = t('security.dup.join');
    const more = group.memberCount - group.members.length;
    name.textContent = group.members.map((member) => member.platform).join(connector) +
      (more > 0 ? fixedText(` 等 ${more} 项`, ` and ${more} more`) : '') +
      ` ${t('security.desc.dupName')}`;
    const desc = document.createElement('div');
    desc.className = 'desc';
    desc.textContent = t('security.desc.dup') + (
      more > 0
        ? ` · ${fixedText(`共 ${group.memberCount} 条记录`, `${group.memberCount} records total`)}`
        : ''
    );
    const action = document.createElement('button');
    action.type = 'button'; action.className = 'btn btn-ghost btn-sm'; action.textContent = t('security.button.view');
    action.dataset.pdmM4HealthAction = 'true';
    action.dataset.pdmNativeFocusKey = `health:DUPLICATE:${group.duplicateGroup}`;
    action.addEventListener('click', () => openDuplicateHealthGroup());
    info.append(name, desc); row.append(icon, info, action); container.append(row);
  }

  function renderM4HealthCard(kind, id) {
    const container = byId(id);
    if (!container) return;
    const page = healthPage(kind);
    container.replaceChildren();
    setHealthIssueCount(container, page.total, kind);
    if (runtime.pendingHealthIssues[kind]) {
      appendHealthCardMessage(container, fixedText('正在读取安全问题…', 'Loading security issues…'));
      return;
    }
    if (page.error) {
      appendHealthCardMessage(container, errorText(page.error));
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn btn-sm';
      retry.dataset.pdmM4HealthAction = 'true';
      retry.dataset.pdmM4HealthKind = kind;
      retry.dataset.pdmNativeFocusKey = `health:${kind}:retry`;
      retry.textContent = fixedText('重新读取', 'Reload');
      retry.addEventListener('click', () => requestHealthPageRecovery(kind));
      container.append(retry);
      return;
    }
    if (runtime.healthError) {
      appendHealthCardMessage(container, errorText(runtime.healthError));
      return;
    }
    if (kind === 'DUPLICATE') page.groups.forEach((group) => appendHealthGroup(container, group));
    else page.items.forEach((item) => appendHealthItem(container, item, kind));
    if (page.total === 0) {
      appendHealthCardMessage(container, t({
        WEAK: 'security.empty.weak',
        DUPLICATE: 'security.empty.dup',
        STALE: 'security.empty.stale',
      }[kind]));
    }
    appendHealthPager(container, kind, page);
  }

  function appendHealthCardMessage(container, text) {
    const message = document.createElement('div');
    message.className = 'pdm-inline-8008da88de';
    message.textContent = text;
    container.replaceChildren(message);
  }

  function setHealthCardBusy(kind, busy) {
    const id = {
      WEAK: 'weak-issues',
      DUPLICATE: 'dup-issues',
      STALE: 'stale-issues',
    }[kind];
    const container = byId(id);
    if (!container) return;
    if (busy) {
      const height = Math.ceil(container.getBoundingClientRect().height);
      const retained = Number.parseFloat(container.style.minHeight) || 0;
      if (height > retained) container.style.minHeight = `${height}px`;
      container.classList.add('pdm-health-page-stable');
    }
    container.setAttribute('aria-busy', busy ? 'true' : 'false');
  }

  function renderM4HealthBody() {
    if (runtime.state !== 'UNLOCKED') return;
    renderM4HealthRescan();
    const summary = runtime.healthSummary;
    const score = document.querySelector('#page-security .score-num');
    const grade = document.querySelector('#page-security .hero-grade');
    const title = document.querySelector('#page-security .hero-info h2');
    const desc = document.querySelector('#page-security .hero-info p');
    const progress = document.querySelector('#page-security .score-ring .progress');
    const firstStop = document.querySelector('#page-security #scoreGrad stop:first-child');
    const lastStop = document.querySelector('#page-security #scoreGrad stop:last-child');
    if (!summary) {
      if (score) score.textContent = runtime.healthError ? '--' : '…';
      if (grade) grade.textContent = runtime.healthError ? fixedText('读取失败', 'Unavailable') : fixedText('加载中', 'Loading');
      if (title) {
        title.textContent = runtime.healthError
          ? fixedText('暂时无法读取安全体检', 'Unable to load security check')
          : fixedText('正在读取安全体检', 'Loading security check');
      }
      if (desc) desc.textContent = runtime.healthError ? errorText(runtime.healthError) : '';
      if (progress) progress.setAttribute('stroke-dashoffset', '377');
      if (firstStop) firstStop.setAttribute('stop-color', '#cbd5e1');
      if (lastStop) lastStop.setAttribute('stop-color', '#cbd5e1');
      if (grade) { grade.style.color = 'var(--text-weak)'; grade.style.background = 'rgba(203,213,225,.15)'; }
    } else if (summary.hasRecords && summary.scoreAvailable === false) {
      if (score) score.textContent = '--';
      if (grade) {
        grade.textContent = fixedText('待检测', 'Pending');
        grade.style.color = 'var(--text-weak)';
        grade.style.background = 'rgba(203,213,225,.15)';
      }
      if (title) title.textContent = fixedText('密码强度尚未全部检测', 'Password checks are not complete');
      if (desc) desc.textContent = fixedText(
        `有 ${summary.pendingCount} 条待检测，其中 ${summary.failedCount} 条失败；已确认的问题显示在下方。`,
        `${summary.pendingCount} pending, including ${summary.failedCount} failed. Confirmed issues are shown below.`);
      if (progress) progress.setAttribute('stroke-dashoffset', '377');
      if (firstStop) firstStop.setAttribute('stop-color', '#cbd5e1');
      if (lastStop) lastStop.setAttribute('stop-color', '#cbd5e1');
    } else {
      const key = summary.grade.toLowerCase();
      const color = {excellent: 'var(--success)', good: 'var(--accent)', fair: '#f59e0b', risk: '#ef4444', empty: 'var(--text-weak)'}[key];
      const background = {excellent: '40,167,69', good: '124,127,245', fair: '245,158,11', risk: '239,68,68', empty: '203,213,225'}[key];
      if (score) score.textContent = summary.hasRecords ? String(summary.score) : '--';
      if (progress) progress.setAttribute('stroke-dashoffset', String(summary.hasRecords ? 377 * (1 - summary.score / 100) : 377));
      if (firstStop) firstStop.setAttribute('stop-color', color);
      if (lastStop) lastStop.setAttribute('stop-color', summary.hasRecords ? 'var(--accent)' : '#cbd5e1');
      if (grade) { grade.textContent = t(`security.grade.${key === 'empty' ? 'none' : key}`); grade.style.color = color; grade.style.background = `rgba(${background},.12)`; }
      if (title) title.textContent = t(`security.hero.title.${key === 'empty' ? 'none' : key}`);
      const issues = [
          summary.weakCount && t('security.hero.weak').replace('{n}', String(summary.weakCount)),
          summary.duplicateGroupCount && t('security.hero.dup').replace('{n}', String(summary.duplicateGroupCount)),
          summary.staleCount && t('security.hero.stale').replace('{n}', String(summary.staleCount)),
        ].filter(Boolean).join('、');
      if (desc) desc.textContent = summary.hasRecords
        ? (issues ? t('security.hero.desc').replace('{issues}', issues) : t('security.hero.clean')) : t('security.hero.empty');
    }
    renderM4HealthCard('WEAK', 'weak-issues');
    renderM4HealthCard('DUPLICATE', 'dup-issues');
    renderM4HealthCard('STALE', 'stale-issues');
  }

  function renderM4Health() {
    return preserveProductFocus(byId('page-security'), renderM4HealthBody);
  }

  function renderM4HealthCardWithFocus(kind) {
    const id = {WEAK: 'weak-issues', DUPLICATE: 'dup-issues', STALE: 'stale-issues'}[kind];
    return preserveProductFocus(byId(id), () => renderM4HealthCard(kind, id));
  }

  function changeHealthPage(kind, forward) {
    const page = healthPage(kind);
    if (runtime.pendingHealthIssues[kind]) return;
    if (forward) {
      if (!page.nextCursor) return;
      local.healthPagerFocus[kind] = 'next';
      requestHealthIssues(kind, page.nextCursor);
      return;
    } else {
      if (page.pageIndex === 0 || !page.previousCursor) return;
      local.healthPagerFocus[kind] = 'previous';
      requestHealthIssues(kind, page.previousCursor);
      return;
    }
    return;
  }

  function openDuplicateHealthGroup() {
    runtime.vaultQuery = '';
    runtime.vaultFilter = 'DUPLICATE';
    resetVaultPagePosition();
    switchProductView('vault');
    requestVaultPage();
  }

  function openHealthRecord(item, kind) {
    const content = document.querySelector('.content');
    runtime.healthSingleOrigin = {
      kind, pageIndex: healthPage(kind).pageIndex, scrollTop: content?.scrollTop || 0,
      focusKey: `health:${kind}:${item.recordId}`,
    };
    runtime.vaultQuery = '';
    runtime.vaultFilter = 'ALL';
    runtime.vaultView = 'LIST';
    resetVaultPagePosition();
    switchProductView('vault');
    locateHealthRecord({recordId: item.recordId, revision: item.recordRevision}, true);
  }

  function restoreHealthSingleOrigin() {
    const origin = runtime.healthSingleOrigin;
    if (!origin || runtime.state !== 'UNLOCKED' || !runtime.healthSummary) return false;
    cancelHealthLocate();
    clearSelectedDetails();
    renderM4Vault();
    navigateDemoView('security');
    syncHealthRescanPolling(true);
    setProductTopbarTitle();
    setProductGlobalSearchValue('');
    renderM4Health();
    const content = document.querySelector('.content');
    if (content) content.scrollTop = origin.scrollTop;
    document.querySelector(`[data-pdm-native-focus-key="${origin.focusKey}"]`)?.focus({preventScroll: true});
    runtime.healthSingleOrigin = null;
    return true;
  }

  function requestHealthOverview(origin) {
    if (!origin) return;
    requestHealthOverviewAt(origin.kind, origin.pageIndex, 'RETURN');
  }

  function requestHealthPageRecovery(kind) {
    const page = healthPage(kind);
    if (!page) return;
    requestHealthOverviewAt(kind, page.pageIndex, 'RECOVERY');
  }

  function requestHealthOverviewAt(kind, pageIndex, mode) {
    if (!['WEAK', 'DUPLICATE', 'STALE'].includes(kind) || !Number.isSafeInteger(pageIndex) || pageIndex < 0 ||
        !['RETURN', 'RECOVERY'].includes(mode) || !runtime.bridge || !runtime.ready ||
        runtime.state !== 'UNLOCKED' || runtime.pendingHealthOverview) return;
    const id = requestId();
    runtime.pendingHealthOverview = id;
    local.healthOverviewMode = mode;
    local.healthRescanRefreshPending = false;
    runtime.bridge.getHealthOverviewAtV1(id, runtime.pageEpoch, runtime.sessionEpoch, kind, pageIndex, (ack) => {
      if ((!ack || ack.accepted !== true || ack.errorCode !== 'OK') && runtime.pendingHealthOverview === id) {
        runtime.pendingHealthOverview = '';
        local.healthOverviewMode = '';
        if (mode === 'RETURN') runtime.healthSingleOrigin = null;
        showErrorToast(ack?.errorCode || 'INTERNAL_FAILURE');
        refreshControls();
      }
    });
    refreshControls();
  }

  function cancelPendingHealthOverview() {
    const pending = runtime.pendingHealthOverview;
    runtime.pendingHealthOverview = '';
    local.healthOverviewMode = '';
    runtime.healthSingleOrigin = null;
    if (!pending || !runtime.bridge || runtime.pageEpoch <= 0) return;
    runtime.bridge.cancelRequestV1(requestId(), runtime.pageEpoch, pending, () => {});
  }

  function onHealthOverview(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    if (request !== runtime.pendingHealthOverview || pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) return;
    runtime.pendingHealthOverview = '';
    const mode = local.healthOverviewMode;
    local.healthOverviewMode = '';
    const summary = errorCode === 'OK' ? normalizeHealthSummary(result) : null;
    if (!summary) {
      if (mode === 'RETURN') runtime.healthSingleOrigin = null;
      showErrorToast(errorCode === 'OK' ? 'INTERNAL_FAILURE' : errorCode);
      refreshControls();
      return;
    }
    runtime.healthSummary = summary;
    runtime.healthError = '';
    for (const kind of ['WEAK', 'DUPLICATE', 'STALE']) runtime.healthPages[kind] = {...summary.pages[kind], error: ''};
    if (mode === 'RECOVERY') renderM4Health();
    else restoreHealthSingleOrigin();
    refreshHealthRescanSummary();
    refreshControls();
  }

  function locateHealthRecord(record, openEditor) {
    if (!runtime.bridge || !runtime.ready || runtime.state !== 'UNLOCKED' || runtime.pendingHealthLocate) return;
    const id = requestId();
    runtime.pendingHealthLocate = id;
    local.healthLocateTarget = {...record, openEditor: Boolean(openEditor)};
    refreshControls();
    runtime.bridge.locateVaultRecordV1(id, runtime.pageEpoch, runtime.sessionEpoch, record.recordId, record.revision, runtime.vaultSort, (ack) => {
      if ((!ack || ack.accepted !== true || ack.errorCode !== 'OK') && runtime.pendingHealthLocate === id) {
        const target = local.healthLocateTarget;
        runtime.pendingHealthLocate = '';
        local.healthLocateTarget = null;
        recoverHealthLocateFailure(target, ack?.errorCode || 'INTERNAL_FAILURE');
      }
    });
  }

  function recoverHealthLocateFailure(target, errorCode) {
    showErrorToast(errorCode);
    if (runtime.healthGuideEditTarget) {
      runtime.healthGuideEditTarget = null;
      pauseHealthGuidance();
      return;
    }
    if (target?.openEditor && runtime.healthSingleOrigin) {
      restoreHealthSingleOrigin();
      runtime.healthSingleOrigin = null;
      refreshControls();
      return;
    }
    if (target && target.openEditor === false && state.currentNav === 'vault') {
      resetVaultPagePosition(true);
      requestVaultPage();
    }
    refreshControls();
  }

  function cancelHealthLocate() {
    const pending = runtime.pendingHealthLocate;
    runtime.pendingHealthLocate = '';
    local.healthLocateTarget = null;
    if (!pending || !runtime.bridge || !runtime.ready || runtime.pageEpoch <= 0) return;
    runtime.bridge.cancelRequestV1(requestId(), runtime.pageEpoch, pending, () => {});
  }

  function onHealthLocated(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    if (request !== runtime.pendingHealthLocate || pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) return;
    const target = local.healthLocateTarget;
    runtime.pendingHealthLocate = '';
    local.healthLocateTarget = null;
    if (errorCode !== 'OK') {
      recoverHealthLocateFailure(target, errorCode);
      return;
    }
    const location = normalizeVaultLocation(result);
    const summary = location?.page.items.find((item) => item.recordId === target?.recordId && item.revision === target?.revision);
    if (!location || !summary) {
      recoverHealthLocateFailure(target, 'INTERNAL_FAILURE');
      return;
    }
    runtime.vaultItems = location.page.items;
    runtime.vaultTotal = location.page.total;
    runtime.vaultNextCursor = location.page.nextCursor;
    runtime.vaultCounts = location.page.counts;
    runtime.vaultRevision = location.page.vaultRevision;
    runtime.vaultCursor = location.cursor;
    runtime.vaultCursorHistory = [...location.cursorHistory];
    clearSelectedDetails();
    renderM4Vault();
    selectVaultRecord(summary, false);
    const row = document.querySelector(`.list-item[data-id="${summary.recordId}"]`);
    if (row) {
      row.scrollIntoView({behavior: 'smooth', block: 'center'});
      row.style.boxShadow = '0 0 0 2px var(--accent)';
      window.setTimeout(() => { if (row.isConnected && runtime.state === 'UNLOCKED') row.style.boxShadow = ''; }, 2000);
    }
    if (target.openEditor) {
      runtime.healthEditRecordId = runtime.healthSingleOrigin ? summary.recordId : 0;
      requestRecordEditor(summary);
    }
  }

  function normalizeHealthSummary(value) {
    if (!hasExactKeys(value, ['duplicateGroupCount', 'duplicatePage', 'failedCount', 'grade', 'hasRecords', 'healthRevision', 'pendingCount', 'score', 'scoreAvailable', 'staleCount', 'stalePage', 'weakCount', 'weakPage']) ||
        typeof value.scoreAvailable !== 'boolean' ||
        typeof value.hasRecords !== 'boolean' || !Number.isSafeInteger(value.score) || value.score < 0 || value.score > 100 ||
        !['EMPTY', 'RISK', 'FAIR', 'GOOD', 'EXCELLENT'].includes(value.grade) || !isRevision(value.healthRevision)) return null;
    for (const name of ['weakCount', 'duplicateGroupCount', 'staleCount', 'pendingCount', 'failedCount']) {
      if (!Number.isSafeInteger(value[name]) || value[name] < 0 || value[name] > 100000) return null;
    }
    if (value.failedCount > value.pendingCount ||
        value.scoreAvailable !== (value.hasRecords && value.pendingCount === 0) ||
        (!value.scoreAvailable && value.score !== 0) ||
        (!value.hasRecords && value.pendingCount !== 0)) return null;
    if ((value.hasRecords && value.grade === 'EMPTY') || (!value.hasRecords && value.grade !== 'EMPTY')) return null;
    const pages = {WEAK: normalizeHealthIssuePage(value.weakPage, 'WEAK'), DUPLICATE: normalizeHealthIssuePage(value.duplicatePage, 'DUPLICATE'), STALE: normalizeHealthIssuePage(value.stalePage, 'STALE')};
    if (Object.values(pages).includes(null) || Object.values(pages).some((page) => page.healthRevision !== value.healthRevision)) return null;
    if (pages.WEAK.total !== value.weakCount || pages.DUPLICATE.total !== value.duplicateGroupCount || pages.STALE.total !== value.staleCount) return null;
    if (!value.hasRecords && (value.score !== 0 || value.weakCount !== 0 || value.duplicateGroupCount !== 0 || value.staleCount !== 0 || Object.values(pages).some((page) => page.total !== 0))) return null;
    return Object.freeze({...value, pages: Object.freeze(pages)});
  }

  function normalizeHealthItem(value, kind) {
    if (!hasExactKeys(value, ['daysSinceChange', 'duplicateGroup', 'issueId', 'issueTypes', 'platform', 'recordId', 'recordRevision']) ||
        typeof value.issueId !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(value.issueId) ||
        !Number.isSafeInteger(value.recordId) || value.recordId < 1 || !isRevision(value.recordRevision) ||
        typeof value.platform !== 'string' || !value.platform || !Array.isArray(value.issueTypes) ||
        value.issueTypes.length === 0 || new Set(value.issueTypes).size !== value.issueTypes.length ||
        (kind !== 'ALL' && !value.issueTypes.includes(kind)) || value.issueTypes.some((type) => !['WEAK', 'DUPLICATE', 'STALE'].includes(type)) ||
        !Number.isSafeInteger(value.duplicateGroup) || value.duplicateGroup < 0 || value.duplicateGroup > 100000 ||
        !Number.isSafeInteger(value.daysSinceChange) || value.daysSinceChange < 0 || value.daysSinceChange > 3652058 ||
        !recordFieldFits('PLATFORM', value.platform)) return null;
    return Object.freeze({...value});
  }

  function normalizeHealthGroup(value) {
    if (!hasExactKeys(value, ['duplicateGroup', 'issueId', 'memberCount', 'members']) ||
        typeof value.issueId !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(value.issueId) ||
        !Number.isSafeInteger(value.duplicateGroup) || value.duplicateGroup < 1 ||
        !Number.isSafeInteger(value.memberCount) || value.memberCount < 2 || value.memberCount > 100000 ||
        !Array.isArray(value.members) || value.members.length < 2 || value.members.length > 3 || value.members.length > value.memberCount) return null;
    const members = [];
    for (const member of value.members) {
      if (!hasExactKeys(member, ['platform', 'recordId', 'recordRevision']) || !Number.isSafeInteger(member.recordId) ||
          member.recordId < 1 || !isRevision(member.recordRevision) || typeof member.platform !== 'string' || !member.platform || !recordFieldFits('PLATFORM', member.platform)) return null;
      members.push(Object.freeze({...member}));
    }
    return Object.freeze({...value, members: Object.freeze(members)});
  }

  function normalizeHealthIssuePage(result, kind) {
    if (!hasExactKeys(result, ['groups', 'healthRevision', 'items', 'nextCursor', 'pageIndex', 'previousCursor', 'total']) ||
        !Array.isArray(result.items) || !Array.isArray(result.groups) || result.items.length + result.groups.length > 100 ||
        !Number.isSafeInteger(result.total) || result.total < 0 || result.total > 100000 ||
        typeof result.nextCursor !== 'string' || !/^[A-Za-z0-9_-]{0,128}$/.test(result.nextCursor) ||
        typeof result.previousCursor !== 'string' || !/^[A-Za-z0-9_-]{0,128}$/.test(result.previousCursor) ||
        !Number.isSafeInteger(result.pageIndex) || result.pageIndex < 0 || result.pageIndex > 4999 || !isRevision(result.healthRevision)) return null;
    if ((kind === 'DUPLICATE' && result.items.length) || (kind !== 'DUPLICATE' && result.groups.length)) return null;
    const items = result.items.map((item) => normalizeHealthItem(item, kind));
    const groups = result.groups.map(normalizeHealthGroup);
    if (items.includes(null) || groups.includes(null)) return null;
    if ((result.pageIndex === 0 && result.previousCursor) || (result.pageIndex > 0 && !result.previousCursor)) return null;
    return Object.freeze({items: Object.freeze(items), groups: Object.freeze(groups), total: result.total,
      nextCursor: result.nextCursor, previousCursor: result.previousCursor, pageIndex: result.pageIndex, healthRevision: result.healthRevision});
  }

  function normalizeHealthGuidanceItem(value) {
    if (!hasExactKeys(value, ['available', 'daysSinceChange', 'duplicateGroup', 'issueId', 'issueTypes', 'platform', 'recordId', 'recordRevision']) ||
        typeof value.available !== 'boolean' || typeof value.issueId !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(value.issueId) ||
        !Number.isSafeInteger(value.recordId) || value.recordId < 1 || !Array.isArray(value.issueTypes) || !value.issueTypes.length ||
        value.issueTypes.some((type) => !['WEAK', 'DUPLICATE', 'STALE'].includes(type)) || new Set(value.issueTypes).size !== value.issueTypes.length ||
        !Number.isSafeInteger(value.duplicateGroup) || value.duplicateGroup < 0 || !Number.isSafeInteger(value.daysSinceChange) || value.daysSinceChange < 0 || value.daysSinceChange > 3652058) return null;
    if (!value.available && (value.recordRevision !== '' || value.platform !== '' || value.duplicateGroup !== 0 || value.daysSinceChange !== 0)) return null;
    if (value.available && (!isRevision(value.recordRevision) || typeof value.platform !== 'string' || !value.platform || !recordFieldFits('PLATFORM', value.platform))) return null;
    return Object.freeze({...value});
  }

  function normalizeHealthGuidancePage(value) {
    if (!hasExactKeys(value, ['guidanceId', 'items', 'nextCursor', 'pageIndex', 'previousCursor', 'total']) ||
        typeof value.guidanceId !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(value.guidanceId) || !Array.isArray(value.items) || value.items.length > 100 ||
        !Number.isSafeInteger(value.total) || value.total < 0 || value.total > 100000 || !Number.isSafeInteger(value.pageIndex) || value.pageIndex < 0 || value.pageIndex > 999 ||
        typeof value.nextCursor !== 'string' || typeof value.previousCursor !== 'string' || !/^[A-Za-z0-9_-]{0,128}$/.test(value.nextCursor) || !/^[A-Za-z0-9_-]{0,128}$/.test(value.previousCursor)) return null;
    if ((value.total === 0 && (value.pageIndex !== 0 || value.items.length !== 0)) ||
        (value.total > 0 && value.pageIndex * 100 >= value.total) ||
        (value.pageIndex === 0 ? Boolean(value.previousCursor) : !value.previousCursor) ||
        (value.total > (value.pageIndex + 1) * 100 && (!value.nextCursor || value.items.length !== 100)) ||
        (value.total <= (value.pageIndex + 1) * 100 && (value.nextCursor || value.items.length !== value.total - value.pageIndex * 100))) return null;
    const items = value.items.map(normalizeHealthGuidanceItem);
    return items.includes(null) ? null : Object.freeze({...value, items: Object.freeze(items)});
  }

  function startHealthGuidance() {
    if (!runtime.bridge || !runtime.ready || runtime.state !== 'UNLOCKED' || runtime.pendingHealthGuidance || !runtime.healthSummary || runtime.healthGuide) return;
    const id = requestId();
    runtime.pendingHealthGuidance = id;
    local.healthGuideRequestCursor = '';
    local.healthGuideResetIndex = -1;
    runtime.bridge.getHealthGuidancePageV1(id, runtime.pageEpoch, runtime.sessionEpoch, '', '', (ack) => {
      if ((!ack || ack.accepted !== true || ack.errorCode !== 'OK') && runtime.pendingHealthGuidance === id) {
        runtime.pendingHealthGuidance = '';
        local.healthGuideResetIndex = -1;
        showErrorToast(ack?.errorCode || 'INTERNAL_FAILURE');
      }
    });
    refreshControls();
  }

  function onHealthGuidancePage(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    if (request !== runtime.pendingHealthGuidance || pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) return;
    runtime.pendingHealthGuidance = '';
    const requestCursor = local.healthGuideRequestCursor;
    const resetIndex = local.healthGuideResetIndex;
    local.healthGuideRequestCursor = '';
    local.healthGuideResetIndex = -1;
    const page = errorCode === 'OK' ? normalizeHealthGuidancePage(result) : null;
    if (!page) {
      showErrorToast(errorCode === 'OK' ? 'INTERNAL_FAILURE' : errorCode);
      if (runtime.healthGuide) pauseHealthGuidance();
      else refreshControls();
      return;
    }
    if (runtime.healthGuide && (page.guidanceId !== runtime.healthGuide.guidanceId || page.total !== runtime.healthGuide.total)) {
      showErrorToast('INTERNAL_FAILURE');
      pauseHealthGuidance();
      return;
    }
    const states = runtime.healthGuide?.states instanceof Uint8Array && runtime.healthGuide.states.length === page.total
      ? runtime.healthGuide.states : new Uint8Array(page.total);
    if (runtime.healthGuide && resetIndex >= 0 && resetIndex < states.length) {
      states[resetIndex] = 0;
    }
    page.items.forEach((item, index) => {
      const globalIndex = page.pageIndex * 100 + index;
      if (!item.available && states[globalIndex] === 0) states[globalIndex] = 2;
    });
    runtime.healthGuide = {guidanceId: page.guidanceId, items: page.items, total: page.total, pageIndex: page.pageIndex,
      currentCursor: requestCursor,
      previousCursor: page.previousCursor, nextCursor: page.nextCursor, itemIndex: Math.max(0, Math.min(page.items.length - 1, local.healthGuideTargetIndex - page.pageIndex * 100)), states};
    const banner = byId('fix-banner');
    if (banner) {
      banner.hidden = true;
      banner.style.setProperty('display', 'none', 'important');
    }
    showCurrentHealthGuideItem();
    refreshControls();
  }

  function showCurrentHealthGuideItem() {
    const guide = runtime.healthGuide;
    if (!guide) return;
    while (guide.itemIndex < guide.items.length && !guide.items[guide.itemIndex].available) {
      const globalIndex = guide.pageIndex * 100 + guide.itemIndex;
      if (guide.states[globalIndex] === 0) guide.states[globalIndex] = 2;
      guide.itemIndex += 1;
    }
    if (guide.itemIndex >= guide.items.length) {
      if (guide.nextCursor) {
        requestHealthGuidancePage(guide, guide.nextCursor, (guide.pageIndex + 1) * 100);
      } else {
        finishHealthGuidance();
      }
      return;
    }
    const item = guide.items[guide.itemIndex];
    const globalIndex = guide.pageIndex * 100 + guide.itemIndex;
    const badges = item.issueTypes.map((type) =>
      `<span class="pdm-security-issue-pill pdm-security-issue-${type.toLowerCase()}">${escapeHtml(t('security.issue.' + type.toLowerCase()))}</span>`,
    ).join(' ');
    const multi = item.issueTypes.length > 1
      ? `<div class="pdm-inline-0bc9a9c252">${escapeHtml(t('fix.guide.multiIssue').replace('{n}', item.issueTypes.length))}</div>`
      : '';
    openModal(`
      <div class="modal-header">
        <div class="modal-title">${svgIcon('wrench', 16)} ${escapeHtml(t('fix.modal.title'))}</div>
        <button class="modal-close" data-pdm-onclick="closeModal()">✕</button>
      </div>
      <div class="modal-body"><div class="pdm-inline-10532f003b">
        <div class="pdm-inline-d061091441">${escapeHtml(t('fix.progress.label'))} <strong class="pdm-inline-be74bc7ba3">${globalIndex + 1} / ${guide.total}</strong></div>
        <div class="pdm-inline-42a6ced8b6">${badges}</div>${multi}
        <div class="pdm-inline-f8689d220b">${escapeHtml(item.platform)}</div>
        <div class="pdm-inline-2ddc165c05">${t('fix.guide.hint')}</div>
      </div></div>
      <div class="modal-footer">
        <button class="btn btn-sm" id="health-guide-abandon">${escapeHtml(t('fix.button.abandon'))}</button>
        <div class="modal-footer-right">
          <button class="btn btn-sm" id="health-guide-prev">${escapeHtml(t('fix.button.prev'))}</button>
          <button class="btn btn-sm" id="health-guide-skip">${escapeHtml(t('fix.button.skip'))}</button>
          <button class="btn btn-primary btn-sm" id="health-guide-edit">${escapeHtml(t('fix.button.goto'))}</button>
        </div>
      </div>`);
    const modal = byId('active-modal');
    if (modal) {
      modal.dataset.pdmM4HealthGuide = 'true';
      byId('health-guide-prev')?.addEventListener('click', previousHealthGuideItem);
      byId('health-guide-skip')?.addEventListener('click', skipHealthGuideItem);
      byId('health-guide-abandon')?.addEventListener('click', abandonHealthGuidance);
      byId('health-guide-edit')?.addEventListener('click', editHealthGuideItem);
    }
    refreshControls();
  }

  function skipHealthGuideItem() {
    const guide = runtime.healthGuide;
    if (!guide) return;
    guide.states[guide.pageIndex * 100 + guide.itemIndex] = 2;
    guide.itemIndex += 1;
    if (guide.itemIndex >= guide.items.length && guide.nextCursor) {
      requestHealthGuidancePage(guide, guide.nextCursor, (guide.pageIndex + 1) * 100);
      return;
    }
    showCurrentHealthGuideItem();
  }

  function previousHealthGuideItem() {
    const guide = runtime.healthGuide;
    if (!guide) return;
    const currentIndex = guide.pageIndex * 100 + guide.itemIndex;
    if (currentIndex <= 0) return;
    const targetIndex = currentIndex - 1;
    const cursor = guide.itemIndex === 0 ? guide.previousCursor : guide.currentCursor;
    requestHealthGuidancePage(guide, cursor, targetIndex, targetIndex);
  }

  function requestHealthGuidancePage(guide, cursor, globalIndex, resetIndex = -1) {
    if (runtime.pendingHealthGuidance || !runtime.bridge) return;
    const id = requestId();
    runtime.pendingHealthGuidance = id;
    local.healthGuideTargetIndex = globalIndex;
    local.healthGuideRequestCursor = cursor;
    local.healthGuideResetIndex = resetIndex;
    runtime.bridge.getHealthGuidancePageV1(id, runtime.pageEpoch, runtime.sessionEpoch, guide.guidanceId, cursor, (ack) => {
      if ((!ack || ack.accepted !== true || ack.errorCode !== 'OK') && runtime.pendingHealthGuidance === id) {
        runtime.pendingHealthGuidance = '';
        local.healthGuideRequestCursor = '';
        local.healthGuideResetIndex = -1;
        showErrorToast(ack?.errorCode || 'INTERNAL_FAILURE');
        refreshControls();
      }
    });
    refreshControls();
  }

  function cancelHealthGuidanceRequest() {
    const pending = runtime.pendingHealthGuidance;
    runtime.pendingHealthGuidance = '';
    local.healthGuideRequestCursor = '';
    local.healthGuideResetIndex = -1;
    if (!pending || !runtime.bridge || runtime.pageEpoch <= 0) return;
    runtime.bridge.cancelRequestV1(requestId(), runtime.pageEpoch, pending, () => {});
  }

  function currentHealthGuideEntry() {
    const guide = runtime.healthGuide;
    if (!guide || guide.itemIndex < 0 || guide.itemIndex >= guide.items.length) return null;
    const globalIndex = guide.pageIndex * 100 + guide.itemIndex;
    return {guide, item: guide.items[guide.itemIndex], globalIndex};
  }

  function releaseHealthGuidance() {
    const guide = runtime.healthGuide;
    runtime.healthGuide = null;
    runtime.healthGuideEditTarget = null;
    local.healthGuideTargetIndex = 0;
    local.healthGuideRequestCursor = '';
    local.healthGuideResetIndex = -1;
    const banner = byId('fix-banner');
    if (banner) {
      banner.hidden = true;
      banner.style.setProperty('display', 'none', 'important');
      banner.replaceChildren();
    }
    if (!guide?.guidanceId || !runtime.bridge || runtime.pageEpoch <= 0 || runtime.sessionEpoch <= 0) return;
    runtime.bridge.releaseHealthGuidanceV1(requestId(), runtime.pageEpoch, runtime.sessionEpoch, guide.guidanceId, () => {});
  }

  function pauseHealthGuidance() {
    if (!runtime.healthGuide) return;
    cancelHealthGuidanceRequest();
    closeDemoModal();
    const banner = byId('fix-banner');
    if (banner) {
      banner.hidden = false;
      banner.style.setProperty('display', 'flex', 'important');
      banner.replaceChildren();
      const icon = document.createElement('span');
      icon.className = 'fix-banner-icon';
      icon.innerHTML = svgIcon('wrench', 16);
      const text = document.createElement('span');
      text.className = 'fix-banner-text';
      const remaining = Array.from(runtime.healthGuide.states).filter((value) => value === 0).length;
      text.textContent = `${t('fix.banner.title')} · ${t('fix.banner.remaining').replace('{n}', remaining)}`;
      const actions = document.createElement('span');
      actions.className = 'fix-banner-actions';
      const resume = document.createElement('button');
      resume.type = 'button'; resume.className = 'btn btn-primary btn-sm'; resume.id = 'health-guide-resume';
      resume.textContent = t('fix.banner.continue');
      resume.addEventListener('click', () => {
        const guide = runtime.healthGuide;
        if (!guide) return;
        if (guide.itemIndex >= guide.items.length) {
          if (guide.nextCursor) {
            requestHealthGuidancePage(guide, guide.nextCursor, (guide.pageIndex + 1) * 100);
          } else {
            finishHealthGuidance();
          }
        } else {
          requestHealthGuidancePage(
            guide,
            guide.currentCursor,
            guide.pageIndex * 100 + guide.itemIndex,
          );
        }
      });
      const abandon = document.createElement('button');
      abandon.type = 'button'; abandon.className = 'btn btn-sm'; abandon.id = 'health-guide-banner-abandon';
      abandon.textContent = t('fix.banner.abandon');
      abandon.addEventListener('click', abandonHealthGuidance);
      actions.append(abandon, resume);
      banner.append(icon, text, actions);
    }
    refreshControls();
  }

  function editHealthGuideItem() {
    const current = currentHealthGuideEntry();
    if (!current || !current.item.available || current.guide.states[current.globalIndex] !== 0) return;
    runtime.healthGuideEditTarget = {
      guidanceId: current.guide.guidanceId,
      issueId: current.item.issueId,
      recordId: current.item.recordId,
      globalIndex: current.globalIndex,
    };
    closeDemoModal();
    runtime.vaultQuery = ''; runtime.vaultFilter = 'ALL'; runtime.vaultView = 'LIST';
    resetVaultPagePosition(); switchProductView('vault');
    locateHealthRecord({recordId: current.item.recordId, revision: current.item.recordRevision}, true);
  }

  function finishHealthGuidance() {
    const guide = runtime.healthGuide;
    if (!guide) return;
    const processed = Array.from(guide.states).filter((value) => value === 1).length;
    const skipped = Array.from(guide.states).filter((value) => value === 2).length;
    const total = guide.total;
    closeDemoModal();
    releaseHealthGuidance();
    openModal(`
      <div class="modal-header"><div class="modal-title">${escapeHtml(t('fix.progress.label'))}</div><button class="modal-close" data-pdm-onclick="closeModal()">✕</button></div>
      <div class="modal-body"><div class="pdm-inline-670b19889e">
        <div class="pdm-inline-f11bfb69de">✓</div>
        <div class="pdm-inline-30e294142f">${escapeHtml(t('fix.progress.complete'))}</div>
        <div class="pdm-inline-db0d356a5d">${escapeHtml(t('fix.progress.summary').replace('{total}', total).replace('{done}', processed).replace('{skipped}', skipped))}</div>
      </div></div>
      <div class="modal-footer"><div class="modal-footer-right"><button class="btn btn-primary btn-sm" data-pdm-onclick="closeModal()">${escapeHtml(t('fix.button.finish'))}</button></div></div>`);
    const modal = byId('active-modal');
    if (modal) modal.dataset.pdmM4HealthGuideComplete = 'true';
    refreshControls();
  }

  function showHealthGuidanceProgress() {
    const guide = runtime.healthGuide;
    if (!guide) return;
    const processed = Array.from(guide.states).filter((value) => value === 1).length;
    openModal(`
      <div class="modal-header">
        <div class="modal-title">${escapeHtml(t('fix.progress.label'))}</div>
        <button class="modal-close" data-pdm-onclick="closeModal()">✕</button>
      </div>
      <div class="modal-body"><div class="pdm-inline-670b19889e">
        <div class="pdm-inline-f11bfb69de">✓</div>
        <div class="pdm-inline-30e294142f">${escapeHtml(t('fix.progress.fixed').replace('{done}', processed).replace('{total}', guide.total))}</div>
        <div class="pdm-inline-db0d356a5d">${escapeHtml(t('fix.progress.continue'))}</div>
      </div></div>
      <div class="modal-footer">
        <button class="btn btn-sm" id="health-guide-progress-pause">${escapeHtml(t('fix.button.back'))}</button>
        <div class="modal-footer-right"><button class="btn btn-primary btn-sm" id="health-guide-progress-continue">${escapeHtml(t('fix.button.continue'))}</button></div>
      </div>`);
    const modal = byId('active-modal');
    if (modal) modal.dataset.pdmM4HealthGuideProgress = 'true';
    byId('health-guide-progress-pause')?.addEventListener('click', pauseHealthGuidance);
    byId('health-guide-progress-continue')?.addEventListener('click', () => {
      closeDemoModal();
      showCurrentHealthGuideItem();
    });
    refreshControls();
  }

  function abandonHealthGuidance() {
    closeDemoModal();
    releaseHealthGuidance();
    showFixedToast('已放弃逐个引导', 'Guidance abandoned', 'info');
    refreshControls();
  }

  function normalizeHealthRescan(value) {
    if (!hasExactKeys(value, ['completed', 'failed', 'scanId', 'skipped', 'state', 'total', 'updated', 'workerCount']) ||
        typeof value.scanId !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(value.scanId) ||
        !['RUNNING', 'CANCELLING', 'COMPLETED', 'CANCELLED', 'FAILED'].includes(value.state) ||
        !Number.isSafeInteger(value.workerCount) || value.workerCount < 0 || value.workerCount > 8) return null;
    for (const key of ['total', 'completed', 'updated', 'skipped', 'failed']) {
      if (!Number.isSafeInteger(value[key]) || value[key] < 0 || value[key] > 2147483647) return null;
    }
    if (value.completed > value.total || value.updated + value.skipped + value.failed > value.completed ||
        value.state === 'COMPLETED' && value.completed !== value.total) return null;
    return Object.freeze({...value});
  }

  function healthRescanActive() {
    return ['RUNNING', 'CANCELLING'].includes(runtime.healthRescan?.state);
  }

  function renderM4HealthRescan() {
    renderHealthRescanStatus(runtime.healthRescan,
      runtime.healthRescanCancelQueued ? 'CANCEL' : runtime.pendingHealthRescan?.action || '',
      runtime.healthRescanError ? errorText(runtime.healthRescanError) : '');
  }

  function stopHealthRescanPolling() {
    window.clearTimeout(runtime.healthRescanTimer);
    runtime.healthRescanTimer = 0;
  }

  function refreshHealthRescanSummary() {
    if (local.healthRescanRefreshPending && state.currentNav === 'security' && !document.hidden &&
        !runtime.pendingHealthOverview && !Object.values(runtime.pendingHealthIssues).some(Boolean)) {
      requestHealthSummary(true);
    }
  }

  function syncHealthRescanPolling(immediate = false) {
    stopHealthRescanPolling();
    if (runtime.state !== 'UNLOCKED' || state.currentNav !== 'security' || document.hidden ||
        !healthRescanActive() || runtime.pendingHealthRescan || runtime.healthRescanError) return;
    if (immediate) requestHealthRescan('STATUS');
    else runtime.healthRescanTimer = window.setTimeout(() => {
      runtime.healthRescanTimer = 0;
      syncHealthRescanPolling(true);
    }, 500);
  }

  function startHealthRescan() {
    if (healthRescanActive()) {
      if (runtime.healthRescanError) requestHealthRescan('STATUS');
      return;
    }
    requestHealthRescan('START');
  }

  function cancelHealthRescan() {
    if (!healthRescanActive() || runtime.healthRescan?.state === 'CANCELLING' ||
        runtime.pendingHealthRescan?.action === 'CANCEL') return;
    // 状态读取很短；记住点击，回执后先取消，不让轮询造成按钮反复禁用。
    runtime.healthRescanCancelQueued = true;
    stopHealthRescanPolling();
    if (!runtime.pendingHealthRescan) requestHealthRescan('CANCEL');
    renderM4HealthRescan();
    refreshControls();
  }

  function requestHealthRescan(action) {
    if (runtime.state !== 'UNLOCKED' || !runtime.ready || !runtime.bridge || runtime.pendingHealthRescan ||
        (action !== 'START' && !healthRescanActive())) return;
    stopHealthRescanPolling();
    const id = requestId();
    const scanId = action === 'START' ? '' : runtime.healthRescan.scanId;
    runtime.pendingHealthRescan = {id, action, scanId};
    runtime.healthRescanError = '';
    if (action === 'CANCEL') runtime.healthRescanCancelQueued = false;
    renderM4HealthRescan();
    refreshControls();
    const callback = (ack) => {
      if (runtime.pendingHealthRescan?.id === id && (!ack || ack.accepted !== true || ack.errorCode !== 'OK')) {
        onHealthRescan(id, runtime.pageEpoch, runtime.sessionEpoch, ack?.errorCode || 'INTERNAL_FAILURE', 0, 0, null);
      }
    };
    const args = [id, runtime.pageEpoch, runtime.sessionEpoch];
    if (action !== 'START') args.push(scanId);
    args.push(callback);
    runtime.bridge[{
      START: 'startHealthRescanV1', STATUS: 'getHealthRescanStatusV1', CANCEL: 'cancelHealthRescanV1',
    }[action]](...args);
  }

  function onHealthRescan(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    const pending = runtime.pendingHealthRescan;
    if (!pending || pending.id !== request || pageEpoch !== runtime.pageEpoch ||
        sessionEpoch !== runtime.sessionEpoch || runtime.state !== 'UNLOCKED') return;
    runtime.pendingHealthRescan = null;
    const scan = errorCode === 'OK' ? normalizeHealthRescan(result) : null;
    const previous = runtime.healthRescan;
    if (scan && (!pending.scanId || scan.scanId === pending.scanId) &&
        (scan.scanId !== previous?.scanId || scan.completed >= previous.completed && scan.total >= previous.total)) {
      runtime.healthRescan = scan;
      runtime.healthRescanError = '';
      if (!healthRescanActive()) {
        runtime.healthRescanCancelQueued = false;
        local.healthRescanRefreshPending = true;
        runtime.healthRescanVaultDirty = true;
        runtime.healthRescanVaultRequest = '';
        refreshHealthRescanSummary();
      }
    } else {
      runtime.healthRescanError = errorCode === 'OK' ? 'INTERNAL_FAILURE' : errorCode;
      if (errorCode === 'NOT_FOUND' && previous) {
        runtime.healthRescan = Object.freeze({...previous, state: 'FAILED', workerCount: 0});
        runtime.healthRescanCancelQueued = false;
      }
      if (['SESSION_REQUIRED', 'STALE_SESSION', 'STALE_PAGE'].includes(runtime.healthRescanError)) {
        applyLocked('session_invalidated');
        return;
      }
    }
    if (runtime.healthRescanCancelQueued && healthRescanActive()) requestHealthRescan('CANCEL');
    else syncHealthRescanPolling();
    renderM4HealthRescan();
    refreshControls();
  }

  function clearHealthAuthority() {
    stopHealthRescanPolling();
    runtime.healthRescan = null;
    runtime.pendingHealthRescan = null;
    runtime.healthRescanCancelQueued = false;
    runtime.healthRescanError = '';
    local.healthRescanRefreshPending = false;
    runtime.healthRescanVaultDirty = false;
    runtime.healthRescanVaultRequest = '';
    renderM4HealthRescan();
    const modal = byId('active-modal');
    if (
      modal?.dataset.pdmM4HealthGuide === 'true' ||
      modal?.dataset.pdmM4HealthGuideProgress === 'true' ||
      modal?.dataset.pdmM4HealthGuideComplete === 'true'
    ) {
      closeDemoModal();
    }
    runtime.pendingHealthSummary = '';
    runtime.pendingHealthOverview = '';
    local.healthOverviewMode = '';
    runtime.healthSingleOrigin = null;
    runtime.pendingHealthGuidance = '';
    local.healthGuideRequestCursor = '';
    releaseHealthGuidance();
    runtime.pendingStaleThreshold = '';
    runtime.pendingStaleDays = 0;
    runtime.healthRevision = '';
    resetHealthSnapshot();
    refreshControls();
  }

  function resetHealthSnapshot() {
    runtime.healthSummary = null;
    runtime.healthError = '';
    for (const kind of ['WEAK', 'DUPLICATE', 'STALE']) {
      runtime.pendingHealthIssues[kind] = '';
      local.healthPagerFocus[kind] = '';
      runtime.healthPages[kind] = {items: [], groups: [], total: 0, nextCursor: '', previousCursor: '', pageIndex: 0, error: ''};
    }
    clearHealthSurface();
  }

  function invalidateHealthRequests() {
    const pending = [
      runtime.pendingHealthSummary,
      ...Object.values(runtime.pendingHealthIssues),
    ].filter(Boolean);
    runtime.pendingHealthSummary = '';
    resetHealthSnapshot();
    if (!runtime.bridge || !runtime.ready || runtime.pageEpoch <= 0) return;
    for (const request of pending) {
      runtime.bridge.cancelRequestV1(
        requestId(),
        runtime.pageEpoch,
        request,
        () => {},
      );
    }
  }

  function clearHealthSurface() {
    for (const id of ['weak-issues', 'dup-issues', 'stale-issues']) {
      const container = byId(id);
      container?.replaceChildren();
      if (container) {
        container.style.minHeight = '';
        container.classList.remove('pdm-health-page-stable');
        container.removeAttribute('aria-busy');
      }
      const count = container?.parentElement?.querySelector('.issue-count');
      if (count) count.textContent = '';
    }
    const root = byId('page-security');
    root?.querySelector('.score-num')?.replaceChildren();
    root?.querySelector('.hero-grade')?.replaceChildren();
    root?.querySelector('.hero-info h2')?.replaceChildren();
    root?.querySelector('.hero-info p')?.replaceChildren();
    const progress = root?.querySelector('.score-ring .progress');
    progress?.setAttribute('stroke-dashoffset', '377');
  }

  function healthPage(kind) { return runtime.healthPages[kind]; }

  function requestHealthSummary(preserveSnapshot = false) {
    if (runtime.state !== 'UNLOCKED' || !runtime.ready || !runtime.bridge || runtime.pendingHealthSummary) return;
    if (!preserveSnapshot) resetHealthSnapshot();
    local.healthRescanRefreshPending = false;
    const id = requestId();
    runtime.pendingHealthSummary = id;
    if (!preserveSnapshot || !runtime.healthSummary) renderM4Health();
    runtime.bridge.getHealthSummaryV1(id, runtime.pageEpoch, runtime.sessionEpoch, (ack) => {
      if ((!ack || ack.accepted !== true || ack.errorCode !== 'OK') && runtime.pendingHealthSummary === id) {
        runtime.pendingHealthSummary = '';
        runtime.healthError = ack?.errorCode || 'INTERNAL_FAILURE';
        renderM4Health();
      }
    });
  }

  function requestHealthIssues(kind, cursor = '') {
    const page = healthPage(kind);
    if (runtime.state !== 'UNLOCKED' || !runtime.ready || !runtime.bridge || runtime.pendingHealthIssues[kind]) return;
    const id = requestId();
    runtime.pendingHealthIssues[kind] = id;
    setHealthCardBusy(kind, true);
    refreshControls();
    runtime.bridge.listHealthIssuesV1(id, runtime.pageEpoch, runtime.sessionEpoch, kind, cursor, 20, (ack) => {
      if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
        if (runtime.pendingHealthIssues[kind] === id) {
          runtime.pendingHealthIssues[kind] = '';
          runtime.healthPages[kind] = {...healthPage(kind), error: ack?.errorCode || 'INTERNAL_FAILURE'};
          setHealthCardBusy(kind, false);
          renderM4HealthCardWithFocus(kind);
          refreshControls();
        }
      }
    });
  }

  function requestHealth() {
    requestHealthSummary();
  }

  function onHealthSummary(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    if (request !== runtime.pendingHealthSummary || pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) return;
    runtime.pendingHealthSummary = '';
    queueRatingRefresh();
    if (errorCode !== 'OK') {
      runtime.healthError = errorCode;
    } else {
      const summary = normalizeHealthSummary(result);
      if (!summary) runtime.healthError = 'INTERNAL_FAILURE';
      else {
        runtime.healthSummary = summary;
        runtime.healthError = '';
        for (const kind of ['WEAK', 'DUPLICATE', 'STALE']) {
          const page = summary.pages[kind];
          runtime.healthPages[kind] = {...page, error: ''};
        }
      }
    }
    renderM4Health();
    refreshControls();
    refreshHealthRescanSummary();
  }

  function onHealthIssues(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    const kind = ['WEAK', 'DUPLICATE', 'STALE'].find((value) => runtime.pendingHealthIssues[value] === request);
    if (!kind || pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) return;
    const focusedPager = document.activeElement;
    const shouldRestorePager = Boolean(
      local.healthPagerFocus[kind] &&
      focusedPager instanceof HTMLElement &&
      focusedPager.dataset.pdmM4HealthPager === local.healthPagerFocus[kind]
    );
    runtime.pendingHealthIssues[kind] = '';
    setHealthCardBusy(kind, false);
    if (errorCode !== 'OK') {
      runtime.healthPages[kind] = {...healthPage(kind), error: errorCode};
    } else {
      const page = normalizeHealthIssuePage(result, kind);
      if (!page || (runtime.healthSummary && page.healthRevision !== runtime.healthSummary.healthRevision)) {
        runtime.healthPages[kind] = {...healthPage(kind), error: 'INTERNAL_FAILURE'};
      } else {
        runtime.healthPages[kind] = {...page, error: ''};
      }
    }
    renderM4HealthCardWithFocus(kind);
    refreshHealthRescanSummary();
    refreshControls();
    restoreHealthPagerFocus(kind, shouldRestorePager);
  }

  function restoreHealthPagerFocus(kind, shouldRestore) {
    const direction = local.healthPagerFocus[kind];
    local.healthPagerFocus[kind] = '';
    if (!direction || !shouldRestore) return;
    const id = {
      WEAK: 'weak-issues',
      DUPLICATE: 'dup-issues',
      STALE: 'stale-issues',
    }[kind];
    const container = byId(id);
    const opposite = direction === 'next' ? 'previous' : 'next';
    const candidates = [direction, opposite].map((value) =>
      container?.querySelector(`[data-pdm-m4-health-pager="${value}"]`)
    );
    const target = candidates.find((button) =>
      button instanceof HTMLButtonElement && !button.disabled
    );
    target?.focus({preventScroll: true});
  }

  return {
    appendHealthItem, renderM4HealthBody, renderM4Health, changeHealthPage,
    restoreHealthSingleOrigin, requestHealthOverview, cancelPendingHealthOverview,
    onHealthOverview, locateHealthRecord, cancelHealthLocate, onHealthLocated,
    normalizeHealthSummary, normalizeHealthIssuePage, normalizeHealthGuidancePage,
    startHealthGuidance, onHealthGuidancePage, cancelHealthGuidanceRequest,
    currentHealthGuideEntry, pauseHealthGuidance, finishHealthGuidance,
    showHealthGuidanceProgress, healthRescanActive, refreshHealthRescanSummary,
    syncHealthRescanPolling, startHealthRescan, cancelHealthRescan, requestHealthRescan,
    onHealthRescan, clearHealthAuthority, invalidateHealthRequests, healthPage,
    requestHealthSummary, requestHealth, onHealthSummary, onHealthIssues,
  };
};
