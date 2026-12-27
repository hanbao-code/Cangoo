'use strict';

// 主窗交互按固定顺序注册。更新、联系支持和键盘事件沿用原来的捕获与信任检查。
const createProductEvents = ({
  requestProductStartupAutofill, requestProductSidebarText, byId, requestQuickbarEnabled,
  requestProductAutoLockToggle, runtime, projectAutoLockPolicy, requestProductAutoLockMinutes,
  requestStaleThreshold, projectQuickbarSettings, requestQuickbarIdleSeconds,
  requestProductClipboardPolicy, showDatabasePathTail, restoreChangeKeyConnectionNotice,
  setFeedback, refreshControls, syncProductGlobalSearch, handleProductGlobalSearchInput,
  resetVaultPagePosition, queueVaultReload, setProductNoteFilter, clearSelectedDetails,
  renderM4Vault, noteWritePending, noteDraftDirty, requestProductSort, selectNoteSort,
  changeGeneratorLength, onStrengthInputChanged, saveProductUpdateInterval, toggleGeneratorAvoid,
  clampGeneratorLength, openBackupDialog, openDirectTransferDialog, handleBackupAction,
  syncRecentTimeRefresh, requestProductThemeShortcut, clearProductGlobalSearch,
  requestQuickbarOpen, startProductHotkeyRecording, requestProductTheme,
  requestProductUiFontScale, chooseDatabaseTarget, togglePassword, toggleDemoCheckPassword,
  openSelectedDatabase, switchProductView, switchProductTool, openCreateRecordDialog,
  startHealthGuidance, startHealthRescan, cancelHealthRescan, openCreateNoteDialog,
  openChangeKeyDialog, closeProductModal, submitDeleteRecord, submitChangeKey,
  requestGeneratedPassword, toggleDemoModalPassword, toggleDemoModalFavorite,
  moveGeneratedPasswordToCreate, copyGeneratedPassword, resetGeneratorPolicy,
  toggleGeneratorCharset, lockDatabase, handleProductUpdate, requestContactSupport,
  requestProductCloseBehavior, requestProductLanguage, requestProductDefaultView,
  resetHotkeyRecordingVisual, canonicalHotkeyFromEvent, showErrorToast, requestQuickbarHotkey,
  eventMatchesQuickbarHotkey, activeChangeKeyModal, suppressBlockedRecordSaveMultiClick,
}) => {
  function assignStaticFocusKeys() {
    const mappings = [
      ['[data-nav="vault"]', 'nav:vault'],
      ['[data-nav="notes"]', 'nav:notes'],
      ['[data-nav="security"]', 'nav:security'],
      ['[data-nav="tools"]', 'nav:tools'],
      ['[data-nav="settings"]', 'nav:settings'],
      ['[data-pdm-onclick="lockApp()"]', 'nav:lock'],
      ['#global-search-clear', 'topbar:search-clear'],
      ['#autofill-toggle', 'settings:autofill'],
      ['#view-default-segment', 'settings:default-view'],
      ['#sidebar-text-toggle', 'settings:sidebar-text'],
      ['#clip-clear-segment', 'settings:clipboard-mode'],
      [
        '[data-pdm-onclick="openAddPasswordDialog()"]',
        'vault:add',
      ],
      ['[data-pdm-onclick="openAddNoteDialog()"]', 'note:add'],
      [
        '[data-pdm-onclick="openChangeDbPasswordDialog()"]',
        'settings:change-key',
      ],
    ];
    for (const [selector, key] of mappings) {
      document.querySelectorAll(selector).forEach((element) => {
        element.dataset.pdmNativeFocusKey = key;
      });
    }
  }

  function bindSettingsSwitches() {
    for (const [id, request] of [
      ['autofill-toggle', requestProductStartupAutofill],
      ['sidebar-text-toggle', requestProductSidebarText],
    ]) {
      const toggle = byId(id);
      if (!toggle) continue;
      toggle.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (toggle.dataset.pdmM4Disabled !== 'true') request();
      });
      toggle.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (toggle.dataset.pdmM4Disabled !== 'true') request();
      });
    }
    const quickbarToggle = document.querySelector(
      '[data-i18n="settings.tray.quickbar.name"]',
    )?.closest('.setting-row')?.querySelector('.toggle');
    if (quickbarToggle) {
      quickbarToggle.id = 'quickbar-toggle';
      quickbarToggle.removeAttribute('data-pdm-onclick');
      quickbarToggle.setAttribute('role', 'switch');
      quickbarToggle.tabIndex = 0;
      quickbarToggle.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (quickbarToggle.dataset.pdmM4Disabled !== 'true') {
          requestQuickbarEnabled();
        }
      });
      quickbarToggle.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (quickbarToggle.dataset.pdmM4Disabled !== 'true') {
          requestQuickbarEnabled();
        }
      });
    }
    const autoLockToggle = byId('autolock-toggle');
    if (autoLockToggle) {
      autoLockToggle.setAttribute('role', 'switch');
      autoLockToggle.tabIndex = 0;
      autoLockToggle.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (autoLockToggle.dataset.pdmM4Disabled !== 'true') {
          requestProductAutoLockToggle();
        }
      });
      autoLockToggle.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (autoLockToggle.dataset.pdmM4Disabled !== 'true') {
          requestProductAutoLockToggle();
        }
      });
    }
  }

  function bindSettingsInputs() {
    const autoLockSlider = byId('autolock-slider');
    const autoLockNumber = byId('autolock-num');
    [autoLockSlider, autoLockNumber].forEach((control) => {
      if (!control) return;
      control.addEventListener('input', (event) => {
        event.stopImmediatePropagation();
        if (control.dataset.pdmM4Disabled === 'true') {
          if (runtime.settings) {
            projectAutoLockPolicy(
              runtime.settings.autoLockEnabled,
              runtime.settings.autoLockMinutes,
            );
          }
          return;
        }
        requestProductAutoLockMinutes(control.value);
      });
    });
    if (autoLockNumber) {
      autoLockNumber.addEventListener('blur', (event) => {
        event.stopImmediatePropagation();
        if (autoLockNumber.dataset.pdmM4Disabled !== 'true') {
          requestProductAutoLockMinutes(autoLockNumber.value);
        }
      });
    }
    const staleSlider = byId('stale-slider');
    const staleNumber = byId('stale-num');
    [staleSlider, staleNumber].forEach((control) => {
      if (!control) return;
      control.removeAttribute('data-pdm-oninput');
      control.removeAttribute('data-pdm-onblur');
      control.addEventListener('change', (event) => {
        event.stopImmediatePropagation();
        requestStaleThreshold(control.value);
      });
    });
    const quickbarTimeoutSlider = byId('quickbar-timeout-slider');
    const quickbarTimeoutNumber = byId('quickbar-timeout-num');
    [quickbarTimeoutSlider, quickbarTimeoutNumber].forEach((control) => {
      if (!control) return;
      control.removeAttribute('data-pdm-oninput');
      control.addEventListener('change', (event) => {
        event.stopImmediatePropagation();
        if (control.dataset.pdmM4Disabled === 'true') {
          if (runtime.settings) projectQuickbarSettings(runtime.settings);
          return;
        }
        requestQuickbarIdleSeconds(control.value);
      });
    });
    if (quickbarTimeoutNumber) {
      quickbarTimeoutNumber.removeAttribute('data-pdm-onblur');
      quickbarTimeoutNumber.addEventListener('blur', (event) => {
        event.stopImmediatePropagation();
        if (quickbarTimeoutNumber.dataset.pdmM4Disabled !== 'true') {
          requestQuickbarIdleSeconds(quickbarTimeoutNumber.value);
        }
      });
    }
    const clipSlider = byId('clip-slider');
    const clipNumber = byId('clip-num');
    [clipSlider, clipNumber].forEach((control) => {
      if (!control) return;
      control.removeAttribute('data-pdm-oninput');
      control.removeAttribute('data-pdm-onblur');
      control.addEventListener('change', (event) => {
        event.stopImmediatePropagation();
        if (control.dataset.pdmM4Disabled !== 'true') {
          requestProductClipboardPolicy(
            runtime.settings?.clipboardMode || 'COUNTDOWN',
            control.value,
          );
        }
      });
    });
  }

  function bindDatabaseInputs() {
    const databasePath = byId('db-path');
    if (databasePath) {
      databasePath.maxLength = 1024;
      // 浏览器先完成失焦时的原生滚动复位，再在本次绘制前定位末尾。
      databasePath.addEventListener('blur', () => window.queueMicrotask(showDatabasePathTail));
      databasePath.addEventListener('input', () => {
        if (runtime.state !== 'LOCKED') return;
        runtime.selectionTicket = '';
        runtime.targetKind = 'NONE';
        runtime.targetLocked = false;
        runtime.displayPath = databasePath.value;
        const card = document.querySelector('.startup-card');
        if (card) card.classList.remove('is-connecting', 'is-locked');
        if (!restoreChangeKeyConnectionNotice()) setFeedback('', '');
        refreshControls();
      });
    }
    const databasePassword = byId('db-password');
    if (databasePassword) {
      databasePassword.addEventListener('input', () => {
        if (runtime.state !== 'LOCKED') return;
        restoreChangeKeyConnectionNotice();
      });
    }
  }

  function bindSearchAndViews() {
    const search = byId('global-search');
    if (search) {
      search.removeAttribute('maxlength');
      search.addEventListener('input', (event) => {
        if (event.isComposing) {
          window.clearTimeout(runtime.searchTimer);
          window.clearTimeout(runtime.noteSearchTimer);
          runtime.searchTimer = runtime.noteSearchTimer = 0;
          syncProductGlobalSearch();
          return;
        }
        handleProductGlobalSearchInput(search.value);
      });
      search.addEventListener('compositionend', () => handleProductGlobalSearchInput(search.value));
    }
    document.querySelectorAll('#filter-chips .chip').forEach((chip) => {
      chip.setAttribute('role', 'button');
      chip.tabIndex = 0;
      chip.dataset.pdmNativeFocusKey = (
        `vault-filter:${String(chip.dataset.filter || '').toUpperCase()}`
      );
      const activate = () => {
        if (runtime.state !== 'UNLOCKED') return;
        const value = String(chip.dataset.filter || '').toUpperCase();
        if (
          !['ALL', 'FAVORITE', 'WEAK', 'DUPLICATE', 'SIMILAR'].includes(value) ||
          value === runtime.vaultFilter
        ) {
          return;
        }
        runtime.vaultFilter = value;
        resetVaultPagePosition();
        queueVaultReload();
      };
      chip.addEventListener('click', activate);
      chip.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        activate();
      });
    });
    document.querySelectorAll('#page-notes .chip[data-nfilter]').forEach(
      (chip) => {
        chip.setAttribute('role', 'button');
        chip.tabIndex = 0;
        chip.dataset.pdmNativeFocusKey = (
          `note-filter:${String(chip.dataset.nfilter || '').toUpperCase()}`
        );
        const activate = () => {
          if (
            runtime.state !== 'UNLOCKED' ||
            state.currentNav !== 'notes'
          ) {
            return;
          }
          setProductNoteFilter(chip.dataset.nfilter);
        };
        chip.addEventListener('click', activate);
        chip.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          activate();
        });
      },
    );
    document.querySelectorAll('.view-switcher [data-view]').forEach(
      (button) => {
        button.dataset.pdmNativeFocusKey = (
          `vault-view:${String(button.dataset.view || '').toUpperCase()}`
        );
        button.addEventListener('click', () => {
          if (runtime.state !== 'UNLOCKED') return;
          const value = String(button.dataset.view || '').toUpperCase();
          if (!['LIST', 'SPLIT'].includes(value)) return;
          runtime.vaultView = value;
          state.viewMode = value.toLowerCase();
          clearSelectedDetails();
          renderM4Vault();
          refreshControls();
        });
      },
    );
  }

  function bindSortActions() {
    const sortTrigger = byId('sort-trigger');
    if (sortTrigger) {
      sortTrigger.addEventListener('click', (event) => {
        if (
          runtime.state !== 'UNLOCKED' || runtime.pendingSort ||
          sortTrigger.dataset.pdmM4Disabled === 'true'
        ) return;
        toggleSortDropdown(event);
      });
    }
    const noteSortTrigger = byId('note-sort-trigger');
    if (noteSortTrigger) {
      noteSortTrigger.addEventListener('click', (event) => {
        if (
          runtime.state === 'UNLOCKED' && !runtime.pendingNoteList &&
          !noteWritePending() && !noteDraftDirty() &&
          noteSortTrigger.dataset.pdmM4Disabled !== 'true'
        ) {
          toggleSortDropdown(event, 'note-sort-dropdown');
        }
      });
    }
    bindSortDropdownKeyboard(
      'sort-dropdown',
      (value) => {
        const sortMode = String(value || '').toUpperCase();
        if (['UPDATED', 'NAME', 'STRENGTH'].includes(sortMode) && sortMode !== runtime.vaultSort) {
          requestProductSort(sortMode);
        }
      },
      () => runtime.state === 'UNLOCKED' && !runtime.pendingSort,
    );
    bindSortDropdownKeyboard(
      'note-sort-dropdown',
      selectNoteSort,
      () => runtime.state === 'UNLOCKED' && !runtime.pendingNoteList && !noteWritePending() && !noteDraftDirty(),
    );
    document.querySelectorAll('#note-sort-menu [data-pdm-note-sort]').forEach(
      (option) => {
        option.addEventListener('click', (event) => {
          if (option.dataset.pdmM4Disabled === 'true') return;
          event.stopPropagation();
          selectNoteSort(option.dataset.pdmNoteSort);
        });
      },
    );
    document.querySelectorAll('#sort-menu .sort-option').forEach(
      (option) => {
        option.addEventListener('click', (event) => {
          if (
            runtime.state !== 'UNLOCKED' || runtime.pendingSort ||
            option.dataset.pdmM4Disabled === 'true'
          ) return;
          event.stopPropagation();
          const value = String(option.dataset.value || '').toUpperCase();
          if (!['UPDATED', 'NAME', 'STRENGTH'].includes(value)) return;
          closeSortDropdown('sort-dropdown', true);
          if (value === runtime.vaultSort) return;
          requestProductSort(value);
        });
      },
    );
  }

  function bindFieldEvents() {
    document.addEventListener('input', (event) => {
      const target = event.target;
      if (
        !['LOCKED', 'UNLOCKED'].includes(runtime.state) ||
        !(target instanceof HTMLInputElement) ||
        target.dataset.pdmM4Disabled === 'true'
      ) {
        return;
      }
      if (['gen-length', 'gen-length-num'].includes(target.id)) {
        event.stopImmediatePropagation();
        changeGeneratorLength(target.value);
      } else if (
        ['check-input', 'check-platform', 'check-account'].includes(target.id)
      ) {
        event.stopImmediatePropagation();
        onStrengthInputChanged();
      }
    }, true);
    document.addEventListener('change', (event) => {
      if (event.target?.matches?.('[data-update-days]')) {
        event.stopImmediatePropagation();
        saveProductUpdateInterval(event.target);
        return;
      }
      if (
        event.target?.id === 'gen-avoid' &&
        event.target.dataset.pdmM4Disabled !== 'true'
      ) {
        event.stopImmediatePropagation();
        toggleGeneratorAvoid(event.target.checked);
      }
    }, true);
    document.addEventListener('blur', (event) => {
      if (event.target?.id === 'gen-length-num') {
        event.stopImmediatePropagation();
        clampGeneratorLength();
      }
    }, true);
    document.addEventListener('beforeinput', (event) => {
      const target = event.target;
      if (
        runtime.pendingChangeKey &&
        target instanceof HTMLElement &&
        target.closest('[data-pdm-m4-change-key="true"]')
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
  }

  function handleBackupClick(event, target) {
    if (target.matches('[data-pdm-onclick="openImportExportDialog(\'export\')"]')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openBackupDialog('export');
    } else if (target.matches('[data-pdm-onclick="openDirectTransferDialog()"]')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openDirectTransferDialog();
    } else if (target.dataset.pdmBackupAction) {
      event.preventDefault();
      event.stopImmediatePropagation();
      handleBackupAction(target);
    } else {
      return false;
    }
    return true;
  }

  function handleToolbarClick(event, target) {
    if (target.id === 'startup-minimized-bar') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (runtime.state === 'LOCKED') expandStartupModal();
      syncRecentTimeRefresh();
    } else if (target.id === 'theme-btn') {
      event.preventDefault();
      event.stopImmediatePropagation();
      requestProductThemeShortcut();
    } else if (target.id === 'global-search-clear') {
      event.preventDefault();
      event.stopImmediatePropagation();
      clearProductGlobalSearch();
    } else if (target.id === 'topbar-quickbar-btn') {
      event.preventDefault();
      event.stopImmediatePropagation();
      requestQuickbarOpen();
    } else if (target.id === 'quickbar-hotkey-btn') {
      event.preventDefault();
      event.stopImmediatePropagation();
      startProductHotkeyRecording();
    } else if (target.matches('#theme-segment button[data-pdm-theme]')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      requestProductTheme(target.dataset.pdmTheme);
    } else if (target.matches('#ui-font-scale-segment button[data-pdm-ui-font-scale]')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      requestProductUiFontScale(target.dataset.pdmUiFontScale);
    } else {
      return false;
    }
    return true;
  }

  function handleConnectionClick(event, target) {
    if (target.matches('.browse-btn')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      chooseDatabaseTarget('', false);
    } else if (target.matches('.startup-card .eye-btn')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      togglePassword();
    } else if (
      target.matches('[data-pdm-onclick="toggleCheckPassword()"]')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      toggleDemoCheckPassword();
    } else if (target.matches('.connect-btn')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openSelectedDatabase();
    } else {
      return false;
    }
    return true;
  }

  function handleNavigationClick(event, target) {
    if (
      target.matches(
        '[data-pdm-onclick="navigateTo(\'vault\')"]',
      )
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      switchProductView('vault');
    } else if (
      target.matches(
        '[data-pdm-onclick="navigateTo(\'notes\')"]',
      )
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      switchProductView('notes');
    } else if (
      target.matches(
        '[data-pdm-onclick="navigateTo(\'security\')"]',
      )
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      switchProductView('security');
    } else if (
      target.matches(
        '[data-pdm-onclick="navigateTo(\'tools\')"]',
      )
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      switchProductView('tools');
    } else if (
      target.matches(
        '[data-pdm-onclick="navigateTo(\'settings\')"]',
      )
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      switchProductView('settings');
    } else if (target.matches('[data-nav="help"]')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      switchProductView('help');
    } else if (target.matches('.tool-tab[data-tool]')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      switchProductTool(target.dataset.tool);
    } else {
      return false;
    }
    return true;
  }

  function handleRecordClick(event, target) {
    if (
      target.matches('[data-pdm-onclick="openAddPasswordDialog()"]')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openCreateRecordDialog();
    } else if (target.matches('.fix-all-btn')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      startHealthGuidance();
    } else if (target.id === 'health-rescan-start' || target.id === 'health-rescan-cancel') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (target.id === 'health-rescan-start') startHealthRescan();
      else cancelHealthRescan();
    } else if (
      target.matches('[data-pdm-onclick="openAddNoteDialog()"]')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openCreateNoteDialog();
    } else {
      return false;
    }
    return true;
  }

  function handleDialogClick(event, target) {
    if (
      target.matches(
        '[data-pdm-onclick="openChangeDbPasswordDialog()"]',
      )
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openChangeKeyDialog();
    } else if (
      target.matches('[data-pdm-onclick="closeModal()"]')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeProductModal();
    } else if (
      String(target.dataset.pdmOnclick || '').startsWith(
        'confirmDeleteRecord(',
      )
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      submitDeleteRecord();
    } else if (
      target.matches('[data-pdm-onclick="confirmChangeDbPassword()"]')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      submitChangeKey();
    } else if (
      target.matches(
        '[data-pdm-onclick="fillModalGeneratedPassword(\'kf-new\')"]',
      )
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      requestGeneratedPassword('change-key');
    } else if (
      target.matches(
        '[data-pdm-onclick="toggleModalPwVisibility(\'kf-new\',this)"],'
        + '[data-pdm-onclick="toggleModalPwVisibility(\'kf-confirm\',this)"]',
      )
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const inputId = String(target.dataset.pdmOnclick || '').includes(
        "'kf-confirm'",
      ) ? 'kf-confirm' : 'kf-new';
      toggleDemoModalPassword(inputId, target);
    } else if (
      target.matches('[data-pdm-onclick="toggleModalFav(this)"]')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      toggleDemoModalFavorite(target);
    } else {
      return false;
    }
    return true;
  }

  function handleGeneratorOrLockClick(event, target) {
    if (
      target.matches('[data-pdm-onclick="generatePassword()"]')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      requestGeneratedPassword('tool');
    } else if (
      target.matches('[data-pdm-onclick="saveGenerated()"]')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      moveGeneratedPasswordToCreate();
    } else if (
      target.matches('[data-pdm-onclick="copyGenerated()"]')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      copyGeneratedPassword();
    } else if (
      target.matches('[data-pdm-onclick="resetGenConfig()"]')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      resetGeneratorPolicy();
    } else if (target.matches('.check-item[data-charset]')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      toggleGeneratorCharset(target);
    } else if (
      target.matches('[data-pdm-onclick="lockApp()"]')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      lockDatabase();
    } else {
      return false;
    }
    return true;
  }

  function handleProductClick(event) {
    const updateAction = event.target?.closest?.('[data-update-action]');
    if (updateAction) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.isTrusted && ['allow-once', 'install'].includes(updateAction.dataset.updateAction)) return;
      handleProductUpdate(updateAction);
      return;
    }
    const contact = event.target?.closest?.('[data-pdm-contact]');
    if (contact) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.isTrusted) requestContactSupport(contact);
      return;
    }
    const closeSegment = event.target?.closest?.('#tray-close-segment');
    if (closeSegment) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (closeSegment.dataset.pdmM4Disabled !== 'true') {
        requestProductCloseBehavior();
      }
      return;
    }
    const languageSegment = event.target?.closest?.('#lang-segment');
    if (languageSegment) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (languageSegment.dataset.pdmM4Disabled !== 'true') {
        requestProductLanguage();
      }
      return;
    }
    const defaultViewSegment = event.target?.closest?.('#view-default-segment');
    if (defaultViewSegment) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (defaultViewSegment.dataset.pdmM4Disabled !== 'true') requestProductDefaultView();
      return;
    }
    const clipboardSegment = event.target?.closest?.('#clip-clear-segment');
    if (clipboardSegment) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (clipboardSegment.dataset.pdmM4Disabled !== 'true') requestProductClipboardPolicy();
      return;
    }
    const target = event.target?.closest?.(
      'button,[data-pdm-onclick]',
    );
    if (!target) return;
    if (target.dataset.pdmM4Disabled === 'true') {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (handleBackupClick(event, target)) return;
    if (handleToolbarClick(event, target)) return;
    if (handleConnectionClick(event, target)) return;
    if (handleNavigationClick(event, target)) return;
    if (handleRecordClick(event, target)) return;
    if (handleDialogClick(event, target)) return;
    if (handleGeneratorOrLockClick(event, target)) return;
  }

  function handleProductKeydown(event) {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' && event.target?.matches?.('[data-update-days]')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      saveProductUpdateInterval(event.target);
      return;
    }
    if (runtime.hotkeyRecording) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.key === 'Escape') {
        resetHotkeyRecordingVisual();
        refreshControls();
        return;
      }
      if (['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) {
        return;
      }
      const hotkey = canonicalHotkeyFromEvent(event);
      if (!hotkey) {
        showErrorToast('HOTKEY_INVALID');
        return;
      }
      requestQuickbarHotkey(hotkey);
      return;
    }
    if (
      runtime.state === 'UNLOCKED' &&
      runtime.settings?.quickbarEnabled &&
      runtime.settings.quickbarRegistration === 'REGISTERED' &&
      eventMatchesQuickbarHotkey(event)
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      requestQuickbarOpen();
      return;
    }
    if (
      event.target?.id === 'tray-close-segment' &&
      (event.key === 'Enter' || event.key === ' ')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.target.dataset.pdmM4Disabled !== 'true') {
        requestProductCloseBehavior();
      }
      return;
    }
    if (
      event.target?.id === 'lang-segment' &&
      (event.key === 'Enter' || event.key === ' ')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.target.dataset.pdmM4Disabled !== 'true') {
        requestProductLanguage();
      }
      return;
    }
    if (
      event.target?.id === 'view-default-segment' &&
      (event.key === 'Enter' || event.key === ' ')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.target.dataset.pdmM4Disabled !== 'true') requestProductDefaultView();
      return;
    }
    if (
      event.target?.id === 'clip-clear-segment' &&
      (event.key === 'Enter' || event.key === ' ')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.target.dataset.pdmM4Disabled !== 'true') requestProductClipboardPolicy();
      return;
    }
    if (activeChangeKeyModal()) {
      if (runtime.pendingChangeKey && event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (
        event.key === 'Enter' &&
        event.target instanceof HTMLInputElement &&
        ['kf-current', 'kf-new', 'kf-confirm'].includes(event.target.id)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        submitChangeKey();
        return;
      }
    }
    const disabled = event.target?.closest?.(
      '[data-pdm-m4-disabled="true"]',
    );
    if (
      disabled &&
      (event.key === 'Enter' || event.key === ' ')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (
      event.key === 'Enter' &&
      event.target &&
      (
        event.target.id === 'db-password' ||
        event.target.id === 'db-path'
      )
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openSelectedDatabase();
      return;
    }
    const lock = event.target.closest?.(
      '[data-pdm-onclick="lockApp()"]',
    );
    if (
      lock &&
      (event.key === 'Enter' || event.key === ' ')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      lockDatabase();
    }
  }

  function bindEvents() {
    assignStaticFocusKeys();
    bindSettingsSwitches();
    bindSettingsInputs();
    bindDatabaseInputs();
    bindSearchAndViews();
    document.addEventListener('mousedown', (event) => {
      suppressBlockedRecordSaveMultiClick(event);
    }, true);
    document.addEventListener('dblclick', (event) => {
      suppressBlockedRecordSaveMultiClick(event);
    }, true);
    bindSortActions();
    document.addEventListener('click', handleProductClick, true);
    bindFieldEvents();
    document.addEventListener('keydown', handleProductKeydown, true);
  }

  return {
    bindEvents,
  };
};
