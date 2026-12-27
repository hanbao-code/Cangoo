'use strict';

// 将设置应用到当前页面，切换语言时同步动态文案和可访问名称。
const createProductSettingsView = ({
  byId, runtime, fixedText, setStatusConnected, setStatusDisconnected, renderClipboardState,
  errorText, updateDetailSubtitle, formatRelativeTime, updateEditTotpUi, updateEditRecoveryUi,
  onRequestProgress, renderM4Health, renderStrengthReport, setSharedCanvasLanguage,
  syncRecentTimeRefresh, syncProductGlobalSearch, renderM4Vault, renderM4Notes,
  clearStrengthSurface, syncGeneratorLength, showGeneratorConfigError,
}) => {
  function setProductTopbarTitle() {
    const title = byId('topbar-title');
    if (!title) return;
    const view = String(state.currentNav || 'vault');
    const key = (
      runtime.state !== 'UNLOCKED' && view === 'vault'
        ? 'topbar.title.connect'
        : `topbar.title.${view}`
    );
    title.dataset.i18n = key;
    title.textContent = t(key);
  }

  function setProductCurrentDatabaseInfo() {
    const info = document.querySelector('#page-settings .db-info');
    if (!info) return;
    let notice = byId('upgrade-backup-notice');
    if (runtime.state === 'UNLOCKED' && runtime.upgradeBackupName) {
      if (!notice) {
        notice = document.createElement('p');
        notice.id = 'upgrade-backup-notice';
        notice.className = 'db-info recovery-backup-warning';
        info.after(notice);
      }
      notice.textContent = fixedText(
        `升级前的原样加密副本已保存在数据库同目录：${runtime.upgradeBackupName}。旧版程序请打开此副本。`,
        `An unchanged encrypted copy was saved beside the database before upgrade: ${runtime.upgradeBackupName}. Open this copy with the older app.`,
      );
    } else {
      notice?.remove();
    }
    if (runtime.state === 'UNLOCKED' && runtime.databaseLabel) {
      info.removeAttribute('data-i18n');
      info.textContent = (
        `${runtime.databaseLabel} · ${runtime.vaultTotal} `
        + t('settings.db.current.records')
      );
      return;
    }
    info.dataset.i18n = 'settings.db.current.disconnected';
    info.textContent = t('settings.db.current.disconnected');
  }

  function refreshSettingsFailureToasts() {
    document.querySelectorAll('[data-pdm-settings-error]').forEach(
      (toast) => {
        const text = toast.querySelector('span:last-child');
        if (text) {
          text.textContent = settingsFailureText(
            toast.dataset.pdmSettingsError,
          );
        }
      },
    );
  }

  function refreshProductLocalizedContent() {
    if (runtime.state === 'UNLOCKED') {
      setStatusConnected(runtime.databaseLabel);
    } else {
      setStatusDisconnected();
    }
    setProductTopbarTitle();
    setProductCurrentDatabaseInfo();
    renderClipboardState();
    refreshSettingsFailureToasts();
    document.querySelectorAll('[data-pdm-error-code]').forEach((element) => {
      element.textContent = errorText(element.dataset.pdmErrorCode);
    });
    document.querySelectorAll('[data-pdm-i18n-key]').forEach((element) => {
      element.textContent = t(element.dataset.pdmI18nKey);
    });
    document.querySelectorAll('[data-pdm-i18n-prefix-key]').forEach(
      (element) => {
        element.textContent = (
          (element.dataset.pdmI18nPrefixKey
            ? t(element.dataset.pdmI18nPrefixKey)
            : '') +
          String(element.pdmI18nLabel || '') +
          (element.dataset.pdmI18nSuffixKey
            ? t(element.dataset.pdmI18nSuffixKey)
            : '')
        );
      },
    );
    document.querySelectorAll('[data-pdm-duplicate-group]').forEach(
      (tag) => {
        tag.textContent = (
          t('vault.dup.tag') + tag.dataset.pdmDuplicateGroup
        );
      },
    );
    document.querySelectorAll('[data-pdm-similar-group]').forEach((tag) => {
      tag.textContent = (
        t('vault.similar.tag') + tag.dataset.pdmSimilarGroup
      );
    });
    document.querySelectorAll('[data-pdm-detail-subtitle="true"]').forEach(
      (subtitle) => {
        updateDetailSubtitle(subtitle, subtitle.dataset.strength);
      },
    );
    document.querySelectorAll('[data-pdm-updated-date]').forEach((label) => {
      label.textContent = (
        `${t('vault.detail.updated')} ${label.dataset.pdmUpdatedDate}`
      );
    });
    document.querySelectorAll('[data-pdm-pager-total]').forEach((label) => {
      const total = label.dataset.pdmPagerTotal;
      label.textContent = fixedText(`共 ${total} 条`, `${total} records`);
    });
    document.querySelectorAll('[data-pdm-pager-direction]').forEach(
      (button) => {
        button.textContent = (
          button.dataset.pdmPagerDirection === 'previous'
            ? fixedText('上一页', 'Previous')
            : fixedText('下一页', 'Next')
        );
      },
    );
    document.querySelectorAll('[data-pdm-fixed-zh]').forEach((label) => {
      label.textContent = fixedText(
        label.dataset.pdmFixedZh || '',
        label.dataset.pdmFixedEn || '',
      );
    });
    document.querySelectorAll('[data-pdm-relative-time]').forEach((label) => {
      label.textContent = formatRelativeTime(
        Number(label.dataset.pdmRelativeTime),
      );
    });
    document.querySelectorAll('[data-pdm-recent-action]').forEach((button) => {
      const name = button.dataset.pdmRecentName || '';
      if (button.dataset.pdmRecentAction === 'remove') {
        button.textContent = fixedText('移除', 'Remove');
        button.setAttribute('aria-label', fixedText(
          `从最近列表移除：${name}`,
          `Remove from recent list: ${name}`,
        ));
      } else {
        button.setAttribute('aria-label', fixedText(
          `选择最近数据库：${name}`,
          `Select recent database: ${name}`,
        ));
      }
    });
    syncOpenModalAccessibility();
    if (runtime.editModalActive) {
      updateEditTotpUi();
      updateEditRecoveryUi();
    }
    if (runtime.changeKeyModalActive) {
      checkDbPasswordMatch();
      if (runtime.changeKeyProgressPhase && runtime.pendingChangeKey) {
        onRequestProgress(
          runtime.pageEpoch,
          runtime.sessionEpoch,
          runtime.pendingChangeKey,
          runtime.changeKeyProgressPhase,
          0,
          0,
        );
      }
    }
    refreshCloseBehaviorAccessibility();
    document.querySelectorAll('.note-textarea').forEach((textarea) => {
      if (textarea.id) {
        updateLongTextHint(textarea, `${textarea.id.replace('content', 'scroll-hint')}`);
      }
    });
    const noteContent = byId('nf-content');
    if (noteContent instanceof HTMLTextAreaElement) {
      updateLongTextHint(noteContent, 'nf-content-scroll-hint');
    }
    if (runtime.state === 'UNLOCKED' && state.currentNav === 'security') {
      renderM4Health();
    }
    if (runtime.strengthReport) {
      renderStrengthReport(runtime.strengthReport);
    }
  }

  function projectProductLanguage(language) {
    const lang = language === 'EN' ? 'en' : 'zh';
    runtime.language = language;
    setSharedCanvasLanguage(lang, {skipDynamicRender: true});
    refreshProductLocalizedContent();
    syncRecentTimeRefresh();
    syncProductGlobalSearch();
    if (runtime.state === 'UNLOCKED' && state.currentNav === 'vault') renderM4Vault();
    if (runtime.state === 'UNLOCKED' && state.currentNav === 'notes') renderM4Notes();
    if (runtime.pendingStrength) clearStrengthSurface(false, true);
    if (runtime.settings) projectQuickbarSettings(runtime.settings);
  }

  function projectProductTheme(theme, effectiveTheme) {
    const root = document.documentElement;
    const atomicThemeProjection = root.classList.contains(
      'pdm-native-qt-titlebar',
    );
    if (atomicThemeProjection) root.classList.add('pdm-theme-switching');
    runtime.themePreference = theme;
    runtime.effectiveTheme = effectiveTheme;
    state.theme = theme.toLowerCase();
    document.querySelectorAll('#theme-segment button').forEach((button) => {
      button.classList.toggle(
        'active',
        String(button.dataset.pdmTheme || '').toUpperCase() === theme,
      );
    });
    syncThemeAccessibility();
    const isDark = effectiveTheme === 'DARK';
    root.classList.toggle('light', !isDark);
    const shortcut = byId('theme-btn');
    if (shortcut) shortcut.innerHTML = svgIcon(isDark ? 'moon' : 'sun', 16);
    if (atomicThemeProjection) {
      void root.offsetWidth;
      root.classList.remove('pdm-theme-switching');
    }
  }

  function projectUiFontScale(scale) {
    if (!['90', '100', '110', '125'].includes(scale)) return false;
    runtime.uiFontScale = scale;
    const root = document.documentElement;
    root.dataset.pdmUiFontScale = scale;
    root.style.setProperty('--pdm-ui-font-scale', String(Number(scale) / 100));
    document.querySelectorAll('#ui-font-scale-segment button').forEach(
      (button) => {
        const active = button.dataset.pdmUiFontScale === scale;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
      },
    );
    syncBinarySegmentAccessibility(byId('ui-font-scale-segment'));
    return true;
  }

  function refreshCloseBehaviorAccessibility() {
    const segment = byId('tray-close-segment');
    if (!segment || !runtime.settings) return;
    const isTray = runtime.settings.closeBehavior === 'TO_TRAY';
    const label = t(
      isTray
        ? 'settings.tray.close.minimize'
        : 'settings.tray.close.exit',
    );
    segment.title = fixedText(
      `点击切换（当前：${label}）`,
      `Toggle option (current: ${label})`,
    );
    segment.setAttribute(
      'aria-label',
      fixedText(
        `切换选项，当前：${label}`,
        `Toggle option. Current: ${label}`,
      ),
    );
  }

  function projectCloseBehavior(behavior) {
    const segment = byId('tray-close-segment');
    if (!segment) return;
    segment.dataset.pdmCloseBehavior = behavior;
    segment.querySelectorAll('button').forEach((button, index) => {
      button.classList.toggle(
        'active',
        index === (behavior === 'TO_TRAY' ? 0 : 1),
      );
    });
    refreshCloseBehaviorAccessibility();
  }

  function projectAutoLockPolicy(enabled, minutes) {
    state.autoLock.enabled = enabled;
    state.autoLock.timeout = minutes;
    const toggle = byId('autolock-toggle');
    const slider = byId('autolock-slider');
    const number = byId('autolock-num');
    const thresholdRow = slider?.closest('.setting-row');
    toggle?.classList.toggle('on', enabled);
    toggle?.setAttribute('aria-checked', enabled ? 'true' : 'false');
    if (slider) slider.value = String(minutes);
    if (number) number.value = String(minutes);
    thresholdRow?.classList.toggle('is-disabled', !enabled);
  }

  function projectStartupAutofill(enabled) {
    const toggle = byId('autofill-toggle');
    toggle?.classList.toggle('on', enabled);
    toggle?.setAttribute('aria-checked', enabled ? 'true' : 'false');
  }

  function projectDefaultView(view) {
    document.querySelectorAll('#view-default-segment button').forEach(
      (button, index) => {
        button.classList.toggle('active', index === (view === 'LIST' ? 0 : 1));
      },
    );
    syncBinarySegmentAccessibility(byId('view-default-segment'));
  }

  function projectSidebarText(enabled) {
    document.documentElement.classList.toggle('pdm-sidebar-text-hidden', !enabled);
    const toggle = byId('sidebar-text-toggle');
    toggle?.classList.toggle('on', enabled);
    toggle?.setAttribute('aria-checked', enabled ? 'true' : 'false');
  }

  function projectClipboardPolicy(mode, seconds) {
    document.querySelectorAll('#clip-clear-segment button').forEach(
      (button, index) => {
        button.classList.toggle('active', index === (mode === 'COUNTDOWN' ? 0 : 1));
      },
    );
    const slider = byId('clip-slider');
    const number = byId('clip-num');
    if (slider) slider.value = String(seconds);
    if (number) number.value = String(seconds);
    byId('setting-clip-duration')?.classList.toggle('is-disabled', mode !== 'COUNTDOWN');
    syncBinarySegmentAccessibility(byId('clip-clear-segment'));
  }

  function projectStaleThreshold(days) {
    const slider = byId('stale-slider');
    const number = byId('stale-num');
    if (slider) slider.value = String(days);
    if (number) number.value = String(days);
  }

  function projectQuickbarSettings(settings) {
    const toggle = byId('quickbar-toggle');
    const timeoutSlider = byId('quickbar-timeout-slider');
    const timeoutNumber = byId('quickbar-timeout-num');
    const timeoutLabel = byId('quickbar-autohide-label');
    const display = byId('quickbar-hotkey-display');
    const row = byId('quickbar-hotkey-row');
    const topbar = byId('topbar-quickbar-btn');
    state.quickBarHotkey = settings.quickbarHotkey;
    toggle?.classList.toggle('on', settings.quickbarEnabled);
    toggle?.setAttribute(
      'aria-checked',
      settings.quickbarEnabled ? 'true' : 'false',
    );
    toggle?.setAttribute(
      'data-pdm-quickbar-registration',
      settings.quickbarRegistration,
    );
    if (timeoutSlider) {
      timeoutSlider.value = String(settings.quickbarIdleSeconds);
    }
    if (timeoutNumber) {
      timeoutNumber.value = String(settings.quickbarIdleSeconds);
    }
    if (timeoutLabel) {
      timeoutLabel.textContent = fixedText(
        `${settings.quickbarIdleSeconds} 秒无操作自动隐藏`,
        `Auto-hide after ${settings.quickbarIdleSeconds}s of inactivity`,
      );
    }
    if (row) row.dataset.pdmQuickbarRegistration = settings.quickbarRegistration;
    if (display && !runtime.hotkeyRecording) {
      display.textContent = formatHotkeyDisplay(settings.quickbarHotkey);
    }
    if (topbar) {
      topbar.title = (
        !settings.quickbarEnabled
          ? fixedText('Quick Bar 已禁用', 'Quick Bar is disabled')
          : settings.quickbarRegistration === 'UNAVAILABLE'
            ? fixedText(
              '快捷键不可用，仍可点击打开；请在设置中修改',
              'Shortcut unavailable; you can still click to open. Change it in Settings',
            )
            : t('topbar.button.quickbar').replace(
              '{key}',
              formatHotkeyDisplay(settings.quickbarHotkey),
            )
      );
      topbar.dataset.pdmQuickbarRegistration = settings.quickbarRegistration;
    }
  }

  function projectVaultSort(sortMode) {
    if (!['UPDATED', 'NAME', 'STRENGTH'].includes(sortMode)) return;
    runtime.vaultSort = sortMode;
    state.sortMode = sortMode.toLowerCase();
    const option = document.querySelector(
      `#sort-menu .sort-option[data-value="${sortMode.toLowerCase()}"]`,
    );
    document.querySelectorAll('#sort-menu .sort-option').forEach((item) => {
      item.classList.toggle('active', item === option);
      item.setAttribute('aria-selected', String(item === option));
    });
    const label = byId('sort-trigger-label');
    const text = option?.querySelector('span');
    if (label && text) {
      label.textContent = text.textContent || '';
      label.dataset.i18n = text.dataset.i18n || '';
    }
    syncSortDropdownAccessibility('sort-dropdown');
  }

  function projectNoteSort(sortMode) {
    if (!['UPDATED', 'NAME'].includes(sortMode)) return;
    runtime.noteSort = sortMode;
    state.noteSort = sortMode;
    const option = document.querySelector(
      `#note-sort-menu [data-pdm-note-sort="${sortMode}"]`,
    );
    document.querySelectorAll('#note-sort-menu .sort-option').forEach((item) => {
      item.classList.toggle('active', item === option);
      item.setAttribute('aria-selected', String(item === option));
    });
    const label = byId('note-sort-trigger-label');
    const text = option?.querySelector('span');
    if (label && text) {
      label.textContent = text.textContent || '';
      label.dataset.i18n = text.dataset.i18n || '';
    }
    syncSortDropdownAccessibility('note-sort-dropdown');
  }

  function generatorPolicyKey(policy) {
    return JSON.stringify(policy);
  }

  function projectGeneratorPolicy(policy) {
    syncGeneratorLength(policy.length);
    runtime.generatorLastValidLength = policy.length;
    for (const [key, field] of [
      ['lower', 'useLower'],
      ['upper', 'useUpper'],
      ['digit', 'useDigits'],
      ['symbol', 'useSymbols'],
    ]) {
      state.genCharset[key] = policy[field];
      const item = document.querySelector(`.check-item[data-charset="${key}"]`);
      if (item) syncCharsetButton(item, policy[field]);
    }
    state.genAvoidAmbiguous = policy.avoidAmbiguous;
    const avoid = byId('gen-avoid');
    if (avoid instanceof HTMLInputElement) avoid.checked = policy.avoidAmbiguous;
    const avoidItem = byId('gen-avoid-item');
    avoidItem?.classList.toggle('checked', policy.avoidAmbiguous);
    const avoidMark = avoidItem?.querySelector('.check-box');
    if (avoidMark) avoidMark.textContent = policy.avoidAmbiguous ? '✓' : '';
    showGeneratorConfigError('');
  }

  function settingsFailureText(code) {
    if (code === 'REQUEST_BUSY') return errorText(code);
    if (
      code === 'HOTKEY_INVALID' ||
      code === 'HOTKEY_REGISTER_FAILED'
    ) {
      return errorText(code);
    }
    if (code === 'STALE_PAGE' || code === 'INVALID_ARGUMENT') {
      return errorText(code);
    }
    return fixedText(
      '设置未保存，请重试；若重复失败，请重启应用确认设置。',
      'The setting was not saved. Try again; if it keeps failing, restart the app to confirm the setting.',
    );
  }

  return {
    setProductTopbarTitle, setProductCurrentDatabaseInfo, projectProductLanguage,
    projectProductTheme, projectUiFontScale, projectCloseBehavior, projectAutoLockPolicy,
    projectStartupAutofill, projectDefaultView, projectSidebarText, projectClipboardPolicy,
    projectStaleThreshold, projectQuickbarSettings, projectVaultSort, projectNoteSort,
    generatorPolicyKey, projectGeneratorPolicy, settingsFailureText,
  };
};
