'use strict';

// 主界面控件状态。先按顺序匹配一条规则，再应用占用与等待限制。
const createProductControls = ({
  runtime, byId, focusFallbackKeys, syncProductGlobalSearch, hardFocusTargetUnavailable,
  showDatabasePathTail, syncRecentTimeRefresh, currentHealthGuideEntry, healthRescanActive,
  activeNoteDeleteModal, healthPage, noteDraftDirty, noteWritePending, renderProductUpdates,
}) => {
  function isTitlebarControl(element) {
    return element.matches('.titlebar-ctrl');
  }

  function setEnabled(element, enabled, softDisabled = false) {
    const disabled = !enabled;
    if (
      element instanceof HTMLButtonElement ||
      element instanceof HTMLInputElement ||
      element instanceof HTMLSelectElement ||
      element instanceof HTMLTextAreaElement
    ) {
      const nativeDisabled = disabled && !softDisabled;
      if (element.disabled !== nativeDisabled) {
        element.disabled = nativeDisabled;
      }
    }
    const stateValue = enabled ? 'false' : 'true';
    if (element.dataset.pdmM4Disabled !== stateValue) {
      element.dataset.pdmM4Disabled = stateValue;
    }
    if (element.getAttribute('aria-disabled') !== stateValue) {
      element.setAttribute('aria-disabled', stateValue);
    }
    if (element.classList?.contains?.('fix-all-btn')) {
      element.classList.toggle('disabled', disabled);
    }
    if (element.hasAttribute('tabindex')) {
      const tabIndex = (enabled || softDisabled) ? 0 : -1;
      if (element.tabIndex !== tabIndex) element.tabIndex = tabIndex;
    }
    if (!enabled && !softDisabled && document.activeElement === element) {
      element.blur();
    }
  }

  function healthAndDetailEnabled(control, {unlocked, editorOccupied, connectionBusy}) {
    let enabled = false;
    if (control.dataset.pdmStrengthRetry === 'true') {
      const record = control.pdmStrengthRecord;
      enabled = unlocked && runtime.ready && !connectionBusy && !editorOccupied &&
        record?.strength === 'FAILED' && !runtime.pendingStrengthRetries.has(record.recordId);
    } else if (unlocked && runtime.recordTextModal && control.closest('#active-modal')) {
      enabled = true;
    } else if (
      unlocked &&
      control.closest('[data-pdm-m4-health-guide-complete="true"]')
    ) {
      enabled = true;
    } else if (
      unlocked &&
      runtime.healthGuide &&
      (
        control.closest('[data-pdm-m4-health-guide="true"]') ||
        control.closest('[data-pdm-m4-health-guide-progress="true"]')
      )
    ) {
      const current = currentHealthGuideEntry();
      enabled = !connectionBusy && !runtime.pendingHealthGuidance;
      if (control.id === 'health-guide-prev') {
        enabled = enabled && Boolean(current && current.globalIndex > 0);
      } else if (control.id === 'health-guide-edit') {
        enabled = enabled && Boolean(
          current && current.item.available &&
          current.guide.states[current.globalIndex] === 0
        );
      }
    } else if (
      unlocked &&
      runtime.healthGuide &&
      control.closest('#fix-banner')
    ) {
      enabled = !connectionBusy && !runtime.pendingHealthGuidance;
    } else if (
      unlocked && state.currentNav === 'security' &&
      control.matches('#health-rescan-start,#health-rescan-cancel')
    ) {
      enabled = !connectionBusy && runtime.ready;
      if (control.id === 'health-rescan-start') {
        enabled = enabled && !runtime.pendingHealthRescan &&
          (!healthRescanActive() || Boolean(runtime.healthRescanError));
      } else {
        enabled = enabled && healthRescanActive() && !runtime.healthRescanCancelQueued &&
          runtime.pendingHealthRescan?.action !== 'CANCEL' && runtime.healthRescan?.state !== 'CANCELLING';
      }
    } else if (
      unlocked &&
      state.currentNav === 'security' &&
      control.matches('.fix-all-btn')
    ) {
      enabled = !connectionBusy && !runtime.pendingHealthGuidance &&
        !runtime.healthGuide && Boolean(
          runtime.healthSummary &&
          (
            runtime.healthSummary.weakCount ||
            runtime.healthSummary.duplicateGroupCount ||
            runtime.healthSummary.staleCount
          )
        );
    } else {
      return null;
    }
    return Boolean(enabled);
  }

  function settingsControlEnabled(control, {unlocked, connectionBusy}) {
    let enabled = false;
    if (
      runtime.ready &&
      control.id === 'theme-btn'
    ) {
      enabled = true;
    } else if (
      runtime.ready &&
      control.classList.contains('clear-clip-btn')
    ) {
      enabled = runtime.clipboardOwned && !runtime.pendingClipboardClear;
    } else if (
      runtime.ready &&
      state.currentNav === 'settings' &&
      control.closest('#theme-segment')
    ) {
      enabled = true;
    } else if (
      runtime.ready &&
      state.currentNav === 'settings' &&
      control.closest('#ui-font-scale-segment')
    ) {
      enabled = true;
    } else if (
      runtime.ready &&
      state.currentNav === 'settings' &&
      control.id === 'lang-segment'
    ) {
      enabled = true;
    } else if (
      runtime.ready && state.currentNav === 'settings' &&
      control.id === 'sidebar-text-toggle'
    ) {
      enabled = !connectionBusy && !runtime.pendingSidebarText;
    } else if (
      runtime.ready && unlocked && state.currentNav === 'settings' &&
      control.id === 'autofill-toggle'
    ) {
      enabled = !connectionBusy && !runtime.pendingStartupAutofill;
    } else if (
      runtime.ready && unlocked && state.currentNav === 'settings' &&
      control.id === 'view-default-segment'
    ) {
      enabled = !connectionBusy && !runtime.pendingDefaultView;
    } else if (
      runtime.ready && unlocked && state.currentNav === 'settings' &&
      control.id === 'clip-clear-segment'
    ) {
      enabled = !connectionBusy && !runtime.pendingClipboardPolicy;
    } else if (
      runtime.ready && unlocked && state.currentNav === 'settings' &&
      (control.id === 'clip-slider' || control.id === 'clip-num')
    ) {
      enabled = !connectionBusy && !runtime.pendingClipboardPolicy && runtime.settings?.clipboardMode === 'COUNTDOWN';
    } else if (
      runtime.ready &&
      unlocked &&
      state.currentNav === 'settings' &&
      control.id === 'tray-close-segment'
    ) {
      enabled = !connectionBusy;
    } else if (
      runtime.ready &&
      unlocked &&
      control.id === 'topbar-quickbar-btn'
    ) {
      enabled = (
        !connectionBusy &&
        !runtime.pendingQuickbarOpen &&
        runtime.settings?.quickbarEnabled === true
      );
    } else if (
      runtime.ready &&
      unlocked &&
      state.currentNav === 'settings' &&
      control.id === 'quickbar-toggle'
    ) {
      enabled = (
        !connectionBusy &&
        !runtime.pendingQuickbarEnabled &&
        !runtime.pendingQuickbarHotkey
      );
    } else if (
      runtime.ready &&
      unlocked &&
      state.currentNav === 'settings' &&
      (
        control.id === 'quickbar-hotkey-btn' ||
        control.id === 'quickbar-timeout-slider' ||
        control.id === 'quickbar-timeout-num'
      )
    ) {
      enabled = (
        !connectionBusy &&
        !runtime.pendingQuickbarEnabled &&
        !runtime.pendingQuickbarHotkey
      );
    } else if (
      runtime.ready &&
      unlocked &&
      state.currentNav === 'settings' &&
      (control.id === 'stale-slider' || control.id === 'stale-num')
    ) {
      enabled = !connectionBusy && !runtime.pendingStaleThreshold;
    } else if (
      runtime.ready &&
      unlocked &&
      state.currentNav === 'settings' &&
      (
        control.id === 'autolock-toggle' ||
        control.id === 'autolock-slider' ||
        control.id === 'autolock-num'
      )
    ) {
      enabled = (
        !connectionBusy &&
        !runtime.pendingAutoLock &&
        (
          control.id === 'autolock-toggle' ||
          runtime.settings?.autoLockEnabled === true
        )
      );
    } else {
      return null;
    }
    return Boolean(enabled);
  }

  function connectionAndNavigationEnabled(control, {locked, unlocked, connectionBusy}) {
    let enabled = false;
    if ((unlocked || locked) && control.matches('#page-help button')) {
      enabled = runtime.ready && !connectionBusy;
    } else if (control.id === 'startup-minimized-bar') {
      enabled = runtime.ready && locked && state.startupMinimized && !connectionBusy;
    } else if (control.matches('[data-pdm-recent-action]')) {
      enabled = locked && !connectionBusy;
    } else if (
      locked &&
      (
        control.id === 'db-path' ||
        control.matches('.browse-btn')
      )
    ) {
      enabled = !connectionBusy;
    } else if (
      locked &&
      (
        control.id === 'db-password' ||
        control.matches('.eye-btn')
      )
    ) {
      enabled = !connectionBusy;
    } else if (locked && control.matches('.connect-btn')) {
      const path = byId('db-path');
      enabled = (
        !connectionBusy &&
        Boolean(path && path.value.trim())
      );
    } else if (
      (unlocked || locked) &&
      control.matches(
        locked
          ? '[data-pdm-onclick="navigateTo(\'vault\')"],'
            + '[data-pdm-onclick="navigateTo(\'tools\')"],'
            + '[data-pdm-onclick="navigateTo(\'settings\')"],'
            + '[data-pdm-onclick="navigateTo(\'help\')"]'
          : '[data-pdm-onclick="navigateTo(\'vault\')"],'
            + '[data-pdm-onclick="navigateTo(\'notes\')"],'
            + '[data-pdm-onclick="navigateTo(\'security\')"],'
            + '[data-pdm-onclick="navigateTo(\'tools\')"],'
            + '[data-pdm-onclick="navigateTo(\'settings\')"],'
            + '[data-pdm-onclick="navigateTo(\'help\')"]',
      )
    ) {
      enabled = !connectionBusy;
    } else if (
      (unlocked || locked) &&
      state.currentNav === 'tools' &&
      control.matches('.tool-tab')
    ) {
      enabled = !connectionBusy;
    } else if (
      (unlocked || locked) &&
      state.currentNav === 'tools' &&
      control.matches(
        '#gen-length,#gen-length-num,#gen-avoid,.check-item[data-charset],'
        + '[data-pdm-onclick="resetGenConfig()"]',
      )
    ) {
      enabled = !connectionBusy && !runtime.pendingGenerate;
    } else {
      return null;
    }
    return Boolean(enabled);
  }

  function dialogControlEnabled(control, {unlocked}) {
    let enabled = false;
    if (
      unlocked &&
      runtime.changeKeyModalActive &&
      control.closest('#active-modal')
    ) {
      enabled = !runtime.pendingChangeKey;
      if (control.id === 'kf-confirm-btn') {
        const next = byId('kf-new');
        const confirm = byId('kf-confirm');
        enabled = (
          !runtime.pendingChangeKey &&
          !(runtime.pendingGenerate && runtime.generateTarget === 'change-key') &&
          runtime.changeKeyCooldownUntil <= Date.now() &&
          next instanceof HTMLInputElement &&
          confirm instanceof HTMLInputElement &&
          next.value === confirm.value
        );
      } else if (
        control.matches(
          '[data-pdm-onclick="fillModalGeneratedPassword(\'kf-new\')"]',
        )
      ) {
        enabled = !runtime.pendingGenerate;
      }
    } else if (
      unlocked &&
      runtime.noteCreateModalActive &&
      control.closest('#active-modal')
    ) {
      enabled = true;
      if (control.id === 'nf-save') {
        enabled = (
          !runtime.pendingNoteCreate &&
          runtime.noteCreateCooldownUntil <= Date.now()
        );
      }
    } else if (
      unlocked &&
      activeNoteDeleteModal() &&
      control.closest('#active-modal')
    ) {
      enabled = !runtime.pendingNoteDeletePrepare && !runtime.pendingNoteDeleteCommit;
    } else if (
      unlocked &&
      runtime.deleteModalActive &&
      control.closest('#active-modal')
    ) {
      enabled = !(
        runtime.pendingDeletePrepare ||
        runtime.pendingDeleteCommit
      );
    } else if (
      unlocked &&
      runtime.createModalActive &&
      control.closest('#active-modal')
    ) {
      enabled = !runtime.pendingCreate;
      if (control.id === 'mf-save') {
        enabled = (
          !runtime.pendingCreate &&
          !(runtime.pendingGenerate && runtime.generateTarget === 'modal') &&
          runtime.createCooldownUntil <= Date.now()
        );
      } else if (
        control.matches(
          '[data-pdm-onclick="fillModalGeneratedPassword(\'mf-password\')"]',
        )
      ) {
        enabled = !runtime.pendingCreate && !runtime.pendingGenerate;
      }
    } else if (
      unlocked &&
      runtime.editModalActive &&
      control.closest('#active-modal')
    ) {
      enabled = !runtime.pendingEditSave;
      if (control.id === 'mf-save') {
        enabled = (
          !runtime.pendingEditSave &&
          !runtime.pendingEditOpen &&
          !(runtime.pendingGenerate && runtime.generateTarget === 'modal') &&
          Boolean(runtime.editLeaseId) &&
          !runtime.editConflict &&
          runtime.editCooldownUntil <= Date.now()
        );
      } else if (control.id === 'mf-edit-reload') {
        enabled = (
          !runtime.pendingEditSave &&
          !runtime.pendingEditOpen &&
          runtime.editConflict &&
          Boolean(runtime.editReloadRevision)
        );
      } else if (control.id === 'mf-edit-retry') {
        enabled = (
          !runtime.pendingEditSave &&
          !runtime.pendingEditOpen &&
          !runtime.editConflict &&
          !runtime.editLeaseId &&
          runtime.editCooldownUntil <= Date.now()
        );
      } else if (
        control.matches(
          '[data-pdm-onclick="fillModalGeneratedPassword(\'mf-password\')"]',
        )
      ) {
        enabled = (
          !runtime.pendingEditSave &&
          !runtime.pendingEditOpen &&
          !runtime.pendingGenerate &&
          !runtime.editConflict
        );
      }
    } else {
      return null;
    }
    return Boolean(enabled);
  }

  function actionButtonEnabled(control, {locked, unlocked, editorOccupied, connectionBusy}) {
    let enabled = false;
    if (
      unlocked &&
      control.matches(
        '[data-pdm-onclick="openChangeDbPasswordDialog()"]',
      )
    ) {
      enabled = (
        state.currentNav === 'settings' &&
        !connectionBusy &&
        !runtime.changeKeyModalActive &&
        !editorOccupied
      );
    } else if (
      unlocked &&
      control.matches(
        '[data-pdm-onclick="openImportExportDialog(\'export\')"]',
      )
    ) {
      enabled = (
        state.currentNav === 'settings' &&
        !connectionBusy &&
        !runtime.backup
      );
    } else if (unlocked && control.matches('[data-pdm-onclick="openDirectTransferDialog()"]')) {
      enabled = state.currentNav === 'settings' && !connectionBusy && !editorOccupied && !runtime.backup;
    } else if (
      unlocked &&
      control.matches(
        '[data-pdm-onclick="openAddPasswordDialog()"]',
      )
    ) {
      enabled = (
        !connectionBusy &&
        !runtime.pendingCreate &&
        !runtime.pendingEditOpen &&
        !runtime.editModalActive &&
        !runtime.deleteModalActive &&
        !editorOccupied
      );
    } else if (
      unlocked &&
      control.matches(
        '[data-pdm-onclick="openAddNoteDialog()"]',
      )
    ) {
      enabled = (
        state.currentNav === 'notes' &&
        !connectionBusy &&
        !runtime.pendingNoteCreate &&
        !runtime.noteCreateModalActive &&
        !editorOccupied
      );
    } else if (
      (unlocked || locked) &&
      (
        control.matches('[data-pdm-onclick="generatePassword()"]') ||
        control.matches('[data-pdm-onclick="copyGenerated()"]')
      )
    ) {
      enabled = (
        !runtime.pendingGenerate &&
        (
          !control.matches('[data-pdm-onclick="copyGenerated()"]') ||
          (!runtime.pendingGeneratedCopy &&
          Boolean(runtime.toolGeneratedLeaseId)
          )
        )
      );
    } else if (
      unlocked &&
      control.matches('[data-pdm-onclick="saveGenerated()"]')
    ) {
      enabled = !runtime.pendingGenerate && Boolean(runtime.toolGeneratedLeaseId) && !editorOccupied;
    } else if (
      (unlocked || locked) &&
      state.currentNav === 'tools' &&
      control.matches('#tool-check input,.eye-btn')
    ) {
      enabled = !connectionBusy;
    } else if (
      unlocked &&
      control.matches('[data-pdm-onclick="lockApp()"]')
    ) {
      enabled = !connectionBusy;
    } else if (
      unlocked &&
      state.currentNav === 'security' &&
      control.dataset.pdmM4HealthAction === 'true'
    ) {
      enabled = !connectionBusy && !runtime.pendingEditOpen && !runtime.pendingEditSave &&
        !runtime.pendingHealthOverview && !runtime.pendingHealthSummary &&
        !runtime.pendingHealthIssues[control.dataset.pdmM4HealthKind];
      const page = healthPage(control.dataset.pdmM4HealthKind);
      if (control.dataset.pdmM4HealthPager === 'previous') enabled = enabled && page.pageIndex > 0;
      if (control.dataset.pdmM4HealthPager === 'next') enabled = enabled && Boolean(page.nextCursor);
    } else {
      return null;
    }
    return Boolean(enabled);
  }

  function listControlEnabled(control, {locked, unlocked, connectionBusy}) {
    let enabled = false;
    if (
      (locked || unlocked) && state.currentNav === 'settings' &&
      ['global-search', 'global-search-clear'].includes(control.id)
    ) {
      enabled = !connectionBusy;
    } else if (
      unlocked &&
      state.currentNav === 'notes' &&
      (
        control.matches('[data-note-card-action],[data-note-card-input],[data-pdm-note-pager],#note-sort-trigger,[data-pdm-note-sort]')
      )
    ) {
      const action = control.dataset.noteCardAction || '';
      enabled = !connectionBusy && !runtime.pendingNoteList && !runtime.pendingNoteCreate &&
        !runtime.noteCreateModalActive && !runtime.pendingNoteDetails;
      if (action === 'save') {
        enabled = enabled && noteDraftDirty() && !runtime.pendingNoteSave && !runtime.pendingNoteFavorite;
      } else if (action === 'favorite') {
        enabled = enabled && !runtime.pendingNoteSave && !runtime.pendingNoteFavorite && !runtime.pendingNoteFieldRead;
      } else if (action === 'cancel') {
        enabled = !runtime.pendingNoteSave && !runtime.pendingNoteFavorite;
      } else if (action === 'delete') {
        enabled = enabled && !noteDraftDirty() && !runtime.pendingNoteSave && !runtime.pendingNoteFavorite;
      } else if (control.dataset.noteCardInput) {
        enabled = enabled && !runtime.pendingNoteSave && !runtime.pendingNoteFavorite;
      } else if (control.id === 'note-sort-trigger' || control.dataset.pdmNoteSort || control.dataset.pdmNotePager) {
        enabled = enabled && !noteWritePending() && !noteDraftDirty();
        if (control.dataset.pdmNotePager === 'previous') enabled = enabled && runtime.noteCursorHistory.length > 0;
        if (control.dataset.pdmNotePager === 'next') enabled = enabled && (runtime.noteCursorHistory.length + 1) * 100 < runtime.noteTotal;
      }
    } else if (
      unlocked &&
      state.currentNav === 'notes' &&
      (
        control.id === 'global-search' ||
        control.id === 'global-search-clear' ||
        control.closest('#page-notes .filter-chips')
      )
    ) {
      enabled = (
        !connectionBusy &&
        !runtime.pendingNoteCreate &&
        !runtime.noteCreateModalActive
        && !noteWritePending()
      );
    } else if (
      unlocked &&
      state.currentNav === 'vault' &&
      (
        control.id === 'global-search' ||
        control.id === 'global-search-clear' ||
        control.closest('#filter-chips') ||
        control.closest('.view-switcher') ||
        control.id === 'sort-trigger' ||
        control.closest('#sort-menu') ||
        control.dataset.pdmM4VaultAction === 'true'
      )
    ) {
      enabled = (
        !connectionBusy &&
        !runtime.pendingHealthLocate &&
        !runtime.pendingHealthOverview &&
        !runtime.pendingEditOpen &&
        !runtime.pendingEditSave &&
        !runtime.deleteModalActive &&
        !runtime.pendingDeletePrepare &&
        !runtime.pendingDeleteCommit
      );
    } else {
      return null;
    }
    return Boolean(enabled);
  }

  function updateControl(control, context) {
    const {editorOccupied} = context;
    if (control.matches('[data-update-action],[data-update-days]')) return;
    if (control.matches('#tray-close-segment button,#view-default-segment button,#clip-clear-segment button')) {
      control.disabled = false;
      control.tabIndex = -1;
      control.setAttribute('aria-hidden', 'true');
      delete control.dataset.pdmM4Disabled;
      control.removeAttribute('aria-disabled');
      return;
    }
    if (control.matches('#lang-segment button')) {
      control.disabled = false;
      control.tabIndex = -1;
      control.setAttribute('aria-hidden', 'true');
      delete control.dataset.pdmM4Disabled;
      control.removeAttribute('aria-disabled');
      return;
    }
    if (isTitlebarControl(control)) {
      setEnabled(control, true);
      control.tabIndex = -1;
      return;
    }
    // null 表示此组不负责该控件。首个匹配结果即使为 false 也必须生效。
    let enabled =
      healthAndDetailEnabled(control, context) ??
      settingsControlEnabled(control, context) ??
      connectionAndNavigationEnabled(control, context) ??
      dialogControlEnabled(control, context) ??
      actionButtonEnabled(control, context) ??
      listControlEnabled(control, context) ??
      false;
    const autoLockControl = [
      'autolock-toggle',
      'autolock-slider',
      'autolock-num',
    ].includes(control.id);
    const quickbarPolicyControl = [
      'quickbar-toggle',
      'quickbar-timeout-slider',
      'quickbar-timeout-num',
    ].includes(control.id);
    if ((control.id === 'sort-trigger' || control.closest('#sort-menu')) && runtime.pendingSort) enabled = false;
    const pendingSortTrigger = (
      (control.id === 'sort-trigger' && runtime.pendingSort) ||
      (control.id === 'note-sort-trigger' && runtime.pendingNoteList)
    );
    const pendingGenerateTrigger = Boolean(
      runtime.pendingGenerate &&
      (
        (
          runtime.generateTarget === 'tool' &&
          control.matches('[data-pdm-onclick="generatePassword()"]')
        ) ||
        (
          runtime.generateTarget === 'modal' &&
          control.matches(
            '[data-pdm-onclick="fillModalGeneratedPassword(\'mf-password\')"]',
          )
        ) ||
        (
          runtime.generateTarget === 'change-key' &&
          control.matches(
            '[data-pdm-onclick="fillModalGeneratedPassword(\'kf-new\')"]',
          )
        )
      )
    );
    const softDisabled = Boolean(
      (!enabled &&
        runtime.pendingAutoLock &&
        autoLockControl &&
        (
          control.id === 'autolock-toggle' ||
          runtime.settings?.autoLockEnabled === true
        )) ||
      (
        !enabled &&
        runtime.pendingQuickbarEnabled &&
        quickbarPolicyControl
      ) ||
      (
        !enabled &&
        runtime.pendingChangeKey &&
        runtime.changeKeyModalActive &&
        control.closest('#active-modal')
      ) ||
      (
        !enabled &&
        control.dataset.pdmM4HealthPager &&
        Boolean(runtime.pendingHealthIssues[control.dataset.pdmM4HealthKind])
      ) ||
      (
        !enabled && pendingSortTrigger
      ) ||
      (
        !enabled && pendingGenerateTrigger
      ) || (
        !enabled && control.matches('[data-pdm-recent-action]') &&
        Boolean(runtime.pendingRemove)
      )
    );
    if (control.id === 'mf-save' && runtime.editorPreparing) enabled = false;
    if (control.matches('.fav-star') && (runtime.pendingFavorite || runtime.pendingList)) enabled = false;
    if (
      enabled && editorOccupied &&
      Number(control.dataset.pdmRecordId) === runtime.editorTarget?.recordId &&
      /(?:favorite|delete)$/.test(control.dataset.pdmFocusAction || '')
    ) enabled = false;
    if (
      enabled && editorOccupied && runtime.editorTarget?.kind === 'NOTE' &&
      Number(control.closest('.note-card')?.dataset.id) === runtime.editorTarget.recordId &&
      control.dataset.noteCardAction === 'favorite'
    ) enabled = false;
    if (control.dataset.pdmFieldBusy === 'true') enabled = false;
    setEnabled(control, enabled, softDisabled);
  }

  function updateBusyIndicators() {
    const themeBusy = runtime.pendingTheme ? 'true' : 'false';
    const languageBusy = runtime.pendingLanguage ? 'true' : 'false';
    const closeBusy = runtime.pendingClose ? 'true' : 'false';
    const autoLockBusy = runtime.pendingAutoLock ? 'true' : 'false';
    const quickbarBusy = (
      runtime.pendingQuickbarEnabled || runtime.pendingQuickbarHotkey
    ) ? 'true' : 'false';
    byId('theme-btn')?.setAttribute('aria-busy', themeBusy);
    document.querySelectorAll('#theme-segment button').forEach((button) => {
      button.setAttribute('aria-busy', themeBusy);
    });
    document.querySelectorAll('#ui-font-scale-segment button').forEach(
      (button) => {
        button.setAttribute(
          'aria-busy',
          runtime.pendingUiFontScale ? 'true' : 'false',
        );
      },
    );
    byId('lang-segment')?.setAttribute('aria-busy', languageBusy);
    byId('autofill-toggle')?.setAttribute('aria-busy', runtime.pendingStartupAutofill ? 'true' : 'false');
    byId('view-default-segment')?.setAttribute('aria-busy', runtime.pendingDefaultView ? 'true' : 'false');
    byId('sidebar-text-toggle')?.setAttribute('aria-busy', runtime.pendingSidebarText ? 'true' : 'false');
    byId('clip-clear-segment')?.setAttribute('aria-busy', runtime.pendingClipboardPolicy ? 'true' : 'false');
    byId('clip-slider')?.setAttribute('aria-busy', runtime.pendingClipboardPolicy ? 'true' : 'false');
    byId('clip-num')?.setAttribute('aria-busy', runtime.pendingClipboardPolicy ? 'true' : 'false');
    byId('tray-close-segment')?.setAttribute('aria-busy', closeBusy);
    byId('autolock-toggle')?.setAttribute('aria-busy', autoLockBusy);
    byId('autolock-slider')?.setAttribute('aria-busy', autoLockBusy);
    byId('autolock-num')?.setAttribute('aria-busy', autoLockBusy);
    byId('quickbar-toggle')?.setAttribute('aria-busy', quickbarBusy);
    byId('quickbar-timeout-slider')?.setAttribute(
      'aria-busy',
      quickbarBusy,
    );
    byId('quickbar-timeout-num')?.setAttribute(
      'aria-busy',
      quickbarBusy,
    );
    byId('quickbar-hotkey-btn')?.setAttribute('aria-busy', quickbarBusy);
    byId('topbar-quickbar-btn')?.setAttribute(
      'aria-busy',
      runtime.pendingQuickbarOpen ? 'true' : 'false',
    );
  }

  function refreshControls() {
    const focusVisibility = window.pdmFocusVisibility;
    const focusedBeforeRefresh = (
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    );
    const focusDescriptor = focusVisibility?.capture() || null;
    const focusFallbacks = focusFallbackKeys(focusedBeforeRefresh);
    const locked = runtime.state === 'LOCKED';
    const unlocked = runtime.state === 'UNLOCKED';
    const editorOccupied = Boolean(runtime.editorInstanceId);
    const connectionBusy = Boolean(
      runtime.pendingChoose ||
      runtime.pendingRecent ||
      runtime.pendingOpen ||
      runtime.pendingRemove ||
      runtime.pendingLock ||
      runtime.pendingChangeKey
    );
    document.documentElement.classList.toggle(
      'pdm-connection-busy',
      connectionBusy,
    );
    const controls = document.querySelectorAll(
      'button,input,select,textarea,[data-pdm-onclick],[data-pdm-note-sort],'
      + '[data-pdm-m4-vault-action],[data-pdm-m4-note-action],'
      + '#quickbar-toggle',
    );
    const context = {locked, unlocked, editorOccupied, connectionBusy};
    for (const control of controls) updateControl(control, context);
    updateBusyIndicators();
    syncProductGlobalSearch();
    document.querySelector('.startup-card')?.setAttribute(
      'aria-busy',
      (runtime.pendingOpen || runtime.pendingRemove) ? 'true' : 'false',
    );
    if (focusVisibility) {
      if (
        focusedBeforeRefresh &&
        focusedBeforeRefresh !== document.body &&
        focusedBeforeRefresh.id !== 'main-app' &&
        hardFocusTargetUnavailable(focusedBeforeRefresh)
      ) {
        focusVisibility.restore(focusDescriptor, focusFallbacks);
      } else {
        focusVisibility.refresh();
      }
    }
    showDatabasePathTail();
    renderProductUpdates();
    syncRecentTimeRefresh();
  }

  return {
    setEnabled, refreshControls,
  };
};
