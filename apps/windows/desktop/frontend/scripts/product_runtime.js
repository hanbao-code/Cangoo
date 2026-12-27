(() => {
  'use strict';

  const CONTRACT_VERSION = '1.1.0';
  const runtime = {
    pendingStrengthRetries: new Map(),
    ratingVaultDirty: false,
    ratingHealthDirty: false,
    pendingRatingLocation: '',
    recoveryInvalidListRequest: '',
    recoveryInvalidRatingRequest: '',
    recoveryFollow: null,
    bridge: null,
    editorLauncher: null,
    transferLauncher: null,
    transferOpening: false,
    editorIntentId: '',
    editorInstanceId: '',
    editorTarget: null,
    pageEpoch: 0,
    sessionEpoch: 0,
    state: 'STARTING',
    ready: false,
    selectionTicket: '',
    backup: null,
    targetKind: 'NONE',
    targetLocked: false,
    displayPath: '',
    databaseLabel: '',
    upgradeBackupName: '',
    pendingHandshake: '',
    pendingContact: null,
    pendingChoose: '',
    openAfterChoose: false,
    pendingRecent: '',
    pendingRecentEntry: null,
    pendingRemove: '',
    pendingRemoveIndex: -1,
    pendingRemoveFocusKey: '',
    pendingOpen: '',
    pendingLock: '',
    pendingList: '',
    pendingListKey: '',
    pendingDetails: '',
    pendingDetailsTarget: null,
    queuedDetailsTarget: null,
    retiredDetailsRequest: '',
    pendingFavorite: '',
    pendingFavoriteRecordId: 0,
    fieldRead: null,
    editorFieldMeta: null,
    editorPreparing: false,
    recordTextModal: null,
    totpDisplay: null,
    pendingTotpCopy: '',
    pendingReveal: '',
    revealTarget: null,
    activeReveal: null,
    activeRecoveryReveal: null,
    pendingRecoveryCopy: '',
    pendingRecoveryMark: '',
    recoveryMarkTarget: null,
    pendingAccountCopy: '',
    pendingPasswordCopy: '',
    pendingClipboardClear: '',
    pendingCreate: '',
    pendingGenerate: '',
    pendingGeneratedCopy: '',
    pendingStrength: '',
    pendingStrengthVersion: 0,
    retiredStrengthRequest: '',
    strengthReport: null,
    generateTarget: '',
    toolGeneratedLeaseId: '',
    toolGeneratedElement: null,
    formGeneratedLeaseId: '',
    formGeneratedElement: null,
    createModalActive: false,
    createCooldownUntil: 0,
    pendingEditOpen: '',
    editOpenPurpose: '',
    editOpenRecordId: 0,
    editOpenRevision: '',
    pendingEditSave: '',
    editSubmittedLeaseId: '',
    editModalActive: false,
    editRecordId: 0,
    editRevision: '',
    editLeaseId: '',
    editHasTotp: false,
    editTotpAction: 'KEEP',
    editPasswordDirty: false,
    editConflict: false,
    editReloadRevision: '',
    editGenerateAfterOpen: false,
    editCooldownUntil: 0,
    pendingDeletePrepare: '',
    pendingDeleteCommit: '',
    deleteModalActive: false,
    deleteRecordId: 0,
    deleteRevision: '',
    deleteLabel: '',
    clipboardKind: 'NONE',
    clipboardMode: 'COUNTDOWN',
    clipboardRemaining: 0,
    clipboardOwned: false,
    vaultItems: [],
    vaultCounts: {all: 0, favorite: 0, weak: 0, duplicate: 0, similar: 0},
    vaultTotal: 0,
    vaultRevision: '',
    vaultNextCursor: '',
    vaultCursor: '',
    vaultCursorHistory: [],
    vaultQuery: '',
    vaultFilter: 'ALL',
    vaultSort: 'UPDATED',
    vaultView: 'LIST',
    pendingHealthSummary: '',
    healthRescan: null,
    pendingHealthRescan: null,
    healthRescanTimer: 0,
    healthRescanCancelQueued: false,
    healthRescanError: '',
    healthRescanVaultDirty: false,
    healthRescanVaultRequest: '',
    pendingHealthIssues: {WEAK: '', DUPLICATE: '', STALE: ''},
    pendingHealthLocate: '',
    healthEditRecordId: 0,
    healthSingleOrigin: null,
    pendingHealthOverview: '',
    pendingHealthGuidance: '',
    healthGuide: null,
    healthGuideEditTarget: null,
    pendingStaleThreshold: '',
    pendingStaleDays: 0,
    healthRevision: '',
    healthSummary: null,
    healthPages: {
      WEAK: {items: [], groups: [], total: 0, nextCursor: '', previousCursor: '', pageIndex: 0, error: ''},
      DUPLICATE: {items: [], groups: [], total: 0, nextCursor: '', previousCursor: '', pageIndex: 0, error: ''},
      STALE: {items: [], groups: [], total: 0, nextCursor: '', previousCursor: '', pageIndex: 0, error: ''},
    },
    healthError: '',
    selectedRecordId: 0,
    selectedRevision: '',
    selectedDetails: null,
    searchTimer: 0,
    pendingNoteList: '',
    pendingNoteListKey: '',
    pendingNoteDetails: '',
    pendingNoteFieldRead: '',
    pendingNoteSave: '',
    pendingNoteFavorite: '',
    pendingNoteFavoriteId: 0,
    pendingNoteDeletePrepare: '',
    pendingNoteDeleteCommit: '',
    pendingNoteCreate: '',
    noteCreateModalActive: false,
    noteCreateCooldownUntil: 0,
    noteItems: [],
    noteTotal: 0,
    noteAllCount: 0,
    noteFavoriteCount: 0,
    noteRevision: '',
    noteNextCursor: '',
    noteCursor: '',
    noteCursorHistory: [],
    notePageInvalidated: false,
    noteQuery: '',
    noteFilter: 'ALL',
    noteSort: 'UPDATED',
    selectedNoteId: 0,
    selectedNoteRevision: '',
    selectedNoteDetails: null,
    noteSearchTimer: 0,
    pendingChangeKey: '',
    changeKeyModalActive: false,
    changeKeyCooldownUntil: 0,
    changeKeyProgressPhase: '',
    changeKeyBusyVisible: false,
    changeKeyTerminalReason: '',
    settingsRevision: '',
    settings: null,
    themePreference: 'DARK',
    effectiveTheme: 'DARK',
    language: 'ZH',
    uiFontScale: '100',
    pendingTheme: '',
    pendingThemeValue: '',
    pendingLanguage: '',
    pendingLanguageValue: '',
    pendingUiFontScale: '',
    pendingUiFontScaleValue: '',
    pendingStartupAutofill: '',
    pendingDefaultView: '',
    pendingSidebarText: '',
    pendingClipboardPolicy: '',
    pendingSort: '',
    pendingClose: '',
    pendingCloseValue: '',
    pendingAutoLock: '',
    pendingAutoLockEnabled: false,
    pendingAutoLockMinutes: 5,
    pendingGeneratorDefaults: '',
    pendingGeneratorPolicy: null,
    queuedGeneratorPolicy: null,
    generatorCommittedPolicy: null,
    generatorDraftDirty: false,
    generatorLastValidLength: 20,
    generatorGenerateAfterSaveKey: '',
    pendingQuickbarOpen: '',
    pendingQuickbarEnabled: '',
    pendingQuickbarEnabledValue: false,
    pendingQuickbarIdleSeconds: 30,
    pendingQuickbarHotkey: '',
    pendingQuickbarHotkeyValue: '',
    hotkeyRecording: false,
    lastLockReason: '',
    lockedNotice: '',
    settingsProjectionSource: 'DEFAULT',
    settingsProjectionCount: 0,
    systemThemeProjectionCount: 0,
    themeSuccessToastCount: 0,
    hostWindowPresentable: false,
    pageUnloading: false,
  };

  const TOAST_PRESENTATION_AVAILABLE = (
    typeof setToastPresentationVisible === 'function'
  );
  if (TOAST_PRESENTATION_AVAILABLE) setToastPresentationVisible(false);

  const publicProduct = {};
  Object.defineProperties(publicProduct, {
    ready: {enumerable: true, get: () => runtime.ready},
    bootstrapVersion: {enumerable: true, value: 1},
  });
  Object.freeze(publicProduct);
  Object.defineProperty(window, 'pdmProduct', {
    configurable: false,
    enumerable: false,
    value: publicProduct,
    writable: false,
  });

  function snapshot() {
    return Object.freeze({
      ready: runtime.ready,
      state: runtime.state,
      pageEpoch: runtime.pageEpoch,
      sessionEpoch: runtime.sessionEpoch,
      targetKind: runtime.targetKind,
      displayPath: runtime.displayPath,
      pendingChoose: Boolean(runtime.pendingChoose),
      pendingRecent: Boolean(runtime.pendingRecent),
      pendingRemove: Boolean(runtime.pendingRemove),
      pendingOpen: Boolean(runtime.pendingOpen),
      pendingLock: Boolean(runtime.pendingLock),
      pendingList: Boolean(runtime.pendingList),
      pendingDetails: Boolean(runtime.pendingDetails),
      pendingReveal: Boolean(runtime.pendingReveal),
      activeReveal: Boolean(runtime.activeReveal),
      pendingAccountCopy: Boolean(runtime.pendingAccountCopy),
      pendingPasswordCopy: Boolean(runtime.pendingPasswordCopy),
      pendingClipboardClear: Boolean(runtime.pendingClipboardClear),
      pendingCreate: Boolean(runtime.pendingCreate),
      pendingGenerate: Boolean(runtime.pendingGenerate),
      hasToolGeneratedLease: Boolean(runtime.toolGeneratedLeaseId),
      hasFormGeneratedLease: Boolean(runtime.formGeneratedLeaseId),
      pendingGeneratedCopy: Boolean(runtime.pendingGeneratedCopy),
      pendingStrength: Boolean(runtime.pendingStrength),
      pendingGeneratorDefaults: Boolean(runtime.pendingGeneratorDefaults),
      generatorDraftDirty: runtime.generatorDraftDirty,
      createModalActive: runtime.createModalActive,
      createCoolingDown: runtime.createCooldownUntil > Date.now(),
      pendingEditOpen: Boolean(runtime.pendingEditOpen),
      pendingEditSave: Boolean(runtime.pendingEditSave),
      editModalActive: runtime.editModalActive,
      editCoolingDown: runtime.editCooldownUntil > Date.now(),
      editConflict: runtime.editConflict,
      editHasLease: Boolean(runtime.editLeaseId),
      editReloadReady: Boolean(runtime.editReloadRevision),
      pendingDeletePrepare: Boolean(runtime.pendingDeletePrepare),
      pendingDeleteCommit: Boolean(runtime.pendingDeleteCommit),
      deleteModalActive: runtime.deleteModalActive,
      clipboardKind: runtime.clipboardKind,
      clipboardMode: runtime.clipboardMode,
      clipboardRemaining: runtime.clipboardRemaining,
      clipboardOwned: runtime.clipboardOwned,
      vaultItemCount: runtime.vaultItems.length,
      vaultTotal: runtime.vaultTotal,
      vaultHasNextPage: Boolean(runtime.vaultNextCursor),
      selectedRecordId: runtime.selectedRecordId,
      pendingNoteList: Boolean(runtime.pendingNoteList),
      pendingNoteDetails: Boolean(runtime.pendingNoteDetails),
      pendingNoteCreate: Boolean(runtime.pendingNoteCreate),
      noteCreateModalActive: runtime.noteCreateModalActive,
      noteCreateCoolingDown: (
        runtime.noteCreateCooldownUntil > Date.now()
      ),
      noteItemCount: runtime.noteItems.length,
      noteTotal: runtime.noteTotal,
      noteHasNextPage: Boolean(runtime.noteNextCursor),
      selectedNoteId: runtime.selectedNoteId,
      pendingChangeKey: Boolean(runtime.pendingChangeKey),
      changeKeyModalActive: runtime.changeKeyModalActive,
      changeKeyCoolingDown: runtime.changeKeyCooldownUntil > Date.now(),
      changeKeyProgressPhase: runtime.changeKeyProgressPhase,
      changeKeyBusyVisible: runtime.changeKeyBusyVisible,
      settingsRevision: runtime.settingsRevision,
      hasSettingsSnapshot: Boolean(runtime.settings),
      themePreference: runtime.themePreference,
      effectiveTheme: runtime.effectiveTheme,
      language: runtime.language,
      pendingTheme: Boolean(runtime.pendingTheme),
      pendingThemeValue: runtime.pendingThemeValue,
      pendingLanguage: Boolean(runtime.pendingLanguage),
      pendingLanguageValue: runtime.pendingLanguageValue,
      pendingUiFontScale: Boolean(runtime.pendingUiFontScale),
      pendingUiFontScaleValue: runtime.pendingUiFontScaleValue,
      pendingClose: Boolean(runtime.pendingClose),
      pendingCloseValue: runtime.pendingCloseValue,
      pendingAutoLock: Boolean(runtime.pendingAutoLock),
      pendingAutoLockEnabled: runtime.pendingAutoLockEnabled,
      pendingAutoLockMinutes: runtime.pendingAutoLockMinutes,
      pendingQuickbarOpen: Boolean(runtime.pendingQuickbarOpen),
      pendingQuickbarEnabled: Boolean(runtime.pendingQuickbarEnabled),
      pendingQuickbarEnabledValue: runtime.pendingQuickbarEnabledValue,
      pendingQuickbarIdleSeconds: runtime.pendingQuickbarIdleSeconds,
      pendingQuickbarHotkey: Boolean(runtime.pendingQuickbarHotkey),
      pendingQuickbarHotkeyValue: runtime.pendingQuickbarHotkeyValue,
      hotkeyRecording: runtime.hotkeyRecording,
      quickbarEnabled: runtime.settings?.quickbarEnabled ?? false,
      quickbarIdleSeconds: runtime.settings?.quickbarIdleSeconds ?? 30,
      quickbarHotkey: runtime.settings?.quickbarHotkey ?? '',
      quickbarRegistration: runtime.settings?.quickbarRegistration ?? 'DISABLED',
      autoLockEnabled: runtime.settings?.autoLockEnabled ?? false,
      autoLockMinutes: runtime.settings?.autoLockMinutes ?? 0,
      lastLockReason: runtime.lastLockReason,
      settingsProjectionSource: runtime.settingsProjectionSource,
      settingsProjectionCount: runtime.settingsProjectionCount,
      systemThemeProjectionCount: runtime.systemThemeProjectionCount,
      themeSuccessToastCount: runtime.themeSuccessToastCount,
      localizedRuntimeTextIssueCount: localizedRuntimeTextIssueCount(),
    });
  }

  function isLockedConnectionReady(expectedTerminalReason) {
    const password = byId('db-password');
    const path = byId('db-path');
    const startup = byId('startup-page');
    const minimizedBar = byId('startup-minimized-bar');
    const recentsList = byId('recent-list');
    const sortDropdown = byId('sort-dropdown');
    const quickbar = byId('quickbar-overlay');
    const generatedOutput = byId('gen-output');
    const feedback = byId('connection-feedback');
    const topbarTitle = byId('topbar-title');
    const navigation = Array.from(
      document.querySelectorAll('.nav-item[data-nav]'),
    );
    const activeNavigation = navigation.filter(
      (item) => item.classList.contains('active'),
    );
    const currentNavigation = navigation.filter(
      (item) => item.getAttribute('aria-current') === 'page',
    );
    const sensitive = (
      window.pdmSensitiveDom &&
      typeof window.pdmSensitiveDom.snapshot === 'function'
    ) ? window.pdmSensitiveDom.snapshot() : null;
    const expectedTerminalMatches = (
      typeof expectedTerminalReason === 'undefined' ||
      (
        [
          'CHANGE_KEY_SUCCESS',
          'CHANGE_KEY_RESTORED',
        ].includes(expectedTerminalReason) &&
        runtime.changeKeyTerminalReason === expectedTerminalReason
      )
    );
    const noPendingRequests = [
      runtime.pendingHandshake,
      runtime.pendingChoose,
      runtime.pendingRecent,
      runtime.pendingRemove,
      runtime.pendingOpen,
      runtime.pendingLock,
      runtime.pendingList,
      runtime.pendingListKey,
      runtime.pendingDetails,
      runtime.retiredDetailsRequest,
      runtime.pendingFavorite,
      runtime.pendingReveal,
      runtime.pendingAccountCopy,
      runtime.pendingPasswordCopy,
      runtime.pendingClipboardClear,
      runtime.pendingCreate,
      runtime.pendingGenerate,
      runtime.pendingGeneratedCopy,
      runtime.pendingStrength,
      runtime.retiredStrengthRequest,
      runtime.pendingEditOpen,
      runtime.pendingEditSave,
      runtime.pendingDeletePrepare,
      runtime.pendingDeleteCommit,
      runtime.pendingNoteList,
      runtime.pendingNoteListKey,
      runtime.pendingNoteDetails,
      runtime.pendingNoteCreate,
      runtime.pendingChangeKey,
      runtime.pendingTheme,
      runtime.pendingLanguage,
      runtime.pendingUiFontScale,
      runtime.pendingSort,
      runtime.pendingClose,
      runtime.pendingAutoLock,
      runtime.pendingGeneratorDefaults,
      runtime.pendingQuickbarOpen,
      runtime.pendingQuickbarEnabled,
      runtime.pendingQuickbarHotkey,
    ].every((value) => !value);
    return Boolean(
      runtime.ready &&
      runtime.state === 'LOCKED' &&
      Number.isSafeInteger(runtime.pageEpoch) &&
      runtime.pageEpoch > 0 &&
      runtime.sessionEpoch === 0 &&
      password instanceof HTMLInputElement &&
      password.value === '' &&
      password.type === 'password' &&
      path instanceof HTMLInputElement &&
      path.value === runtime.displayPath &&
      runtime.selectionTicket === '' &&
      noPendingRequests &&
      !runtime.createModalActive &&
      !runtime.editModalActive &&
      !runtime.deleteModalActive &&
      !runtime.noteCreateModalActive &&
      !runtime.changeKeyModalActive &&
      !activeCreateModal() &&
      !activeEditModal() &&
      !activeDeleteModal() &&
      !activeNoteCreateModal() &&
      !activeChangeKeyModal() &&
      sortDropdown &&
      !sortDropdown.classList.contains('open') &&
      quickbar &&
      !quickbar.classList.contains('visible') &&
      runtime.vaultItems.length === 0 &&
      runtime.noteItems.length === 0 &&
      runtime.selectedDetails === null &&
      runtime.selectedNoteDetails === null &&
      runtime.selectedRecordId === 0 &&
      runtime.selectedNoteId === 0 &&
      passwords.length === 0 &&
      notes.length === 0 &&
      runtime.revealTarget === null &&
      runtime.activeReveal === null &&
      !runtime.toolGeneratedLeaseId &&
      runtime.toolGeneratedElement === null &&
      !runtime.formGeneratedLeaseId &&
      runtime.formGeneratedElement === null &&
      state.genPassword === '' &&
      generatedOutput &&
      !generatedOutput.hasAttribute('data-pdm-sensitive') &&
      runtime.clipboardKind === 'NONE' &&
      runtime.clipboardRemaining === 0 &&
      !runtime.clipboardOwned &&
      sensitive &&
      sensitive.activeLeaseCount === 0 &&
      sensitive.activeTransientCount === 0 &&
      sensitive.boundNodeCount === 0 &&
      startup &&
      !startup.classList.contains('hidden') &&
      !startup.classList.contains('minimized') &&
      state.currentNav === 'vault' &&
      navigation.length > 0 &&
      navigation[0].dataset.nav === 'vault' &&
      activeNavigation.length === 1 &&
      activeNavigation[0] === navigation[0] &&
      currentNavigation.length === 1 &&
      currentNavigation[0] === navigation[0] &&
      topbarTitle &&
      topbarTitle.dataset.i18n === 'topbar.title.connect' &&
      minimizedBar &&
      !minimizedBar.classList.contains('show') &&
      recentsList &&
      recentsList.dataset.pdmM4RecentsReady === 'true' &&
      typeof runtime.settingsRevision === 'string' &&
      runtime.settingsRevision.length > 0 &&
      runtime.settings &&
      ['LIGHT', 'DARK', 'AUTO'].includes(runtime.themePreference) &&
      ['LIGHT', 'DARK'].includes(runtime.effectiveTheme) &&
      ['ZH', 'EN'].includes(runtime.language) &&
      runtime.settings.theme === runtime.themePreference &&
      runtime.settings.effectiveTheme === runtime.effectiveTheme &&
      runtime.settings.language === runtime.language &&
      document.documentElement.lang === (
        runtime.language === 'EN' ? 'en' : 'zh-CN'
      ) &&
      document.documentElement.classList.contains('light') === (
        runtime.effectiveTheme === 'LIGHT'
      ) &&
      expectedTerminalMatches &&
      (
        runtime.changeKeyTerminalReason === '' ||
        (
          runtime.changeKeyTerminalReason === 'CHANGE_KEY_SUCCESS' &&
          feedback &&
          feedback.getAttribute('aria-hidden') === 'false' &&
          feedback.dataset.pdmFixedZh === (
            '数据库密码已修改，请使用新密码重新连接。'
          ) &&
          feedback.dataset.pdmFixedEn === (
            'The database password was changed. Reconnect with the new password.'
          )
        ) ||
        (
          runtime.changeKeyTerminalReason === 'CHANGE_KEY_RESTORED' &&
          feedback &&
          feedback.getAttribute('aria-hidden') === 'false' &&
          feedback.dataset.pdmErrorCode === 'CHANGE_KEY_FAILED_RESTORED'
        )
      )
    );
  }

  function lockedConnectionPresentationSample(expectedTerminalReason) {
    if (!isLockedConnectionReady(expectedTerminalReason)) return '';
    if (
      typeof expectedTerminalReason !== 'undefined' &&
      ![
        'CHANGE_KEY_SUCCESS',
        'CHANGE_KEY_RESTORED',
      ].includes(expectedTerminalReason)
    ) {
      return '';
    }
    const startup = byId('startup-page');
    const card = document.querySelector('.startup-card');
    const recents = byId('recent-list');
    const notice = byId('connection-feedback');
    if (
      !(startup instanceof HTMLElement) ||
      !(card instanceof HTMLElement) ||
      !(recents instanceof HTMLElement) ||
      !(notice instanceof HTMLElement)
    ) {
      return '';
    }
    const roundedRect = (element) => {
      const rect = element.getBoundingClientRect();
      return [
        Math.round(rect.x),
        Math.round(rect.y),
        Math.round(rect.width),
        Math.round(rect.height),
      ];
    };
    const navigation = Array.from(
      document.querySelectorAll('.nav-item[data-nav]'),
    );
    const connectionOnly = Boolean(
      document.documentElement.classList.contains(
        'pdm-security-lock-handoff-static',
      ) &&
      !startup.classList.contains('hidden') &&
      !startup.classList.contains('minimized')
    );
    const firstSidebarOnly = Boolean(
      navigation.length > 0 &&
      navigation[0].dataset.nav === 'vault' &&
      navigation.filter((item) => item.classList.contains('active')).length
        === 1 &&
      navigation.filter(
        (item) => item.getAttribute('aria-current') === 'page',
      ).length === 1 &&
      navigation[0].classList.contains('active') &&
      navigation[0].getAttribute('aria-current') === 'page'
    );
    const themeMatches = Boolean(
      runtime.settings &&
      runtime.settings.theme === runtime.themePreference &&
      runtime.settings.effectiveTheme === runtime.effectiveTheme &&
      document.documentElement.classList.contains('light') === (
        runtime.effectiveTheme === 'LIGHT'
      )
    );
    const languageMatches = Boolean(
      runtime.settings &&
      runtime.settings.language === runtime.language &&
      document.documentElement.lang === (
        runtime.language === 'EN' ? 'en' : 'zh-CN'
      )
    );
    if (![
      connectionOnly,
      firstSidebarOnly,
      themeMatches,
      languageMatches,
    ].every(Boolean)) {
      return '';
    }
    return JSON.stringify([
      connectionOnly,
      firstSidebarOnly,
      themeMatches,
      languageMatches,
      true,
      true,
      true,
      true,
      roundedRect(startup),
      roundedRect(card),
      roundedRect(recents),
      roundedRect(notice),
      recents.querySelectorAll('.recent-item').length,
    ]);
  }

  function rememberLockedNotice(notice) {
    if (
      runtime.lockedNotice ||
      !['AUTO', 'SUSPEND'].includes(notice)
    ) {
      return;
    }
    runtime.lockedNotice = notice;
  }

  function consumeLockedNotice() {
    if (
      !runtime.lockedNotice ||
      !isLockedConnectionReady() ||
      document.visibilityState !== 'visible'
    ) {
      return false;
    }
    const notice = runtime.lockedNotice;
    runtime.lockedNotice = '';
    if (notice === 'AUTO') {
      showI18nToast('toast.autolocked', 'info');
      return true;
    }
    if (notice === 'SUSPEND') {
      showI18nToast('toast.suspendLocked', 'info');
      return true;
    }
    return false;
  }

  function showClaimedChangeKeySuccessToast() {
    showI18nToast('toast.keyChanged', 'success');
    return true;
  }

  function reviewPendingChangeKey() {
    const path = byId('db-path');
    if (!isLockedConnectionReady() || !path || !path.value || path.value !== runtime.displayPath) {
      return false;
    }
    // 恢复只重新选择当前目标，不在这里提交密码或建立会话。
    chooseDatabaseTarget(path.value, false);
    return true;
  }

  function showNativeClipboardUnavailableToast() {
    if (
      arguments.length ||
      !runtime.ready ||
      runtime.pageEpoch <= 0 ||
      !['LOCKED', 'UNLOCKED'].includes(runtime.state) ||
      document.visibilityState !== 'visible'
    ) {
      return false;
    }
    showErrorToast('CLIPBOARD_UNAVAILABLE');
    return true;
  }

  function setHostWindowPresentable(presentable) {
    if (
      arguments.length !== 1 ||
      typeof presentable !== 'boolean' ||
      runtime.pageUnloading ||
      !TOAST_PRESENTATION_AVAILABLE
    ) {
      return false;
    }
    runtime.hostWindowPresentable = presentable;
    syncRecentTimeRefresh();
    if (presentable) queueRatingRefresh();
    const result = setToastPresentationVisible(
      presentable && document.visibilityState === 'visible',
    );
    renderProductUpdates();
    return result;
  }

  Object.defineProperty(window, 'pdmM4', {
    configurable: false,
    enumerable: false,
    value: Object.freeze({
      snapshot,
      isLockedConnectionReady,
      lockedConnectionPresentationSample,
      consumeLockedNotice,
      showClaimedChangeKeySuccessToast,
      reviewPendingChangeKey,
      showNativeClipboardUnavailableToast,
      setHostWindowPresentable,
    }),
    writable: false,
  });

  function requestId() {
    if (
      !window.crypto ||
      typeof window.crypto.randomUUID !== 'function'
    ) {
      throw new Error('secure request identity unavailable');
    }
    return window.crypto.randomUUID();
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function focusKeyForElement(element) {
    if (!(element instanceof HTMLElement)) return '';
    return String(
      element.dataset.pdmNativeFocusKey || element.id || '',
    );
  }

  function appendNearestFocusKeys(keys, elements, activeElement) {
    const activeIndex = elements.indexOf(activeElement);
    if (activeIndex < 0) return;
    for (let distance = 1; distance < elements.length; distance += 1) {
      for (const index of [activeIndex + distance, activeIndex - distance]) {
        if (index < 0 || index >= elements.length) continue;
        const key = focusKeyForElement(elements[index]);
        if (key && !keys.includes(key)) keys.push(key);
        if (keys.length >= 16) return;
      }
    }
  }

  function focusFallbackKeys(activeElement = document.activeElement) {
    if (!(activeElement instanceof HTMLElement)) return [];
    const keys = [];
    const activeKey = focusKeyForElement(activeElement);
    if (activeKey) keys.push(activeKey);

    const recordPattern = /^(vault-action|note-action):(\d+):([A-Za-z0-9_-]+)$/;
    const recordMatch = recordPattern.exec(activeKey);
    if (recordMatch) {
      if (recordMatch[1] === 'note-action') {
        const prefix = `note-action:${recordMatch[2]}:`;
        const transitions = {
          read: ['body', 'edit'],
          edit: ['title'],
          save: ['title', 'content', 'edit', 'body', 'read'],
          pending: ['title', 'edit', 'body', 'read'],
          cancel: ['edit', 'body', 'read'],
          back: ['read', 'edit'],
          title: ['edit', 'body', 'read'],
          content: ['edit', 'body', 'read'],
        };
        for (const action of transitions[recordMatch[3]] || []) {
          keys.push(prefix + action);
        }
      }
      const peers = Array.from(document.querySelectorAll(
        '[data-pdm-native-focus-key]',
      )).filter((element) => {
        const match = recordPattern.exec(
          String(element.dataset.pdmNativeFocusKey || ''),
        );
        return Boolean(
          match &&
          match[1] === recordMatch[1] &&
          match[3] === recordMatch[3]
        );
      });
      appendNearestFocusKeys(keys, peers, activeElement);
    } else {
      const stableGroup = /^(vault-list|vault-split|note):(\d+)$/;
      const groupMatch = stableGroup.exec(activeKey);
      if (groupMatch) {
        const peers = Array.from(document.querySelectorAll(
          '[data-pdm-native-focus-key]',
        )).filter((element) => String(
          element.dataset.pdmNativeFocusKey || '',
        ).startsWith(`${groupMatch[1]}:`));
        appendNearestFocusKeys(keys, peers, activeElement);
        if (groupMatch[1] === 'vault-list' || groupMatch[1] === 'vault-split') {
          if (keys.length >= 16) keys.length = 15;
          if (!keys.includes('global-search')) keys.push('global-search');
        }
      }
    }

    const group = activeElement.closest(
      '.sidebar,.filter-chips,.view-switcher,.quick-actions,.actions,'
      + '.detail-buttons,.note-actions,.modal-footer,.modal-footer-right,'
      + '.setting-control',
    );
    if (group) {
      appendNearestFocusKeys(
        keys,
        Array.from(group.querySelectorAll(
          '[data-pdm-native-focus-key],[id]',
        )),
        activeElement,
      );
    }
    return keys.slice(0, 16);
  }

  function preserveProductFocus(renderRoot, render, fallbackKeys = null) {
    const focusVisibility = window.pdmFocusVisibility;
    if (!focusVisibility) return render();
    return focusVisibility.preserve(
      renderRoot instanceof HTMLElement ? renderRoot : document,
      render,
      Array.isArray(fallbackKeys) ? fallbackKeys : focusFallbackKeys(),
    );
  }

  function vaultRecordFocusKeys(recordId) {
    const prefix = runtime.vaultView === 'SPLIT' ? 'vault-split' : 'vault-list';
    return Number.isSafeInteger(recordId) && recordId > 0
      ? [`${prefix}:${recordId}`, 'global-search']
      : ['global-search'];
  }

  function vaultDeleteFocusKeys(recordId) {
    const index = runtime.vaultItems.findIndex((item) => item.recordId === recordId);
    const neighbor = index >= 0
      ? (runtime.vaultItems[index + 1] || runtime.vaultItems[index - 1])
      : null;
    return vaultRecordFocusKeys(neighbor?.recordId || 0);
  }

  function hardFocusTargetUnavailable(element) {
    if (!(element instanceof HTMLElement)) return false;
    return Boolean(
      !element.isConnected ||
      element.hidden ||
      element.getClientRects().length === 0 ||
      element.getAttribute('aria-hidden') === 'true' ||
      element.tabIndex === -1 ||
      ('disabled' in element && element.disabled === true)
    );
  }

  function restoreChangeKeyConnectionNotice() {
    const feedback = byId('connection-feedback');
    if (!feedback) return false;
    if (runtime.changeKeyTerminalReason === 'CHANGE_KEY_SUCCESS') {
      setFeedback(
        'success',
        '',
        '数据库密码已修改，请使用新密码重新连接。',
        'The database password was changed. Reconnect with the new password.',
      );
      return true;
    }
    if (runtime.changeKeyTerminalReason === 'CHANGE_KEY_RESTORED') {
      setFeedback('error', errorText('CHANGE_KEY_FAILED_RESTORED'));
      return true;
    }
    return false;
  }

  function focusLockedDatabasePassword() {
    const password = byId('db-password');
    if (
      runtime.state !== 'LOCKED' ||
      runtime.sessionEpoch !== 0 ||
      !(password instanceof HTMLInputElement)
    ) {
      return false;
    }
    password.focus({preventScroll: true});
    if (document.activeElement !== password) return false;
    window.__pdmNativeFocusDescriptor = 'connection:password';
    return true;
  }

  const renderDemoVault = window.renderVault;
  const renderDemoChangeKeyDialog = window.openChangeDbPasswordDialog;
  const openDemoModal = window.openModal;
  const closeDemoModal = window.closeModal;
  const navigateDemoView = window.navigateTo;
  const switchDemoTool = window.switchTool;
  const toggleDemoModalFavorite = window.toggleModalFav;
  const toggleDemoModalPassword = window.toggleModalPwVisibility;
  const toggleDemoCheckPassword = window.toggleCheckPassword;
  const setSharedCanvasLanguage = window.setLang;

  const {
    setFeedback, fixedText, connectionTargetErrorText, errorText, setRuntimeText,
    setRuntimeI18nText, showErrorToast, showFixedToast, showI18nToast, clearRuntimeToasts,
    showCompositeI18nToast, localizedRuntimeTextIssueCount,
  } = createProductFeedback({
    byId,
  });

  const {
    formatRelativeTime, stopRecentTimeRefresh, syncRecentTimeRefresh, setStatusDisconnected,
    setStatusConnected, renderBoundedRecents,
  } = createProductRecents({
    fixedText, byId, runtime, selectRecentDatabase, removeRecentDatabase,
  });

  const {
    setEnabled, refreshControls,
  } = createProductControls({
    runtime, byId, focusFallbackKeys, syncProductGlobalSearch, hardFocusTargetUnavailable,
    showDatabasePathTail, syncRecentTimeRefresh,
    currentHealthGuideEntry: (...args) => currentHealthGuideEntry(...args),
    healthRescanActive: (...args) => healthRescanActive(...args),
    activeNoteDeleteModal: (...args) => activeNoteDeleteModal(...args),
    healthPage: (...args) => healthPage(...args),
    noteDraftDirty: (...args) => noteDraftDirty(...args),
    noteWritePending: (...args) => noteWritePending(...args),
    renderProductUpdates: (...args) => renderProductUpdates(...args),
  });

  const {
    normalizedLongFields, recordFieldCharacterCount, recordFieldFits, cancelFieldReads,
    readRecordField, onRecordFieldChunk, currentRecordForAction, currentRecordDetailIdentity,
    normalizeVaultSummary, normalizeVaultPage, normalizeVaultLocation, normalizeRecordWriteItem,
    normalizeRecordDetails, scrubRecordWriteResult,
  } = createProductRecordFields({
    runtime, activeEditModal, requestId, errorText, showErrorToast, isRevision, isDateIso,
    hasExactKeys, showCreateFormError: (...args) => showCreateFormError(...args),
  });

  const {
    releaseActiveReveal, syncRecordRevealAccessibility, resetClipboardState, normalizeSecretLease,
    normalizeClipboardResult, releaseReturnedLease, toggleRecordReveal, copyRecordField,
    renderClipboardState, handleRecordActionError, onRecordPasswordRevealed, onRecordCopied,
    onClipboardCleared, onRecordAccountCopied, onRecordPasswordCopied, onClipboardStateChanged,
  } = createProductRecordAccess({
    cancelFieldReads, runtime, appendStaticIcon, requestId, normalizedLongFields,
    recordFieldCharacterCount, recordFieldFits, showErrorToast, currentRecordForAction,
    isRevision, refreshControls, byId, setRuntimeText, showFixedToast, applyLocked,
    readRecordField, showCompositeI18nToast, showI18nToast,
    clearSelectedDetails: (...args) => clearSelectedDetails(...args),
    renderM4Vault: (...args) => renderM4Vault(...args),
    resetVaultPagePosition: (...args) => resetVaultPagePosition(...args),
    requestVaultPage: (...args) => requestVaultPage(...args),
  });

  const {
    stopRecordTotp, startRecordTotp, requestRecordTotp, onRecordTotpCode, copyRecordTotp,
    onRecordTotpCopied, cancelTotpCopy, clearRecoveryActions, toggleRecoveryReveal,
    onRecoveryCodeRevealed, copyRecoveryCode, onRecoveryCodeCopied, recoveryFollowCurrent,
    recoveryFollowVisible, restoreRecoveryFollow, setRecoveryCodeUsed, onRecoveryCodeUsed,
  } = createProductRecordCodes({
    runtime, requestId, fixedText, handleRecordActionError, onRecordCopied, appendStaticIcon,
    releaseReturnedLease, normalizeSecretLease, byId, scrubRecordWriteResult,
    normalizeRecordWriteItem, isRevision, releaseActiveReveal, cancelFieldReads,
    currentRecordDetailIdentity, showFixedToast,
    queueRatingRefresh: (...args) => queueRatingRefresh(...args),
  });

  const {
    clearSelectedDetailContent, clearSelectedDetails, clearVaultAuthority, requestStrengthRetry,
    onStrengthRetried, queueRatingRefresh, onRatingVaultLocated, selectVaultRecord,
    resetVaultPagePosition, requestVaultPage, loadNextVaultPage, loadPreviousVaultPage,
    queueVaultReload, onVaultListed, onRecordDetails,
  } = createProductVault({
    runtime, requestId, cancelFieldReads, stopRecordTotp, cancelTotpCopy, releaseActiveReveal,
    clearRecoveryActions, byId, currentRecordForAction, isRevision, refreshControls,
    showErrorToast, normalizeVaultLocation, acknowledge, applyLocked, normalizeVaultPage,
    recoveryFollowCurrent, recoveryFollowVisible, activeEditModal, restoreRecoveryFollow,
    handleRecordActionError, normalizeRecordDetails,
    cancelHealthLocate: (...args) => cancelHealthLocate(...args),
    clearPendingSort: (...args) => clearPendingSort(...args),
    requestHealthSummary: (...args) => requestHealthSummary(...args),
    renderM4Vault: (...args) => renderM4Vault(...args),
    setProductCurrentDatabaseInfo: (...args) => setProductCurrentDatabaseInfo(...args),
    updateEditRecoveryUi: (...args) => updateEditRecoveryUi(...args),
  });

  const {
    activeDeleteModal, clearDeleteRecordState, closeDeleteRecordDialog, openDeleteRecordDialog,
    normalizeDeleteChallenge, submitDeleteRecord, onDeletePrepared, onRecordDeleted,
    requestRecordFavorite, onRecordFavoriteSet,
  } = createProductRecordActions({
    byId, setRuntimeText, runtime, closeDemoModal, refreshControls, activeCreateModal,
    activeEditModal, isRevision, openDemoModal, showErrorToast, recordFieldCharacterCount,
    requestId, errorText, applyLocked, showFixedToast, resetVaultPagePosition, requestVaultPage,
    vaultDeleteFocusKeys, clearSelectedDetails, showCompositeI18nToast, currentRecordForAction,
    scrubRecordWriteResult, handleRecordActionError, normalizeRecordWriteItem,
    clearSelectedDetailContent, renderM4Vault: (...args) => renderM4Vault(...args),
  });

  const {
    updateDetailSubtitle, appendRecordDetails, renderM4Vault,
  } = createProductVaultView({
    setRuntimeText, currentRecordForAction, runtime, activeEditModal, byId, readRecordField,
    refreshControls, appendStaticIcon, requestRecordFavorite, requestStrengthRetry, fixedText,
    currentRecordDetailIdentity, cancelFieldReads, stopRecordTotp, clearRecoveryActions,
    copyRecordField, toggleRecordReveal, syncRecordRevealAccessibility, requestRecordTotp,
    copyRecordTotp, startRecordTotp, toggleRecoveryReveal, copyRecoveryCode, setRecoveryCodeUsed,
    openDeleteRecordDialog, showErrorToast, selectVaultRecord, loadPreviousVaultPage,
    loadNextVaultPage, releaseActiveReveal, renderDemoVault, preserveProductFocus,
    requestRecordEditor: (...args) => requestRecordEditor(...args),
  });

  const {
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
  } = createProductHealth({
    fixedText, runtime, byId, errorText, preserveProductFocus, resetVaultPagePosition,
    switchProductView, requestVaultPage, clearSelectedDetails, renderM4Vault, navigateDemoView,
    setProductGlobalSearchValue, requestId, showErrorToast, refreshControls,
    normalizeVaultLocation, selectVaultRecord, hasExactKeys, isRevision, recordFieldFits,
    closeDemoModal, showFixedToast, applyLocked, queueRatingRefresh,
    setProductTopbarTitle: (...args) => setProductTopbarTitle(...args),
    requestRecordEditor: (...args) => requestRecordEditor(...args),
  });

  const {
    clearSelectedNoteDetails, clearNoteAuthority, normalizeNoteSummary, noteFieldFits,
    noteDraftDirty, readNoteField, onNoteFieldChunk, resetNotePagePosition, setProductNoteFilter,
    renderM4Notes, beginNoteEdit, noteWritePending, showUnsavedNoteWarning, onNoteFavoriteSet,
    requestNotePage, queueNoteReload, onNotesListed, loadNextNotePage, loadPreviousNotePage,
    requestNoteDetails, onNoteDetails, activeNoteDeleteModal, closeDeleteNoteDialog,
    activeNoteCreateModal, clearNoteCreateCooldown, scrubNoteCreateForm, closeCreateNoteDialog,
    openCreateNoteDialog,
  } = createProductNotes({
    runtime, isRevision, recordFieldCharacterCount, requestId, showErrorToast, byId,
    refreshControls, fixedText, focusKeyForElement, setEnabled, preserveProductFocus,
    showFixedToast, errorText, showI18nToast, applyLocked, closeDemoModal, openDemoModal,
    projectNoteSort: (...args) => projectNoteSort(...args),
  });

  const {
    renderProductUpdates, requestProductUpdate, saveProductUpdateInterval, handleProductUpdate,
    connectUpdateSignals, clearProductUpdates,
  } = createProductUpdates({
    hasExactKeys, recordFieldCharacterCount, runtime, byId, requestId, noteDraftDirty,
    noteWritePending, switchProductView,
  });

  const {
    activeBackupModal, backupState, backupText, clearBackupErrorTarget, clearBackupStatus,
    backupBusinessFields, backupPreviewFocusKeys, switchBackupStep, backupSelectionProjection,
    updateBackupText, renderBackupFixedActions, renderBackupPreview, updateBackupPasswordMatch,
    updateBackupExportSelection, formatBackupFieldValue,
  } = createProductBackupView({
    byId, runtime, setRuntimeText, fixedText, focusKeyForElement, setEnabled,
    preserveProductFocus, hasExactKeys,
    listBackupConflicts: (...args) => listBackupConflicts(...args),
    changeBackupFilter: (...args) => changeBackupFilter(...args),
    clearBackupReads: (...args) => clearBackupReads(...args),
    loadBackupComparisonFields: (...args) => loadBackupComparisonFields(...args),
  });

  const {
    clearCreateCooldown, clearEditCooldown, suppressBlockedRecordSaveMultiClick,
    releaseNativeSecretLease, detachEditorDomLease, cancelPendingEditOpen, scrubEditForm,
    closeEditRecordDialog, closeCreateRecordDialog, showCreateFormError, openCreateRecordDialog,
    updateEditTotpUi, updateEditRecoveryUi, requestRecordEditor, clearIndependentEditorState,
    onIndependentEditorDataChanged, onIndependentEditorFinished, onRecordUpdated,
  } = createProductEditors({
    runtime, refreshControls, activeNoteCreateModal, activeChangeKeyModal, activeCreateModal,
    activeEditModal, byId, requestId, cancelFieldReads, closeDemoModal, pauseHealthGuidance,
    restoreHealthSingleOrigin, setRuntimeText, showErrorToast, showFixedToast,
    resetVaultPagePosition, requestVaultPage, applyLocked, errorText, isRevision,
    queueRatingRefresh, resetNotePagePosition, requestNotePage, showI18nToast,
    clearSelectedNoteDetails, requestNoteDetails, clearSelectedDetailContent,
    finishHealthGuidance, showHealthGuidanceProgress, requestHealthOverview,
    scrubRecordWriteResult, normalizeRecordWriteItem, vaultRecordFocusKeys, renderM4Vault,
    releaseGeneratedLease: (...args) => releaseGeneratedLease(...args),
  });

  const {
    releaseGeneratedLease, releaseAllGeneratedLeases, generatorPolicy, showGeneratorConfigError,
    syncGeneratorLength, changeGeneratorLength, clampGeneratorLength, toggleGeneratorCharset,
    toggleGeneratorAvoid, resetGeneratorPolicy, failGeneratorDefaults, submitGeneratorDefaults,
    switchProductTool, requestGeneratedPassword, cancelPendingGeneratedPassword,
    moveGeneratedPasswordToCreate, copyGeneratedPassword, onGeneratedPasswordCopied,
    clearStrengthSurface, onStrengthInputChanged, renderStrengthReport, onPasswordStrengthChecked,
    clearStrengthAuthority, onPasswordGenerated,
  } = createProductTools({
    runtime, requestId, byId, refreshControls, switchDemoTool, activeChangeKeyModal,
    activeCreateModal, activeEditModal, showI18nToast, errorText, showCreateFormError,
    showErrorToast, cancelFieldReads, detachEditorDomLease, openCreateRecordDialog,
    normalizeClipboardResult, renderClipboardState, showCompositeI18nToast, showFixedToast,
    hasExactKeys, releaseNativeSecretLease, recordFieldCharacterCount, recordFieldFits,
    generatorPolicyKey: (...args) => generatorPolicyKey(...args),
    clearPendingGeneratorDefaults: (...args) => clearPendingGeneratorDefaults(...args),
    projectGeneratorPolicy: (...args) => projectGeneratorPolicy(...args),
    showSettingsFailure: (...args) => showSettingsFailure(...args),
    showChangeKeyFormError: (...args) => showChangeKeyFormError(...args),
  });

  const {
    clearChangeKeyCooldown, beginChangeKeyCooldown, showChangeKeyCurrentError,
    showChangeKeyFormError, resetChangeKeyProgress, scrubChangeKeyForm, closeChangeKeyDialog,
    openChangeKeyDialog, submitChangeKey, onRequestProgress,
  } = createProductChangeKey({
    runtime, refreshControls, byId, setRuntimeText, setRuntimeI18nText, activeChangeKeyModal,
    releaseGeneratedLease, closeDemoModal, renderDemoChangeKeyDialog, failClosed,
    cancelPendingGeneratedPassword, requestId, showFixedToast, clearRuntimeToasts, errorText,
  });

  const {
    setProductTopbarTitle, setProductCurrentDatabaseInfo, projectProductLanguage,
    projectProductTheme, projectUiFontScale, projectCloseBehavior, projectAutoLockPolicy,
    projectStartupAutofill, projectDefaultView, projectSidebarText, projectClipboardPolicy,
    projectStaleThreshold, projectQuickbarSettings, projectVaultSort, projectNoteSort,
    generatorPolicyKey, projectGeneratorPolicy, settingsFailureText,
  } = createProductSettingsView({
    byId, runtime, fixedText, setStatusConnected, setStatusDisconnected, renderClipboardState,
    errorText, updateDetailSubtitle, formatRelativeTime, updateEditTotpUi, updateEditRecoveryUi,
    onRequestProgress, renderM4Health, renderStrengthReport, setSharedCanvasLanguage,
    syncRecentTimeRefresh, syncProductGlobalSearch, renderM4Vault, renderM4Notes,
    clearStrengthSurface, syncGeneratorLength, showGeneratorConfigError,
  });

  const {
    normalizeSettingsSnapshot, normalizeSettingsResult, applySettingsProjection,
    showSettingsFailure, onSettingsChanged, onSystemThemeChanged, requestProductTheme,
    requestProductThemeShortcut, requestProductLanguage, requestProductUiFontScale,
    requestProductStartupAutofill, requestProductDefaultView, requestProductSidebarText,
    requestProductClipboardPolicy, selectNoteSort, requestProductSort, clearPendingSort,
    requestProductCloseBehavior, requestProductAutoLockToggle, requestProductAutoLockMinutes,
    requestStaleThreshold, onPasswordGeneratorDefaultsSet, clearPendingGeneratorDefaults,
    requestQuickbarOpen, onQuickbarOpened, requestQuickbarEnabled, requestQuickbarIdleSeconds,
    canonicalHotkeyFromEvent, eventMatchesQuickbarHotkey, resetHotkeyRecordingVisual,
    startProductHotkeyRecording, requestQuickbarHotkey, connectSettingsSignals,
    clearPageSettingsRequests, clearSessionSettingsRequests, releasePageSettings,
  } = createProductSettings({
    hasExactKeys, isRevision, projectUiFontScale, runtime, projectVaultSort,
    projectGeneratorPolicy, projectStartupAutofill, projectDefaultView, projectSidebarText,
    projectClipboardPolicy, byId, projectAutoLockPolicy, projectQuickbarSettings,
    generatorPolicyKey, invalidateHealthRequests, requestHealthSummary, resetVaultPagePosition,
    queueVaultReload, projectProductLanguage, projectProductTheme, projectCloseBehavior,
    projectStaleThreshold, refreshControls, settingsFailureText, requestId, showI18nToast,
    noteWritePending, noteDraftDirty, showUnsavedNoteWarning, projectNoteSort,
    resetNotePagePosition, requestNotePage, requestHealth, failGeneratorDefaults, generatorPolicy,
    submitGeneratorDefaults, requestGeneratedPassword, showErrorToast, fixedText, showFixedToast,
  });

  const {
    clearBackupReads, closeBackupDialog, isBackupLabel, isBackupImportResult,
    isBackupExportResult, openBackupDialog, changeBackupFilter, listBackupConflicts,
    loadBackupComparisonFields, connectBackupSignals, handleBackupAction, attachBackupWindow,
  } = createProductBackup({
    runtime, activeBackupModal, requestId, fixedText, setEnabled, byId, closeDemoModal,
    refreshControls, clearBackupErrorTarget, updateBackupExportSelection, setRuntimeText,
    errorText, renderBackupPreview, backupText, hasExactKeys, isRevision, backupBusinessFields,
    recordFieldCharacterCount, backupState, showErrorToast, openDemoModal, clearBackupStatus,
    updateBackupPasswordMatch, showFixedToast, backupSelectionProjection, updateBackupText,
    preserveProductFocus, renderBackupFixedActions, backupPreviewFocusKeys,
    formatBackupFieldValue, switchBackupStep, resetVaultPagePosition, requestVaultPage,
    projectProductLanguage, projectProductTheme, projectUiFontScale,
  });

  const {
    bindEvents,
  } = createProductEvents({
    requestProductStartupAutofill, requestProductSidebarText, byId, requestQuickbarEnabled,
    requestProductAutoLockToggle, runtime, projectAutoLockPolicy, requestProductAutoLockMinutes,
    requestStaleThreshold, projectQuickbarSettings, requestQuickbarIdleSeconds,
    requestProductClipboardPolicy, showDatabasePathTail, restoreChangeKeyConnectionNotice,
    setFeedback, refreshControls, syncProductGlobalSearch, handleProductGlobalSearchInput,
    resetVaultPagePosition, queueVaultReload, setProductNoteFilter, clearSelectedDetails,
    renderM4Vault, noteWritePending, noteDraftDirty, requestProductSort, selectNoteSort,
    changeGeneratorLength, onStrengthInputChanged, saveProductUpdateInterval,
    toggleGeneratorAvoid, clampGeneratorLength, openBackupDialog, openDirectTransferDialog,
    handleBackupAction, syncRecentTimeRefresh, requestProductThemeShortcut,
    clearProductGlobalSearch, requestQuickbarOpen, startProductHotkeyRecording,
    requestProductTheme, requestProductUiFontScale, chooseDatabaseTarget, togglePassword,
    toggleDemoCheckPassword, openSelectedDatabase, switchProductView, switchProductTool,
    openCreateRecordDialog, startHealthGuidance, startHealthRescan, cancelHealthRescan,
    openCreateNoteDialog, openChangeKeyDialog, closeProductModal, submitDeleteRecord,
    submitChangeKey, requestGeneratedPassword, toggleDemoModalPassword, toggleDemoModalFavorite,
    moveGeneratedPasswordToCreate, copyGeneratedPassword, resetGeneratorPolicy,
    toggleGeneratorCharset, lockDatabase, handleProductUpdate, requestContactSupport,
    requestProductCloseBehavior, requestProductLanguage, requestProductDefaultView,
    resetHotkeyRecordingVisual, canonicalHotkeyFromEvent, showErrorToast, requestQuickbarHotkey,
    eventMatchesQuickbarHotkey, activeChangeKeyModal, suppressBlockedRecordSaveMultiClick,
  });

  function hasExactKeys(value, keys) {
    return (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      JSON.stringify(Object.keys(value).sort()) === JSON.stringify(keys)
    );
  }

  function clearLockedProductSurfaces() {
    for (const id of ['view-list', 'split-list', 'split-detail', 'notes-list']) {
      byId(id)?.replaceChildren();
    }
    for (const id of [
      'count-all', 'count-fav', 'count-weak', 'count-dup', 'count-similar',
      'ncount-all', 'ncount-fav',
    ]) {
      const counter = byId(id);
      if (counter) counter.textContent = '0';
    }
  }

  function appendStaticIcon(element, name, size) {
    element.innerHTML = svgIcon(name, size);
  }

  function isRevision(value) {
    return (
      typeof value === 'string' &&
      /^[0-9a-f]{16,64}$/.test(value)
    );
  }

  function isDateIso(value) {
    return (
      typeof value === 'string' &&
      /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)
    );
  }

  function activeCreateModal() {
    const overlay = byId('active-modal');
    if (
      !overlay ||
      overlay.dataset.pdmM4Create !== 'true' ||
      !overlay.querySelector('#mf-platform')
    ) {
      return null;
    }
    return overlay;
  }

  function activeEditModal() {
    const overlay = byId('active-modal');
    if (
      !overlay ||
      overlay.dataset.pdmM4Edit !== 'true' ||
      !overlay.querySelector('#mf-platform')
    ) {
      return null;
    }
    return overlay;
  }

  function activeChangeKeyModal() {
    const overlay = byId('active-modal');
    if (
      !overlay ||
      overlay.dataset.pdmM4ChangeKey !== 'true' ||
      !overlay.querySelector('#kf-current') ||
      !overlay.querySelector('#kf-new') ||
      !overlay.querySelector('#kf-confirm')
    ) {
      return null;
    }
    return overlay;
  }

  function openDirectTransferDialog() {
    if (!runtime.ready || runtime.state !== 'UNLOCKED' || !runtime.transferLauncher || runtime.transferOpening) return;
    const page = runtime.pageEpoch, session = runtime.sessionEpoch;
    const button = byId('setting-db-transfer')?.querySelector('button');
    runtime.transferOpening = true;
    button?.setAttribute('aria-disabled', 'true');
    runtime.transferLauncher.openV1((ack) => {
      runtime.transferOpening = false;
      button?.removeAttribute('aria-disabled');
      if (!runtime.ready || runtime.state !== 'UNLOCKED' || page !== runtime.pageEpoch || session !== runtime.sessionEpoch) return;
      if (!ack?.accepted) showErrorToast(ack?.errorCode || 'INTERNAL_FAILURE');
    });
  }


  function applyChangeKeyTerminal(reason) {
    if (
      reason === 'CHANGE_KEY_SUCCESS' ||
      reason === 'CHANGE_KEY_RESTORED'
    ) {
      document.documentElement.classList.add(
        'pdm-security-lock-handoff-static',
      );
    }
    if (
      runtime.changeKeyTerminalReason === reason &&
      runtime.sessionEpoch === 0 &&
      ['LOCKED', 'BLOCKED'].includes(runtime.state) &&
      !activeChangeKeyModal()
    ) {
      if (
        reason === 'CHANGE_KEY_SUCCESS' ||
        reason === 'CHANGE_KEY_RESTORED'
      ) {
        restoreChangeKeyConnectionNotice();
        focusLockedDatabasePassword();
      }
      return;
    }
    runtime.changeKeyTerminalReason = reason;
    applyLocked('session_invalidated');
    if (
      reason === 'CHANGE_KEY_SUCCESS' ||
      reason === 'CHANGE_KEY_RESTORED'
    ) {
      restoreChangeKeyConnectionNotice();
    } else if (reason === 'CHANGE_KEY_RECOVERY_FAILED') {
      setFeedback('error', errorText('CHANGE_KEY_RECOVERY_FAILED'));
      runtime.ready = false;
      runtime.state = 'BLOCKED';
      refreshControls();
    }
    if (
      reason === 'CHANGE_KEY_SUCCESS' ||
      reason === 'CHANGE_KEY_RESTORED'
    ) {
      focusLockedDatabasePassword();
    }
  }

  function applyPublicLock(reason) {
    if (
      ![
        'MANUAL_LOCK',
        'AUTO_LOCK',
        'SUSPEND_LOCK',
        'SESSION_INVALIDATED',
        'RENDERER_FAILURE',
      ].includes(reason)
    ) {
      return;
    }
    if (
      runtime.state === 'LOCKED' &&
      runtime.sessionEpoch === 0 &&
      reason !== 'SESSION_INVALIDATED' &&
      reason !== 'SUSPEND_LOCK' &&
      (runtime.lastLockReason || runtime.changeKeyTerminalReason)
    ) {
      return;
    }
    // 挂起时旧的选库回调已被原生撤销。即使原本在连接页，也要清掉等待状态和票据。
    document.documentElement.classList.add(
      'pdm-security-lock-handoff-static',
    );
    applyLocked(
      reason === 'MANUAL_LOCK' ? 'manual_lock' : 'session_invalidated',
    );
    restoreChangeKeyConnectionNotice();
    runtime.lastLockReason = reason;
    if (reason === 'AUTO_LOCK') {
      rememberLockedNotice('AUTO');
    } else if (reason === 'SUSPEND_LOCK') {
      rememberLockedNotice('SUSPEND');
    }
    document.documentElement.dataset.pdmM4State = 'locked';
  }

  function onChangeKeyCompleted(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingChangeKey ||
      pageEpoch !== runtime.pageEpoch
    ) {
      return;
    }
    runtime.pendingChangeKey = '';
    resetChangeKeyProgress();
    if (errorCode === 'OK') {
      if (
        !result ||
        result.state !== 'LOCKED' ||
        result.sessionEpoch !== 0 ||
        sessionEpoch !== 0
      ) {
        closeChangeKeyDialog('session_invalidated', true);
        failClosed();
        return;
      }
      return;
    }
    if (result !== null && result !== undefined) {
      closeChangeKeyDialog('session_invalidated', true);
      failClosed();
      return;
    }
    if (errorCode === 'AUTH_FAILED') {
      const current = byId('kf-current');
      if (current instanceof HTMLInputElement) {
        current.value = '';
        current.type = 'password';
      }
      showChangeKeyCurrentError(errorText(errorCode));
      beginChangeKeyCooldown(retryAfterMs);
      window.setTimeout(() => {
        if (activeChangeKeyModal()) current?.focus({preventScroll: true});
      }, 0);
      return;
    }
    if (
      errorCode === 'CHANGE_KEY_FAILED_UNCHANGED' ||
      errorCode === 'CANCELLED' ||
      errorCode === 'INVALID_ARGUMENT' ||
      errorCode === 'REQUEST_BUSY'
    ) {
      showChangeKeyFormError(errorText(errorCode));
      beginChangeKeyCooldown(retryAfterMs);
      return;
    }
    if (errorCode === 'CHANGE_KEY_FAILED_RESTORED') {
      if (sessionEpoch !== 0) {
        closeChangeKeyDialog('session_invalidated', true);
        failClosed();
      }
      return;
    }
    if (errorCode === 'CHANGE_KEY_RECOVERY_FAILED') {
      if (sessionEpoch !== 0) {
        closeChangeKeyDialog('session_invalidated', true);
        failClosed();
      }
      return;
    }
    closeChangeKeyDialog('session_invalidated', true);
    failClosed();
  }

  function onSessionStateChanged(
    pageEpoch,
    sessionEpoch,
    appState,
    reason,
    _databaseLabel,
  ) {
    if (
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== 0 ||
      appState !== 'LOCKED'
    ) {
      return;
    }
    if ([
      'MANUAL_LOCK',
      'AUTO_LOCK',
      'SUSPEND_LOCK',
      'SESSION_INVALIDATED',
      'RENDERER_FAILURE',
    ].includes(reason)) {
      applyPublicLock(reason);
      return;
    }
    if (![
      'CHANGE_KEY_SUCCESS',
      'CHANGE_KEY_RESTORED',
      'CHANGE_KEY_RECOVERY_FAILED',
    ].includes(reason)) return;
    applyChangeKeyTerminal(reason);
  }

  function closeProductModal() {
    if (activeBackupModal()) {
      closeBackupDialog('modal_close');
      return;
    }
    if (runtime.recordTextModal) {
      cancelFieldReads('name');
      const text = byId('full-record-name');
      if (text) text.value = '';
      runtime.recordTextModal = null;
      closeDemoModal();
      refreshControls();
      return;
    }
    if (activeChangeKeyModal()) {
      closeChangeKeyDialog();
      return;
    }
    const healthGuideModal = byId('active-modal');
    if (
      healthGuideModal?.dataset.pdmM4HealthGuide === 'true' ||
      healthGuideModal?.dataset.pdmM4HealthGuideProgress === 'true'
    ) {
      pauseHealthGuidance();
      return;
    }
    if (activeNoteCreateModal()) {
      closeCreateNoteDialog();
      return;
    }
    if (activeNoteDeleteModal()) {
      closeDeleteNoteDialog();
      return;
    }
    if (activeDeleteModal()) {
      closeDeleteRecordDialog('modal_close');
      return;
    }
    if (activeEditModal()) {
      closeEditRecordDialog('modal_close');
      return;
    }
    if (activeCreateModal()) {
      closeCreateRecordDialog('modal_close');
      return;
    }
    closeDemoModal();
    refreshControls();
  }

  function switchProductView(view) {
    const allowedWhileLocked = (
      runtime.state === 'LOCKED' &&
      ['vault', 'tools', 'settings', 'help'].includes(view)
    );
    if (
      (runtime.state !== 'UNLOCKED' && !allowedWhileLocked) ||
      !['vault', 'notes', 'security', 'tools', 'settings', 'help'].includes(view)
    ) {
      return;
    }
    if (runtime.pendingHealthGuidance) cancelHealthGuidanceRequest();
    if (runtime.pendingHealthOverview) cancelPendingHealthOverview();
    if (state.currentNav === view) {
      if (view === 'security') syncHealthRescanPolling(true);
      refreshControls();
      return;
    }
    closeAllSortDropdowns();
    if (state.currentNav === 'notes' && view !== 'notes' && noteDraftDirty()) {
      showUnsavedNoteWarning();
      return;
    }
    if (runtime.recordTextModal) closeProductModal();
    if (state.currentNav === 'vault' && view !== 'vault') {
      cancelHealthLocate();
      clearSelectedDetails();
      renderM4Vault();
    }
    if (runtime.pendingEditOpen) {
      cancelPendingEditOpen();
    }
    if (activeEditModal()) {
      closeEditRecordDialog('navigation');
    }
    if (activeCreateModal()) {
      closeCreateRecordDialog('navigation');
    }
    if (activeNoteCreateModal()) {
      closeCreateNoteDialog();
    }
    if (activeNoteDeleteModal()) {
      closeDeleteNoteDialog(true);
    }
    if (activeChangeKeyModal()) {
      closeChangeKeyDialog('navigation');
    }
    if (state.currentNav === 'notes' && view !== 'notes') {
      clearSelectedNoteDetails();
      renderM4Notes();
    }
    navigateDemoView(view);
    syncHealthRescanPolling(view === 'security');
    setProductTopbarTitle();
    if (view === 'settings') {
      setProductCurrentDatabaseInfo();
    }
    setProductGlobalSearchValue(
      view === 'vault'
        ? runtime.vaultQuery
        : view === 'notes'
          ? runtime.noteQuery
          : '',
    );
    if (view === 'notes') {
      renderM4Notes();
      requestNotePage();
    } else if (view === 'vault') {
      renderM4Vault();
      if (runtime.healthRescanVaultDirty || runtime.ratingVaultDirty) {
        runtime.ratingVaultDirty = false;
        requestVaultPage();
      }
    } else if (view === 'security') {
      renderM4Health();
      requestHealth();
    }
    refreshControls();
  }

  function resetDemoAuthority() {
    if (activeBackupModal()) {
      closeBackupDialog('session_invalidated', true);
    }
    if (activeNoteCreateModal()) {
      closeCreateNoteDialog();
    }
    if (activeNoteDeleteModal()) {
      closeDeleteNoteDialog(true);
    }
    cancelPendingEditOpen();
    if (activeDeleteModal()) {
      closeDeleteRecordDialog('session_invalidated', true);
    } else {
      clearDeleteRecordState();
    }
    if (activeEditModal()) {
      scrubEditForm('session_invalidated');
      closeDemoModal();
    }
    if (activeCreateModal()) {
      closeCreateRecordDialog('session_invalidated');
    }
    runtime.pendingCreate = '';
    runtime.pendingGenerate = '';
    runtime.pendingGeneratedCopy = '';
    clearStrengthAuthority(true);
    runtime.generateTarget = '';
    releaseAllGeneratedLeases('session_invalidated');
    runtime.toolGeneratedLeaseId = '';
    runtime.toolGeneratedElement = null;
    runtime.formGeneratedLeaseId = '';
    runtime.formGeneratedElement = null;
    clearPendingGeneratorDefaults();
    runtime.queuedGeneratorPolicy = null;
    runtime.generatorGenerateAfterSaveKey = '';
    runtime.createModalActive = false;
    clearCreateCooldown();
    runtime.pendingEditSave = '';
    runtime.editSubmittedLeaseId = '';
    runtime.editModalActive = false;
    runtime.editRecordId = 0;
    runtime.editRevision = '';
    runtime.editLeaseId = '';
    runtime.editHasTotp = false;
    runtime.editTotpAction = 'KEEP';
    runtime.editPasswordDirty = false;
    runtime.editConflict = false;
    runtime.editReloadRevision = '';
    clearEditCooldown();
    clearIndependentEditorState();
    state.genPassword = '';
    const generatedOutput = byId('gen-output');
    if (generatedOutput) {
      generatedOutput.textContent = '';
      generatedOutput.removeAttribute('data-pdm-sensitive');
    }
    passwords.splice(0, passwords.length);
    notes.splice(0, notes.length);
    recents.splice(0, recents.length);
    clearVaultAuthority();
    clearHealthAuthority();
    clearNoteAuthority();
    state.connected = false;
    state.startupMinimized = false;
    state.currentNav = 'vault';
    state.expandedId = null;
    state.splitSelectedId = null;
    state.passwordVisible = {};
    state.autoLock.enabled = false;
    stopIdleCheck();
    if (state.clipboardTimer) {
      window.clearInterval(state.clipboardTimer);
      state.clipboardTimer = null;
    }
    resetClipboardState();
    const path = byId('db-path');
    const password = byId('db-password');
    runtime.targetLocked = false;
    runtime.pendingRecent = '';
    runtime.pendingRecentEntry = null;
    runtime.pendingRemove = '';
    runtime.pendingRemoveIndex = -1;
    runtime.pendingRemoveFocusKey = '';
    runtime.openAfterChoose = false;
    if (path) {
      path.value = '';
      path.readOnly = false;
      path.removeAttribute('aria-readonly');
    }
    if (password) {
      password.value = '';
      setStaticPasswordVisibility('db-password', 'startup-eye', false);
    }
    renderBoundedRecents([]);
  }

  function syncProductGlobalSearch() {
    const input = byId('global-search');
    const clear = byId('global-search-clear');
    if (!input || !clear) return;
    clear.hidden = !input.value;
    clear.disabled = input.disabled;
    syncGlobalSearchValidation();
  }

  function setProductGlobalSearchValue(value) {
    const input = byId('global-search');
    if (input) input.value = String(value ?? '');
    syncProductGlobalSearch();
  }

  function handleProductGlobalSearchInput(value) {
    const search = byId('global-search');
    if (search && !search.disabled && state.currentNav === 'settings') {
      handleSearch(String(value ?? search.value));
      return;
    }
    if (!search || runtime.state !== 'UNLOCKED') {
      syncProductGlobalSearch();
      return;
    }
    const rawValue = String(value ?? search.value);
    const nextValue = globalSearchFits(rawValue) ? rawValue.trim() : rawValue;
    if (state.currentNav === 'notes') {
      if (noteDraftDirty()) {
        setProductGlobalSearchValue(runtime.noteQuery);
        showUnsavedNoteWarning();
        return;
      }
      runtime.noteQuery = nextValue;
      state.search = nextValue.toLocaleLowerCase();
      syncProductGlobalSearch();
      queueNoteReload();
    } else if (state.currentNav === 'vault') {
      runtime.vaultQuery = nextValue;
      state.search = nextValue.toLocaleLowerCase();
      syncProductGlobalSearch();
      queueVaultReload();
    } else {
      syncProductGlobalSearch();
    }
  }

  function clearProductGlobalSearch() {
    const input = byId('global-search');
    if (!input || input.disabled) return;
    const blockedByNoteDraft = state.currentNav === 'notes' && noteDraftDirty();
    setProductGlobalSearchValue('');
    handleProductGlobalSearchInput('');
    if (!blockedByNoteDraft) input.focus({preventScroll: true});
  }

  function showDatabasePathTail() {
    const path = byId('db-path');
    // 编辑时保留用户的光标和滚动位置，失焦后优先显示末尾库名。
    if (path && document.activeElement !== path) path.scrollLeft = path.scrollWidth;
  }

  function applyLocked(reason) {
    state.settingsSearch = '';
    window.pdmFocusVisibility?.clear();
    clearIndependentEditorState();
    const cleanupReason = (
      reason === 'manual_lock' ? 'manual_lock' : 'session_invalidated'
    );
    clearRuntimeToasts();
    closeAllSortDropdowns();
    closeQuickBar();
    if (activeBackupModal()) {
      closeBackupDialog(reason === 'manual_lock' ? 'manual_lock' : 'session_invalidated', true);
    }
    window.__pdmNativeFocusDescriptor = '';
    if (activeNoteCreateModal()) {
      closeCreateNoteDialog();
    }
    if (activeNoteDeleteModal()) {
      closeDeleteNoteDialog(true);
    }
    if (activeChangeKeyModal()) {
      closeChangeKeyDialog(cleanupReason, true);
    } else {
      runtime.pendingChangeKey = '';
      runtime.changeKeyModalActive = false;
      clearChangeKeyCooldown();
      resetChangeKeyProgress();
    }
    if (activeDeleteModal()) {
      closeDeleteRecordDialog(cleanupReason, true);
    } else {
      clearDeleteRecordState();
    }
    cancelPendingEditOpen();
    if (activeEditModal()) {
      scrubEditForm(cleanupReason);
      closeDemoModal();
    } else {
      runtime.pendingEditSave = '';
      runtime.editSubmittedLeaseId = '';
      runtime.editModalActive = false;
      runtime.editRecordId = 0;
      runtime.editRevision = '';
      runtime.editLeaseId = '';
      runtime.editConflict = false;
      runtime.editReloadRevision = '';
      clearEditCooldown();
    }
    if (activeCreateModal()) {
      closeCreateRecordDialog(
        cleanupReason,
      );
    }
    runtime.pendingCreate = '';
    runtime.pendingGenerate = '';
    runtime.pendingGeneratedCopy = '';
    clearStrengthAuthority(true);
    runtime.generateTarget = '';
    clearSessionSettingsRequests();
    releaseAllGeneratedLeases(
      reason === 'manual_lock' ? 'manual_lock' : 'session_invalidated',
    );
    clearCreateCooldown();
    runtime.state = 'LOCKED';
    runtime.sessionEpoch = 0;
    clearContactSupport();
    runtime.pendingOpen = '';
    runtime.pendingLock = '';
    runtime.pendingChoose = '';
    runtime.pendingRecent = '';
    runtime.pendingRecentEntry = null;
    runtime.pendingRemove = '';
    runtime.pendingRemoveIndex = -1;
    runtime.pendingRemoveFocusKey = '';
    runtime.openAfterChoose = false;
    runtime.selectionTicket = '';
    runtime.targetKind = 'NONE';
    runtime.targetLocked = false;
    clearVaultAuthority();
    clearHealthAuthority();
    clearNoteAuthority();
    clearLockedProductSurfaces();
    resetClipboardState();
    runtime.vaultQuery = '';
    runtime.vaultFilter = 'ALL';
    passwords.splice(0, passwords.length);
    notes.splice(0, notes.length);
    state.connected = false;
    state.startupMinimized = false;
    state.currentNav = 'vault';
    state.expandedId = null;
    state.splitSelectedId = null;
    state.passwordVisible = {};
    state.genPassword = '';
    const generatedOutput = byId('gen-output');
    if (generatedOutput) {
      generatedOutput.textContent = '';
      generatedOutput.removeAttribute('data-pdm-sensitive');
    }
    if (window.pdmSensitiveDom && reason) {
      window.pdmSensitiveDom.clearAll(reason);
    }
    const startup = byId('startup-page');
    const bar = byId('startup-minimized-bar');
    if (startup) {
      startup.classList.remove('hidden', 'minimized');
    }
    if (bar) bar.classList.remove('show');
    const password = byId('db-password');
    if (password) {
      password.value = '';
      setStaticPasswordVisibility('db-password', 'startup-eye', false);
    }
    setProductGlobalSearchValue('');
    const card = document.querySelector('.startup-card');
    if (card) card.classList.remove('is-connecting', 'is-locked');
    const connect = document.querySelector('.connect-btn');
    if (connect) {
      connect.dataset.i18n = 'startup.button.connect';
      connect.textContent = t('startup.button.connect');
    }
    setFeedback('', '');
    byId('page-settings')?.classList.remove('connected');
    updateDbDependentUI(false);
    setProductCurrentDatabaseInfo();
    navigateTo('vault');
    const title = byId('topbar-title');
    if (title) {
      title.dataset.i18n = 'topbar.title.connect';
      title.textContent = t('topbar.title.connect');
    }
    setStatusDisconnected();
    refreshControls();
  }

  function applyUnlocked(result) {
    clearDeleteRecordState();
    runtime.changeKeyTerminalReason = '';
    runtime.lockedNotice = '';
    runtime.state = 'UNLOCKED';
    runtime.sessionEpoch = result.sessionEpoch;
    runtime.lastLockReason = '';
    runtime.databaseLabel = result.databaseLabel;
    runtime.upgradeBackupName = result.upgradeBackupName || '';
    runtime.selectionTicket = '';
    runtime.targetKind = 'NONE';
    runtime.targetLocked = false;
    clearVaultAuthority();
    clearNoteAuthority();
    resetClipboardState();
    renderBoundedRecents(result.recentDatabases);
    state.connected = true;
    state.startupMinimized = false;
    state.currentNav = 'vault';
    state.viewMode = runtime.vaultView.toLowerCase();
    state.sortMode = runtime.vaultSort.toLowerCase();
    passwords.splice(0, passwords.length);
    notes.splice(0, notes.length);
    const startup = byId('startup-page');
    const bar = byId('startup-minimized-bar');
    if (startup) {
      startup.classList.add('hidden');
      startup.classList.remove('minimized');
      void startup.offsetWidth;
    }
    document.documentElement.classList.remove(
      'pdm-security-lock-handoff-static',
    );
    if (bar) bar.classList.remove('show');
    const card = document.querySelector('.startup-card');
    if (card) card.classList.remove('is-connecting', 'is-locked');
    const connect = document.querySelector('.connect-btn');
    if (connect) {
      connect.dataset.i18n = 'startup.button.connect';
      connect.textContent = t('startup.button.connect');
    }
    setFeedback('', '');
    byId('page-settings')?.classList.add('connected');
    navigateTo('vault', false);
    setStatusConnected(runtime.databaseLabel);
    setProductCurrentDatabaseInfo();
    refreshControls();
    requestVaultPage();
    window.pdmFocusVisibility?.reset();
    window.pdmFocusVisibility?.focusApplicationRoot();
  }

  function acknowledge(ack, pendingField, expectedRequest) {
    if (runtime[pendingField] !== expectedRequest) return true;
    if (
      !ack ||
      ack.accepted !== true ||
      ack.errorCode !== 'OK'
    ) {
      runtime[pendingField] = '';
      if (pendingField === 'pendingChoose') {
        runtime.openAfterChoose = false;
      }
      if (pendingField === 'pendingList') {
        runtime.pendingListKey = '';
      }
      if (pendingField === 'pendingRecent') {
        runtime.pendingRecentEntry = null;
      }
      if (
        pendingField === 'pendingList' ||
        pendingField === 'pendingDetails'
      ) {
        if (pendingField === 'pendingDetails') {
          clearSelectedDetails();
        }
        showErrorToast(ack && ack.errorCode);
        renderM4Vault();
      } else {
        setFeedback(
          'error',
          errorText(ack && ack.errorCode),
        );
      }
      const card = document.querySelector('.startup-card');
      if (card) card.classList.remove('is-connecting');
      refreshControls();
      return false;
    }
    return true;
  }

  function chooseDatabaseTarget(
    databasePathCandidate = '',
    openAfterChoose = false,
  ) {
    if (
      runtime.state !== 'LOCKED' ||
      !runtime.bridge ||
      runtime.pendingChoose ||
      runtime.pendingRecent ||
      runtime.pendingRemove ||
      runtime.pendingOpen
    ) {
      return;
    }
    const id = requestId();
    runtime.pendingChoose = id;
    runtime.openAfterChoose = openAfterChoose;
    refreshControls();
    runtime.bridge.chooseDatabaseTargetV1(
      id,
      runtime.pageEpoch,
      databasePathCandidate,
      (ack) => acknowledge(ack, 'pendingChoose', id),
    );
  }

  function selectRecentDatabase(entry) {
    if (
      runtime.state !== 'LOCKED' ||
      !runtime.bridge ||
      runtime.pendingChoose ||
      runtime.pendingRecent ||
      runtime.pendingRemove ||
      runtime.pendingOpen ||
      !entry ||
      typeof entry.recentDatabaseId !== 'string' ||
      typeof entry.displayPath !== 'string'
    ) {
      return;
    }
    const id = requestId();
    runtime.openAfterChoose = false;
    runtime.pendingRecent = id;
    runtime.pendingRecentEntry = entry;
    if (!restoreChangeKeyConnectionNotice()) setFeedback('', '');
    refreshControls();
    runtime.bridge.selectRecentDatabaseV1(
      id,
      runtime.pageEpoch,
      entry.recentDatabaseId,
      (ack) => acknowledge(ack, 'pendingRecent', id),
    );
  }

  function removeRecentDatabase(entry, index) {
    if (
      runtime.state !== 'LOCKED' ||
      !runtime.bridge ||
      runtime.pendingChoose ||
      runtime.pendingRecent ||
      runtime.pendingRemove ||
      runtime.pendingOpen ||
      !entry ||
      typeof entry.recentDatabaseId !== 'string'
    ) return;
    const id = requestId();
    runtime.pendingRemove = id;
    runtime.pendingRemoveIndex = index;
    runtime.pendingRemoveFocusKey = `recent-remove:${entry.recentDatabaseId}`;
    refreshControls();
    runtime.bridge.removeRecentDatabaseV1(
      id,
      runtime.pageEpoch,
      entry.recentDatabaseId,
      (ack) => {
        if (
          runtime.pendingRemove === id &&
          (!ack || ack.accepted !== true || ack.errorCode !== 'OK')
        ) {
          const failedFocusKey = runtime.pendingRemoveFocusKey;
          runtime.pendingRemove = '';
          runtime.pendingRemoveIndex = -1;
          runtime.pendingRemoveFocusKey = '';
          setFeedback(
            'error',
            '',
            '移除失败，最近列表未改变，请重试。',
            'Removal failed. The recent list is unchanged. Try again.',
          );
          refreshControls();
          window.pdmFocusVisibility?.restore(
            null, [failedFocusKey],
          );
        }
      },
    );
  }

  function openSelectedDatabase() {
    if (
      runtime.state !== 'LOCKED' ||
      !runtime.bridge ||
      runtime.pendingOpen ||
      runtime.pendingChoose ||
      runtime.pendingRecent ||
      runtime.pendingRemove
    ) {
      return;
    }
    const input = byId('db-password');
    if (runtime.targetLocked) {
      if (input) {
        input.value = '';
        setStaticPasswordVisibility('db-password', 'startup-eye', false);
      }
      setFeedback('error', errorText('LOCKED_OUT'));
      refreshControls();
      if (input) input.focus({preventScroll: true});
      return;
    }
    if (!runtime.selectionTicket) {
      const path = byId('db-path');
      const candidate = path ? path.value.trim() : '';
      if (!candidate) {
        refreshControls();
        return;
      }
      chooseDatabaseTarget(candidate, true);
      return;
    }
    const id = requestId();
    let masterPassword = input ? input.value : '';
    runtime.pendingOpen = id;
    const card = document.querySelector('.startup-card');
    const connect = document.querySelector('.connect-btn');
    if (card) card.classList.add('is-connecting');
    if (connect) {
      connect.dataset.i18n = 'connection.connecting';
      connect.textContent = t('connection.connecting');
    }
    setFeedback('pending', '', '', '', 'connection.connecting');
    refreshControls();
    if (input) input.value = '';
    try {
      runtime.bridge.openDatabaseV1(
        id,
        runtime.pageEpoch,
        runtime.selectionTicket,
        masterPassword,
        (ack) => acknowledge(ack, 'pendingOpen', id),
      );
    } finally {
      masterPassword = '';
      if (input) input.value = '';
    }
  }

  function lockDatabase() {
    if (
      runtime.state !== 'UNLOCKED' ||
      !runtime.bridge ||
      runtime.pendingLock
    ) {
      return;
    }
    const id = requestId();
    runtime.pendingLock = id;
    refreshControls();
    runtime.bridge.lockV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      (ack) => acknowledge(ack, 'pendingLock', id),
    );
  }

  function togglePassword() {
    if (runtime.state !== 'LOCKED') return;
    toggleStaticPasswordVisibility('db-password', 'startup-eye');
  }

  function onHandshake(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    retryAfterMs,
    result,
  ) {
    if (request !== runtime.pendingHandshake) return;
    runtime.pendingHandshake = '';
    if (
      errorCode !== 'OK' ||
      !result ||
      result.contractVersion !== CONTRACT_VERSION ||
      result.pageEpoch !== pageEpoch ||
      sessionEpoch !== 0 ||
      result.state !== 'LOCKED'
    ) {
      setFeedback('error', errorText(errorCode));
      return;
    }
    const normalizedSettings = normalizeSettingsResult({
      settingsRevision: result.settingsRevision,
      settings: result.settings,
    });
    if (!normalizedSettings) {
      setFeedback('error', errorText('INTERNAL_FAILURE'));
      return;
    }
    runtime.pageEpoch = pageEpoch;
    applySettingsProjection(
      normalizedSettings.settingsRevision,
      normalizedSettings.settings,
      'BOOTSTRAP',
    );
    renderBoundedRecents(result.recentDatabases);
    runtime.displayPath = (
      typeof result.startupPath === 'string' ? result.startupPath : ''
    );
    const path = byId('db-path');
    if (path) {
      path.value = runtime.displayPath;
      path.readOnly = false;
      path.removeAttribute('aria-readonly');
    }
    applyLocked('');
    runtime.ready = true;
    document.documentElement.dataset.pdmMode = 'product';
    document.documentElement.dataset.pdmM4State = 'locked';
    refreshControls();
    requestProductUpdate('state');
    window.dispatchEvent(
      new CustomEvent('pdm-shared-canvas-ready'),
    );
  }

  function onTargetChosen(
    request,
    pageEpoch,
    _sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingChoose ||
      pageEpoch !== runtime.pageEpoch
    ) {
      return;
    }
    const openAfterChoose = runtime.openAfterChoose;
    runtime.pendingChoose = '';
    runtime.openAfterChoose = false;
    if (errorCode !== 'OK' || !result) {
      setFeedback('error', connectionTargetErrorText(errorCode));
      refreshControls();
      return;
    }
    if (!result.selected) {
      restoreChangeKeyConnectionNotice();
      refreshControls();
      return;
    }
    const connectNow = openAfterChoose && result.targetKind !== 'RECOVERY_OPEN';
    applyTargetSelection(result, !connectNow);
    if (connectNow) openSelectedDatabase();
  }

  function applyTargetSelection(result, focusPassword = true) {
    if (result.targetKind === 'RECOVERY_OPEN') {
      const input = byId('db-password');
      if (input) input.value = '';
      setStaticPasswordVisibility('db-password', 'startup-eye', false);
    }
    runtime.selectionTicket = result.selectionTicket;
    runtime.targetKind = result.targetKind;
    runtime.targetLocked = false;
    runtime.displayPath = result.displayPath;
    const path = byId('db-path');
    if (path) {
      path.value = result.displayPath;
    }
    const card = document.querySelector('.startup-card');
    if (card) card.classList.remove('is-locked');
    const connect = document.querySelector('.connect-btn');
    if (connect) {
      connect.dataset.i18n = 'startup.button.connect';
      connect.textContent = t('startup.button.connect');
    }
    if (!restoreChangeKeyConnectionNotice()) setFeedback('', '');
    const password = byId('db-password');
    if (password && focusPassword) {
      password.focus({preventScroll: true});
    }
    refreshControls();
  }

  function onRecentSelected(
    request,
    pageEpoch,
    _sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingRecent ||
      pageEpoch !== runtime.pageEpoch
    ) {
      return;
    }
    const selectedEntry = runtime.pendingRecentEntry;
    runtime.pendingRecent = '';
    runtime.pendingRecentEntry = null;
    if (errorCode !== 'OK' || !result) {
      if (
        errorCode === 'LOCKED_OUT' &&
        retryAfterMs > 0 &&
        selectedEntry
      ) {
        runtime.displayPath = selectedEntry.displayPath;
        runtime.targetKind = 'OPEN_EXISTING';
        const path = byId('db-path');
        if (path) {
          path.value = selectedEntry.displayPath;
        }
        applyCurrentTargetLock();
        return;
      }
      setFeedback('error', errorText(errorCode));
      refreshControls();
      return;
    }
    if (!result.selected) {
      restoreChangeKeyConnectionNotice();
      refreshControls();
      return;
    }
    applyTargetSelection(result);
  }

  function onRecentRemoved(
    request,
    pageEpoch,
    _sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingRemove ||
      pageEpoch !== runtime.pageEpoch
    ) return;
    const removeIndex = runtime.pendingRemoveIndex;
    const failedFocusKey = runtime.pendingRemoveFocusKey;
    runtime.pendingRemove = '';
    runtime.pendingRemoveIndex = -1;
    if (errorCode !== 'OK' || !result || !Array.isArray(result.recentDatabases)) {
      runtime.pendingRemoveFocusKey = '';
      setFeedback(
        'error',
        '',
        '移除失败，最近列表未改变，请重试。',
        'Removal failed. The recent list is unchanged. Try again.',
      );
      refreshControls();
      window.pdmFocusVisibility?.restore(null, [failedFocusKey]);
      return;
    }
    renderBoundedRecents(result.recentDatabases);
    announceOperationText(fixedText(
      '已从最近列表移除。',
      'Removed from the recent list.',
    ));
    runtime.pendingRemoveFocusKey = '';
    refreshControls();
    const removes = Array.from(document.querySelectorAll(
      '[data-pdm-recent-action="remove"]',
    ));
    const next = removes[Math.min(removeIndex, removes.length - 1)];
    window.pdmFocusVisibility?.restore(null, [
      focusKeyForElement(next),
      'db-path',
    ]);
  }

  function applyCurrentTargetLock() {
    runtime.targetLocked = true;
    runtime.selectionTicket = '';
    const password = byId('db-password');
    if (password) {
      password.value = '';
      setStaticPasswordVisibility('db-password', 'startup-eye', false);
    }
    const card = document.querySelector('.startup-card');
    if (card) {
      card.classList.remove('is-connecting');
      card.classList.remove('is-locked');
    }
    const connect = document.querySelector('.connect-btn');
    if (connect) {
      connect.dataset.i18n = 'startup.button.connect';
      connect.textContent = t('startup.button.connect');
    }
    setFeedback('error', errorText('LOCKED_OUT'));
    refreshControls();
  }

  function onDatabaseOpened(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingOpen ||
      pageEpoch !== runtime.pageEpoch
    ) {
      return;
    }
    runtime.pendingOpen = '';
    const card = document.querySelector('.startup-card');
    if (card) card.classList.remove('is-connecting');
    const validSuccess = Boolean(
      errorCode === 'OK' &&
      result &&
      result.state === 'UNLOCKED' &&
      sessionEpoch > 0 &&
      result.sessionEpoch === sessionEpoch &&
      Number.isSafeInteger(result.passwordCount) &&
      Number.isSafeInteger(result.noteCount) &&
      typeof result.upgradeBackupName === 'string' &&
      (!result.upgradeBackupName || isBackupLabel(result.upgradeBackupName)) &&
      Array.isArray(result.recentDatabases)
    );
    if (validSuccess) {
      applyUnlocked(result);
      document.documentElement.dataset.pdmM4State = 'unlocked';
      if (result.upgradeBackupName) {
        showToast(fixedText(
          `升级前的原样加密副本已保存：${result.upgradeBackupName}；详见设置。`,
          `Unchanged encrypted copy saved before upgrade: ${result.upgradeBackupName}. See Settings.`,
        ), 'info');
      }
      return;
    }
    if (errorCode === 'LOCKED_OUT' && retryAfterMs > 0) {
      applyCurrentTargetLock();
      return;
    }
    const preservesTarget = (
      errorCode === 'AUTH_FAILED_RETRY_2' ||
      errorCode === 'AUTH_FAILED_RETRY_1' ||
      errorCode === 'DATABASE_IO_FAILED' ||
      errorCode === 'CANCELLED'
    );
    if (!preservesTarget) runtime.selectionTicket = '';
    setFeedback('error', errorText(errorCode));
    const connect = document.querySelector('.connect-btn');
    if (connect) {
      connect.dataset.i18n = 'startup.button.connect';
      connect.textContent = t('startup.button.connect');
    }
    refreshControls();
    if (
      errorCode === 'AUTH_FAILED_RETRY_2' ||
      errorCode === 'AUTH_FAILED_RETRY_1'
    ) {
      const password = byId('db-password');
      if (password) password.focus({preventScroll: true});
    }
  }

  function onLocked(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingLock ||
      pageEpoch !== runtime.pageEpoch
    ) {
      return;
    }
    runtime.pendingLock = '';
    if (
      errorCode === 'OK' &&
      sessionEpoch === 0 &&
      result &&
      result.state === 'LOCKED'
    ) {
      // Native S01 is the single public reason/terminal-state authority.
      return;
    }
    const failure = errorText(errorCode);
    applyLocked('manual_lock');
    document.documentElement.dataset.pdmM4State = 'locked';
    setFeedback('error', failure);
  }

  function failClosed() {
    clearRuntimeToasts();
    clearContactSupport();
    runtime.ready = false;
    runtime.state = 'BLOCKED';
    setFeedback(
      'error',
      '',
      '安全连接不可用，候选界面保持锁定。',
      'The secure connection is unavailable. The candidate remains locked.',
    );
    refreshControls();
  }

  function clearContactSupport() {
    if (runtime.pendingContact) {
      runtime.pendingContact.button.disabled = false;
      runtime.pendingContact.status.textContent = '';
    }
    runtime.pendingContact = null;
  }

  function requestContactSupport(button) {
    if (!runtime.ready || !runtime.bridge || runtime.pendingContact ||
        !['LOCKED', 'UNLOCKED'].includes(runtime.state) || state.currentNav !== 'help' ||
        document.visibilityState !== 'visible' || button.disabled) return;
    const status = byId('help-contact-status');
    if (!status) return;
    const pending = {id: requestId(), page: runtime.pageEpoch, session: runtime.sessionEpoch, button, status};
    runtime.pendingContact = pending;
    button.disabled = true;
    status.textContent = '';
    runtime.bridge.contactSupportV1(pending.id, pending.page, (ack) => {
      if (!ack?.accepted) finishContactSupport(pending.id, pending.page, false);
    });
  }

  function finishContactSupport(request, pageEpoch, succeeded) {
    const pending = runtime.pendingContact;
    if (!pending || pending.id !== request || pending.page !== pageEpoch) return;
    runtime.pendingContact = null;
    pending.button.disabled = false;
    if (!runtime.ready || runtime.pageEpoch !== pending.page || runtime.sessionEpoch !== pending.session ||
        state.currentNav !== 'help' || !pending.status.isConnected) return;
    pending.status.textContent = succeeded
      ? fixedText('已请求打开交流群，请入群后联系管理员。', 'Requested opening the group. Join and contact an administrator.')
      : fixedText('未能请求打开交流群，请重试或使用上方群地址。', 'Could not request opening the group. Retry or use the group address above.');
  }

  function attachBridge() {
    if (
      typeof QWebChannel !== 'function' ||
      !window.qt ||
      !window.qt.webChannelTransport
    ) {
      failClosed();
      return;
    }
    new QWebChannel(window.qt.webChannelTransport, (channel) => {
      const bridge = channel.objects.pdmBridgeV1;
      const editorLauncher = channel.objects.pdmEditorLauncherV1;
      if (!bridge || !editorLauncher) {
        failClosed();
        return;
      }
      runtime.bridge = bridge;
      runtime.editorLauncher = editorLauncher;
      runtime.backupLauncher = channel.objects.pdmBackupLauncherV1;
      runtime.transferLauncher = channel.objects.pdmTransferLauncherV1;
      runtime.backupLauncher?.operationCompletedV1.connect((pageEpoch, sessionEpoch, kind, result) => {
        if (runtime.state !== 'UNLOCKED' || pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) return;
        if (kind === 'IMPORT' && isBackupImportResult(result)) {
          if (!result.changed) {
            showToast(t('toast.ie.no_changes'), 'info');
            return;
          }
          resetVaultPagePosition(); requestVaultPage();
          if (state.currentNav === 'notes') { resetNotePagePosition(); requestNotePage(); }
          if (state.currentNav === 'security') requestHealth();
          showToast(t('toast.ie.imported').replace('{added}', String(result.imported))
            .replace('{updated}', String(result.overwritten)).replace('{skipped}', String(result.skipped)), 'success');
        } else if (kind === 'EXPORT' && isBackupExportResult(result)) {
          showToast(t('toast.ie.exported').replace('{n}', String(result.passwordCount + result.noteCount))
            .replace('{file}', result.backupLabel), 'success');
        }
      });
      editorLauncher.editorFinishedV1.connect(onIndependentEditorFinished);
      bridge.handshakeCompletedV1.connect(onHandshake);
      bridge.contactSupportCompletedV1.connect((request, page, _session, error, _argument, _retry, result) => {
        finishContactSupport(request, page, error === 'OK' && hasExactKeys(result, []));
      });
      connectUpdateSignals(bridge);
      bridge.chooseDatabaseTargetCompletedV1.connect(onTargetChosen);
      bridge.selectRecentDatabaseCompletedV1.connect(onRecentSelected);
      bridge.removeRecentDatabaseCompletedV1.connect(onRecentRemoved);
      bridge.openDatabaseCompletedV1.connect(onDatabaseOpened);
      bridge.lockCompletedV1.connect(onLocked);
      bridge.openQuickbarCompletedV1.connect(onQuickbarOpened);
      bridge.listVaultSummariesCompletedV1.connect(onVaultListed);
      bridge.locateVaultRecordCompletedV1.connect(onHealthLocated);
      bridge.locateVaultAnchorCompletedV1.connect(onRatingVaultLocated);
      bridge.getRecordDetailsCompletedV1.connect(onRecordDetails);
      bridge.updateRecordCompletedV1.connect(onRecordUpdated);
      bridge.updateRecordFieldsCompletedV1.connect((request, page, session, error, argument, retry, result) => {
        const originalArgument = {8: 7, 10: 8, 11: 9, 12: 10, 14: 11, 15: 12, 16: 13, 17: 14}[argument] || argument;
        onRecordUpdated(request, page, session, error, originalArgument, retry, result);
      });
      bridge.readRecordFieldChunkCompletedV1.connect(onRecordFieldChunk);
      bridge.getRecordTotpCodeCompletedV1.connect(onRecordTotpCode);
      bridge.copyRecordTotpCompletedV1.connect(onRecordTotpCopied);
      bridge.revealRecoveryCodeCompletedV1.connect(onRecoveryCodeRevealed);
      bridge.copyRecoveryCodeCompletedV1.connect(onRecoveryCodeCopied);
      bridge.setRecoveryCodeUsedCompletedV1.connect(onRecoveryCodeUsed);
      bridge.setRecordFavoriteCompletedV1.connect(onRecordFavoriteSet);
      bridge.prepareDeleteRecordCompletedV1.connect(onDeletePrepared);
      bridge.deleteRecordCompletedV1.connect(onRecordDeleted);
      bridge.getHealthSummaryCompletedV1.connect(onHealthSummary);
      bridge.getHealthOverviewAtCompletedV1.connect(onHealthOverview);
      bridge.getHealthGuidancePageCompletedV1.connect(onHealthGuidancePage);
      bridge.listHealthIssuesCompletedV1.connect(onHealthIssues);
      bridge.startHealthRescanCompletedV1.connect(onHealthRescan);
      bridge.getHealthRescanStatusCompletedV1.connect(onHealthRescan);
      bridge.cancelHealthRescanCompletedV1.connect(onHealthRescan);
      bridge.generatePasswordCompletedV1.connect(onPasswordGenerated);
      bridge.checkPasswordStrengthCompletedV1.connect(onPasswordStrengthChecked);
      bridge.copyGeneratedPasswordCompletedV1.connect(onGeneratedPasswordCopied);
      bridge.revealRecordPasswordCompletedV1.connect(
        onRecordPasswordRevealed,
      );
      bridge.copyRecordAccountCompletedV1.connect(
        onRecordAccountCopied,
      );
      bridge.copyRecordPasswordCompletedV1.connect(
        onRecordPasswordCopied,
      );
      bridge.clearClipboardCompletedV1.connect(onClipboardCleared);
      bridge.listNoteSummariesCompletedV1.connect(onNotesListed);
      bridge.getNoteCompletedV1.connect(onNoteDetails);
      bridge.readNoteFieldChunkCompletedV1.connect(onNoteFieldChunk);
      bridge.setNoteFavoriteCompletedV1.connect(onNoteFavoriteSet);
      bridge.changeDatabasePasswordCompletedV1.connect(
        onChangeKeyCompleted,
      );
      connectBackupSignals(bridge);
      connectSettingsSignals(bridge);
      bridge.sessionStateChangedV1.connect(onSessionStateChanged);
      bridge.settingsChangedV1.connect(onSettingsChanged);
      bridge.systemThemeChangedV1.connect(onSystemThemeChanged);
      bridge.dataRevisionChangedV1.connect(
        onIndependentEditorDataChanged,
      );
      bridge.retryRecordStrengthCompletedV1.connect(onStrengthRetried);
      bridge.requestProgressV1.connect(onRequestProgress);
      bridge.clipboardStateChangedV1.connect(onClipboardStateChanged);
      const id = requestId();
      runtime.pendingHandshake = id;
      bridge.handshakeV1(
        id,
        requestId(),
        CONTRACT_VERSION,
        (ack) => acknowledge(ack, 'pendingHandshake', id),
      );
    });
  }

  window.addEventListener('focus', (event) => {
    if (event.isTrusted) renderProductUpdates();
  });

  document.addEventListener('visibilitychange', () => {
    syncRecentTimeRefresh();
    if (TOAST_PRESENTATION_AVAILABLE) {
      setToastPresentationVisible(
        runtime.hostWindowPresentable && document.visibilityState === 'visible',
      );
    }
    renderProductUpdates();
    syncHealthRescanPolling(!document.hidden);
    if (!document.hidden) {
      refreshHealthRescanSummary();
      queueRatingRefresh();
      if (runtime.backup) loadBackupComparisonFields(runtime.backup);
    }
    if (document.hidden) {
      if (runtime.backup) clearBackupReads(runtime.backup, 'navigation');
      stopRecordTotp();
    } else if (runtime.state === 'UNLOCKED' && state.currentNav === 'vault' && runtime.selectedDetails?.hasTotp) {
      const value = Array.from(document.querySelectorAll('#page-vault .detail-value.totp'))
        .find((element) => element.getClientRects().length > 0);
      if (value) startRecordTotp(runtime.selectedDetails, value.querySelector('.text'),
        value.querySelector('.totp-ring'), value.querySelector('.btn-sm'));
    }
  });

  window.addEventListener(
    'pagehide',
    () => {
      clearRuntimeToasts();
      runtime.hostWindowPresentable = false;
      runtime.pageUnloading = true;
      stopRecentTimeRefresh();
      if (TOAST_PRESENTATION_AVAILABLE) setToastPresentationVisible(false);
      if (activeBackupModal()) {
        closeBackupDialog('page_unload', true);
      }
      runtime.ready = false;
      runtime.state = 'LOCKED';
      runtime.pageEpoch = 0;
      runtime.sessionEpoch = 0;
      clearProductUpdates();
      clearContactSupport();
      runtime.lockedNotice = '';
      runtime.selectionTicket = '';
      runtime.pendingChoose = '';
      runtime.openAfterChoose = false;
      runtime.pendingRecent = '';
      runtime.pendingRecentEntry = null;
      runtime.pendingRemove = '';
      runtime.pendingRemoveIndex = -1;
      runtime.pendingRemoveFocusKey = '';
      runtime.pendingDetails = '';
      runtime.pendingDetailsTarget = null;
      runtime.queuedDetailsTarget = null;
      runtime.retiredDetailsRequest = '';
      runtime.pendingAccountCopy = '';
      runtime.pendingPasswordCopy = '';
      runtime.pendingClipboardClear = '';
      runtime.pendingCreate = '';
      runtime.pendingGenerate = '';
      runtime.pendingGeneratedCopy = '';
      runtime.pendingStrength = '';
      runtime.pendingStrengthVersion = 0;
      runtime.generateTarget = '';
      runtime.toolGeneratedLeaseId = '';
      runtime.toolGeneratedElement = null;
      runtime.formGeneratedLeaseId = '';
      runtime.formGeneratedElement = null;
      runtime.createModalActive = false;
      clearCreateCooldown();
      runtime.pendingEditOpen = '';
      runtime.editOpenPurpose = '';
      runtime.editOpenRecordId = 0;
      runtime.editOpenRevision = '';
      runtime.pendingEditSave = '';
      runtime.editSubmittedLeaseId = '';
      runtime.editModalActive = false;
      runtime.editRecordId = 0;
      runtime.editRevision = '';
      runtime.editLeaseId = '';
      runtime.editHasTotp = false;
      runtime.editTotpAction = 'KEEP';
      runtime.editPasswordDirty = false;
      runtime.editConflict = false;
      runtime.editReloadRevision = '';
      runtime.editGenerateAfterOpen = false;
      clearEditCooldown();
      runtime.pendingDeletePrepare = '';
      runtime.pendingDeleteCommit = '';
      runtime.deleteModalActive = false;
      runtime.deleteRecordId = 0;
      runtime.deleteRevision = '';
      runtime.deleteLabel = '';
      runtime.clipboardKind = 'NONE';
      runtime.clipboardRemaining = 0;
      runtime.clipboardOwned = false;
      clearVaultAuthority();
      clearHealthAuthority();
      if (activeNoteCreateModal()) {
        scrubNoteCreateForm();
      }
      runtime.pendingNoteCreate = '';
      runtime.noteCreateModalActive = false;
      clearNoteCreateCooldown();
      clearNoteAuthority();
      if (activeChangeKeyModal()) {
        scrubChangeKeyForm('page_unload');
      }
      runtime.pendingChangeKey = '';
      runtime.changeKeyModalActive = false;
      clearChangeKeyCooldown();
      resetChangeKeyProgress();
      clearPageSettingsRequests();
      cancelFieldReads();
      stopRecordTotp();
      runtime.editorFieldMeta = null;
      releasePageSettings();
      if (window.pdmSensitiveDom) {
        window.pdmSensitiveDom.clearAll('page_unload');
      }
    },
    {capture: true},
  );

  window.renderVault = renderM4Vault;
  window.fixAll = startHealthGuidance;
  window.renderNotes = renderM4Notes;
  window.setNoteFilter = setProductNoteFilter;
  window.openAddNoteDialog = openCreateNoteDialog;
  window.saveNewNote = undefined;
  window.openAddPasswordDialog = openCreateRecordDialog;
  window.saveNewPassword = undefined;
  window.openEditPasswordDialog = (recordId) => {
    const record = (
      runtime.selectedDetails?.recordId === recordId
        ? runtime.selectedDetails
        : runtime.vaultItems.find((item) => item.recordId === recordId)
    );
    if (record) requestRecordEditor(record, 'initial', false);
  };
  window.saveEditPassword = undefined;
  window.deleteRecord = (recordId) => {
    const record = (
      runtime.selectedDetails?.recordId === recordId
        ? runtime.selectedDetails
        : runtime.vaultItems.find((item) => item.recordId === recordId)
    );
    if (record) openDeleteRecordDialog(record);
  };
  window.confirmDeleteRecord = submitDeleteRecord;
  window.openChangeDbPasswordDialog = openChangeKeyDialog;
  window.confirmChangeDbPassword = submitChangeKey;
  window.fillModalGeneratedPassword = (inputId) => {
    if (inputId === 'kf-new') requestGeneratedPassword('change-key');
  };
  window.generatePassword = () => {
    requestGeneratedPassword('tool');
  };
  window.switchTool = switchProductTool;
  window.saveGenerated = moveGeneratedPasswordToCreate;
  window.copyGenerated = copyGeneratedPassword;
  window.toggleGeneratorAvoid = toggleGeneratorAvoid;
  window.clampGenLength = clampGeneratorLength;
  window.checkStrength = onStrengthInputChanged;
  window.closeModal = closeProductModal;
  window.setTheme = requestProductTheme;
  window.setUiFontScale = requestProductUiFontScale;
  window.toggleTheme = requestProductThemeShortcut;
  window.setLang = requestProductLanguage;
  window.toggleLang = requestProductLanguage;
  window.toggleAutoLock = requestProductAutoLockToggle;
  window.syncAutoLockTimeout = requestProductAutoLockMinutes;
  window.openImportExportDialog = openBackupDialog;
  window.openDirectTransferDialog = openDirectTransferDialog;
  window.openQuickBar = requestQuickbarOpen;
  window.clearGlobalSearch = clearProductGlobalSearch;
  window.startHotkeyRecording = startProductHotkeyRecording;
  window.renderUpdates = renderProductUpdates;
  resetDemoAuthority();
  if (window.pdmBackupWindow) {
    attachBackupWindow();
    return;
  }
  projectProductLanguage('ZH');
  projectProductTheme('DARK', 'DARK');
  // 首次连接页也在原生加载面后构造静态终态，避免揭幕后继续入场。
  document.documentElement.classList.add('pdm-security-lock-handoff-static');
  applyLocked('');
  bindEvents();
  attachBridge();
})();
