'use strict';

// 设置请求与版本回执。收到对应结果和同版本投影后才结束等待。
const createProductSettings = ({
  hasExactKeys, isRevision, projectUiFontScale, runtime, projectVaultSort, projectGeneratorPolicy,
  projectStartupAutofill, projectDefaultView, projectSidebarText, projectClipboardPolicy, byId,
  projectAutoLockPolicy, projectQuickbarSettings, generatorPolicyKey, invalidateHealthRequests,
  requestHealthSummary, resetVaultPagePosition, queueVaultReload, projectProductLanguage,
  projectProductTheme, projectCloseBehavior, projectStaleThreshold, refreshControls,
  settingsFailureText, requestId, showI18nToast, noteWritePending, noteDraftDirty,
  showUnsavedNoteWarning, projectNoteSort, resetNotePagePosition, requestNotePage, requestHealth,
  failGeneratorDefaults, generatorPolicy, submitGeneratorDefaults, requestGeneratedPassword,
  showErrorToast, fixedText, showFixedToast,
}) => {
  const local = {
    pendingThemeChanged: false,
    pendingThemeRevision: '',
    pendingThemeSettings: null,
    pendingLanguageRevision: '',
    pendingLanguageSettings: null,
    pendingUiFontScaleRevision: '',
    pendingUiFontScaleSettings: null,
    pendingStartupAutofillValue: false,
    pendingStartupAutofillRevision: '',
    pendingStartupAutofillSettings: null,
    pendingDefaultViewValue: '',
    pendingDefaultViewRevision: '',
    pendingDefaultViewSettings: null,
    pendingSidebarTextValue: false,
    pendingSidebarTextRevision: '',
    pendingSidebarTextSettings: null,
    pendingClipboardMode: '',
    pendingClipboardSeconds: 30,
    pendingClipboardRevision: '',
    pendingClipboardSettings: null,
    pendingSortValue: '',
    pendingSortRevision: '',
    pendingSortSettings: null,
    pendingCloseRevision: '',
    pendingCloseSettings: null,
    pendingAutoLockRevision: '',
    pendingAutoLockSettings: null,
    pendingGeneratorRevision: '',
    pendingGeneratorSettings: null,
    pendingQuickbarEnabledRevision: '',
    pendingQuickbarEnabledSettings: null,
    pendingQuickbarHotkeyRevision: '',
    pendingQuickbarHotkeySettings: null,
    pendingQuickbarHotkeyWarning: 'NONE',
    projectedSettingsSignals: [],
  };

  const SETTINGS_KEYS = [
    'autoLockEnabled',
    'autoLockMinutes',
    'clipboardMode',
    'clipboardSeconds',
    'closeBehavior',
    'defaultView',
    'effectiveTheme',
    'generator',
    'language',
    'quickbarEnabled',
    'quickbarHotkey',
    'quickbarIdleSeconds',
    'quickbarRegistration',
    'sidebarText',
    'sortMode',
    'staleDays',
    'startupAutofill',
    'theme',
    'uiFontScale',
  ];

  const GENERATOR_KEYS = [
    'avoidAmbiguous',
    'length',
    'useDigits',
    'useLower',
    'useSymbols',
    'useUpper',
  ];

  function normalizeSettingsSnapshot(value) {
    if (!hasExactKeys(value, SETTINGS_KEYS)) return null;
    const generator = value.generator;
    if (
      !hasExactKeys(generator, GENERATOR_KEYS) ||
      !Number.isSafeInteger(generator.length) ||
      generator.length < 1 ||
      generator.length > 1024 ||
      typeof generator.useLower !== 'boolean' ||
      typeof generator.useUpper !== 'boolean' ||
      typeof generator.useDigits !== 'boolean' ||
      typeof generator.useSymbols !== 'boolean' ||
      typeof generator.avoidAmbiguous !== 'boolean' ||
      !['LIGHT', 'DARK', 'AUTO'].includes(value.theme) ||
      !['LIGHT', 'DARK'].includes(value.effectiveTheme) ||
      (
        value.theme !== 'AUTO' &&
        value.theme !== value.effectiveTheme
      ) ||
      !['ZH', 'EN'].includes(value.language) ||
      !['90', '100', '110', '125'].includes(value.uiFontScale) ||
      typeof value.startupAutofill !== 'boolean' ||
      !['LIST', 'SPLIT'].includes(value.defaultView) ||
      typeof value.sidebarText !== 'boolean' ||
      !['UPDATED', 'NAME', 'STRENGTH'].includes(value.sortMode) ||
      !['COUNTDOWN', 'MANUAL'].includes(value.clipboardMode) ||
      !Number.isSafeInteger(value.clipboardSeconds) ||
      value.clipboardSeconds < 5 ||
      value.clipboardSeconds > 60 ||
      !['TO_TRAY', 'EXIT'].includes(value.closeBehavior) ||
      typeof value.quickbarEnabled !== 'boolean' ||
      !Number.isSafeInteger(value.quickbarIdleSeconds) ||
      value.quickbarIdleSeconds < 10 ||
      value.quickbarIdleSeconds > 600 ||
      typeof value.quickbarHotkey !== 'string' ||
      value.quickbarHotkey.length < 3 ||
      value.quickbarHotkey.length > 64 ||
      !/^[A-Za-z0-9+`=\[\]\\;',.\/ -]+$/.test(value.quickbarHotkey) ||
      !['DISABLED', 'REGISTERED', 'UNAVAILABLE'].includes(
        value.quickbarRegistration,
      ) ||
      !Number.isSafeInteger(value.staleDays) ||
      value.staleDays < 30 ||
      value.staleDays > 365 ||
      typeof value.autoLockEnabled !== 'boolean' ||
      !Number.isSafeInteger(value.autoLockMinutes) ||
      value.autoLockMinutes < 1 ||
      value.autoLockMinutes > 60
    ) {
      return null;
    }
    return Object.freeze({
      theme: value.theme,
      effectiveTheme: value.effectiveTheme,
      language: value.language,
      uiFontScale: value.uiFontScale,
      startupAutofill: value.startupAutofill,
      defaultView: value.defaultView,
      sidebarText: value.sidebarText,
      sortMode: value.sortMode,
      clipboardMode: value.clipboardMode,
      clipboardSeconds: value.clipboardSeconds,
      closeBehavior: value.closeBehavior,
      quickbarEnabled: value.quickbarEnabled,
      quickbarIdleSeconds: value.quickbarIdleSeconds,
      quickbarHotkey: value.quickbarHotkey,
      quickbarRegistration: value.quickbarRegistration,
      staleDays: value.staleDays,
      autoLockEnabled: value.autoLockEnabled,
      autoLockMinutes: value.autoLockMinutes,
      generator: Object.freeze({
        length: generator.length,
        useLower: generator.useLower,
        useUpper: generator.useUpper,
        useDigits: generator.useDigits,
        useSymbols: generator.useSymbols,
        avoidAmbiguous: generator.avoidAmbiguous,
      }),
    });
  }

  function normalizeSettingsResult(value) {
    if (
      !hasExactKeys(value, ['settings', 'settingsRevision']) ||
      !isRevision(value.settingsRevision)
    ) {
      return null;
    }
    const settings = normalizeSettingsSnapshot(value.settings);
    if (!settings) return null;
    return Object.freeze({
      settingsRevision: value.settingsRevision,
      settings,
    });
  }

  function normalizeHotkeySettingsResult(value) {
    if (
      !hasExactKeys(value, ['settings', 'settingsRevision', 'warning']) ||
      !['NONE', 'KNOWN_CONFLICT'].includes(value.warning)
    ) {
      return null;
    }
    const normalized = normalizeSettingsResult({
      settingsRevision: value.settingsRevision,
      settings: value.settings,
    });
    if (!normalized) return null;
    return Object.freeze({...normalized, warning: value.warning});
  }

  function projectBootstrapSettings(settings) {
    projectUiFontScale(settings.uiFontScale);
    runtime.vaultView = settings.defaultView;
    projectVaultSort(settings.sortMode);
    runtime.clipboardMode = settings.clipboardMode;
    state.viewMode = settings.defaultView.toLowerCase();
    state.autoLock.enabled = settings.autoLockEnabled;
    state.autoLock.timeout = settings.autoLockMinutes;
    runtime.generatorCommittedPolicy = settings.generator;
    runtime.generatorDraftDirty = false;
    projectGeneratorPolicy(settings.generator);
    projectStartupAutofill(settings.startupAutofill);
    projectDefaultView(settings.defaultView);
    projectSidebarText(settings.sidebarText);
    projectClipboardPolicy(settings.clipboardMode, settings.clipboardSeconds);
    const staleSlider = byId('stale-slider');
    const staleNumber = byId('stale-num');
    const autoLockSlider = byId('autolock-slider');
    const autoLockNumber = byId('autolock-num');
    if (staleSlider) staleSlider.value = String(settings.staleDays);
    if (staleNumber) staleNumber.value = String(settings.staleDays);
    if (autoLockSlider) {
      autoLockSlider.value = String(settings.autoLockMinutes);
    }
    if (autoLockNumber) {
      autoLockNumber.value = String(settings.autoLockMinutes);
    }
    projectAutoLockPolicy(
      settings.autoLockEnabled,
      settings.autoLockMinutes,
    );
    projectQuickbarSettings(settings);
  }

  function applySettingsProjection(settingsRevision, settings, source) {
    if (
      source !== 'BOOTSTRAP' &&
      settingsRevision === runtime.settingsRevision &&
      runtime.settings &&
      JSON.stringify(settings) === JSON.stringify(runtime.settings)
    ) {
      runtime.settingsProjectionSource = `${source}_NOOP`;
      return false;
    }
    const languageChanged = settings.language !== runtime.language;
    const uiFontScaleChanged = settings.uiFontScale !== runtime.uiFontScale;
    const startupAutofillChanged = !runtime.settings || (
      settings.startupAutofill !== runtime.settings.startupAutofill
    );
    const defaultViewChanged = !runtime.settings || (
      settings.defaultView !== runtime.settings.defaultView
    );
    const sidebarTextChanged = !runtime.settings || (
      settings.sidebarText !== runtime.settings.sidebarText
    );
    const clipboardPolicyChanged = !runtime.settings || (
      settings.clipboardMode !== runtime.settings.clipboardMode ||
      settings.clipboardSeconds !== runtime.settings.clipboardSeconds
    );
    const themeChanged = (
      settings.theme !== runtime.themePreference ||
      settings.effectiveTheme !== runtime.effectiveTheme
    );
    const closeBehaviorChanged = (
      !runtime.settings ||
      settings.closeBehavior !== runtime.settings.closeBehavior
    );
    const sortChanged = !runtime.settings || (
      settings.sortMode !== runtime.settings.sortMode
    );
    const autoLockChanged = (
      !runtime.settings ||
      settings.autoLockEnabled !== runtime.settings.autoLockEnabled ||
      settings.autoLockMinutes !== runtime.settings.autoLockMinutes
    );
    const staleDaysChanged = !runtime.settings || settings.staleDays !== runtime.settings.staleDays;
    const quickbarChanged = (
      !runtime.settings ||
      settings.quickbarEnabled !== runtime.settings.quickbarEnabled ||
      settings.quickbarIdleSeconds !== runtime.settings.quickbarIdleSeconds ||
      settings.quickbarHotkey !== runtime.settings.quickbarHotkey ||
      settings.quickbarRegistration !== runtime.settings.quickbarRegistration
    );
    const generatorChanged = (
      !runtime.settings ||
      generatorPolicyKey(settings.generator) !==
        generatorPolicyKey(runtime.settings.generator)
    );
    runtime.settingsRevision = settingsRevision;
    runtime.settings = settings;
    if (source === 'BOOTSTRAP') projectBootstrapSettings(settings);
    if (
      source !== 'BOOTSTRAP' &&
      generatorChanged &&
      !runtime.generatorDraftDirty &&
      !runtime.pendingGeneratorDefaults
    ) {
      runtime.generatorCommittedPolicy = settings.generator;
      projectGeneratorPolicy(settings.generator);
    }
    if (source !== 'BOOTSTRAP' && staleDaysChanged) {
      invalidateHealthRequests();
      if (runtime.state === 'UNLOCKED' && state.currentNav === 'security') {
        requestHealthSummary();
      }
    }
    if (
      source !== 'BOOTSTRAP' &&
      sortChanged &&
      !runtime.pendingSort
    ) {
      projectVaultSort(settings.sortMode);
      resetVaultPagePosition();
      if (runtime.state === 'UNLOCKED') queueVaultReload();
    }
    if (source === 'BOOTSTRAP' || languageChanged) {
      projectProductLanguage(settings.language);
    }
    if (source !== 'BOOTSTRAP' && uiFontScaleChanged) {
      projectUiFontScale(settings.uiFontScale);
    }
    if (source === 'BOOTSTRAP' || (
      startupAutofillChanged && !runtime.pendingStartupAutofill
    )) projectStartupAutofill(settings.startupAutofill);
    if (source === 'BOOTSTRAP' || (
      defaultViewChanged && !runtime.pendingDefaultView
    )) projectDefaultView(settings.defaultView);
    if (source === 'BOOTSTRAP' || (
      sidebarTextChanged && !runtime.pendingSidebarText
    )) projectSidebarText(settings.sidebarText);
    if (source === 'BOOTSTRAP' || (
      clipboardPolicyChanged && !runtime.pendingClipboardPolicy
    )) projectClipboardPolicy(settings.clipboardMode, settings.clipboardSeconds);
    if (source === 'BOOTSTRAP' || themeChanged) {
      projectProductTheme(settings.theme, settings.effectiveTheme);
    }
    if (
      source === 'BOOTSTRAP' ||
      (closeBehaviorChanged && !runtime.pendingClose)
    ) {
      projectCloseBehavior(settings.closeBehavior);
    }
    if (
      source === 'BOOTSTRAP' ||
      (autoLockChanged && !runtime.pendingAutoLock)
    ) {
      projectAutoLockPolicy(
        settings.autoLockEnabled,
        settings.autoLockMinutes,
      );
    }
    if (source === 'BOOTSTRAP' || (staleDaysChanged && !runtime.pendingStaleThreshold)) {
      projectStaleThreshold(settings.staleDays);
    }
    if (
      source === 'BOOTSTRAP' ||
      (
        (quickbarChanged || languageChanged) &&
        !runtime.pendingQuickbarEnabled &&
        !runtime.pendingQuickbarHotkey
      )
    ) {
      projectQuickbarSettings(settings);
    }
    runtime.settingsProjectionSource = source;
    runtime.settingsProjectionCount += 1;
    refreshControls();
    return true;
  }

  function settingsCommitKey(settingsRevision, settings) {
    const {
      effectiveTheme: _nativeEffectiveTheme,
      ...committedSettings
    } = settings;
    return `${settingsRevision}:${JSON.stringify(committedSettings)}`;
  }

  function rememberSettingsSignal(settingsRevision, settings) {
    const key = settingsCommitKey(settingsRevision, settings);
    if (!local.projectedSettingsSignals.includes(key)) {
      local.projectedSettingsSignals.push(key);
      if (local.projectedSettingsSignals.length > 32) {
        local.projectedSettingsSignals.splice(
          0,
          local.projectedSettingsSignals.length - 32,
        );
      }
    }
  }

  function hasProjectedSettingsSignal(settingsRevision, settings) {
    return local.projectedSettingsSignals.includes(
      settingsCommitKey(settingsRevision, settings),
    );
  }

  function showSettingsFailure(code) {
    showToast(settingsFailureText(code), 'error');
    const toast = byId('toast-container')?.lastElementChild;
    if (toast) toast.dataset.pdmSettingsError = String(code || 'INTERNAL_FAILURE');
  }

  function settingsResultMatches(
    settingsRevision,
    settings,
    expectedRevision,
    expectedSettings,
  ) {
    return (
      Boolean(expectedRevision) &&
      Boolean(expectedSettings) &&
      settingsCommitKey(settingsRevision, settings) ===
        settingsCommitKey(expectedRevision, expectedSettings)
    );
  }

  function settleProjectedSettingsWaiters(settingsRevision, settings) {
    if (
      runtime.pendingTheme &&
      settingsResultMatches(
        settingsRevision,
        settings,
        local.pendingThemeRevision,
        local.pendingThemeSettings,
      )
    ) {
      finishPendingThemeProjection();
    }
    if (
      runtime.pendingLanguage &&
      settingsResultMatches(
        settingsRevision,
        settings,
        local.pendingLanguageRevision,
        local.pendingLanguageSettings,
      )
    ) {
      finishPendingLanguageProjection();
    }
    if (
      runtime.pendingUiFontScale &&
      settingsResultMatches(
        settingsRevision,
        settings,
        local.pendingUiFontScaleRevision,
        local.pendingUiFontScaleSettings,
      )
    ) {
      finishPendingUiFontScaleProjection();
    }
    if (
      runtime.pendingStartupAutofill &&
      settingsResultMatches(settingsRevision, settings, local.pendingStartupAutofillRevision, local.pendingStartupAutofillSettings)
    ) finishPendingStartupAutofillProjection();
    if (
      runtime.pendingDefaultView &&
      settingsResultMatches(settingsRevision, settings, local.pendingDefaultViewRevision, local.pendingDefaultViewSettings)
    ) finishPendingDefaultViewProjection();
    if (
      runtime.pendingSidebarText &&
      settingsResultMatches(settingsRevision, settings, local.pendingSidebarTextRevision, local.pendingSidebarTextSettings)
    ) finishPendingSidebarTextProjection();
    if (
      runtime.pendingClipboardPolicy &&
      settingsResultMatches(settingsRevision, settings, local.pendingClipboardRevision, local.pendingClipboardSettings)
    ) finishPendingClipboardPolicyProjection();
    if (
      runtime.pendingSort &&
      settingsResultMatches(
        settingsRevision,
        settings,
        local.pendingSortRevision,
        local.pendingSortSettings,
      )
    ) {
      finishPendingSortProjection();
    }
    if (
      runtime.pendingClose &&
      settingsResultMatches(
        settingsRevision,
        settings,
        local.pendingCloseRevision,
        local.pendingCloseSettings,
      )
    ) {
      finishPendingCloseProjection();
    }
    if (
      runtime.pendingAutoLock &&
      settingsResultMatches(
        settingsRevision,
        settings,
        local.pendingAutoLockRevision,
        local.pendingAutoLockSettings,
      )
    ) {
      finishPendingAutoLockProjection();
    }
    if (
      runtime.pendingQuickbarEnabled &&
      settingsResultMatches(
        settingsRevision,
        settings,
        local.pendingQuickbarEnabledRevision,
        local.pendingQuickbarEnabledSettings,
      )
    ) {
      finishPendingQuickbarEnabledProjection();
    }
    if (
      runtime.pendingQuickbarHotkey &&
      settingsResultMatches(
        settingsRevision,
        settings,
        local.pendingQuickbarHotkeyRevision,
        local.pendingQuickbarHotkeySettings,
      )
    ) {
      finishPendingQuickbarHotkeyProjection();
    }
    if (
      runtime.pendingGeneratorDefaults &&
      settingsResultMatches(
        settingsRevision,
        settings,
        local.pendingGeneratorRevision,
        local.pendingGeneratorSettings,
      )
    ) {
      finishPendingGeneratorProjection();
    }
  }

  function onSettingsChanged(pageEpoch, settingsRevision, settingsValue) {
    if (pageEpoch !== runtime.pageEpoch) return;
    const normalized = normalizeSettingsResult({
      settingsRevision,
      settings: settingsValue,
    });
    if (!normalized) {
      showSettingsFailure('INTERNAL_FAILURE');
      return;
    }
    applySettingsProjection(
      normalized.settingsRevision,
      normalized.settings,
      'S02',
    );
    rememberSettingsSignal(
      normalized.settingsRevision,
      normalized.settings,
    );
    settleProjectedSettingsWaiters(
      normalized.settingsRevision,
      normalized.settings,
    );
  }

  function onSystemThemeChanged(pageEpoch, effectiveTheme) {
    if (
      pageEpoch !== runtime.pageEpoch ||
      !runtime.settings ||
      runtime.themePreference !== 'AUTO' ||
      !['LIGHT', 'DARK'].includes(effectiveTheme) ||
      effectiveTheme === runtime.effectiveTheme
    ) {
      return;
    }
    const settings = normalizeSettingsSnapshot({
      ...runtime.settings,
      effectiveTheme,
    });
    if (!settings) return;
    runtime.settings = settings;
    projectProductTheme('AUTO', effectiveTheme);
    runtime.settingsProjectionSource = 'S05';
    runtime.settingsProjectionCount += 1;
    runtime.systemThemeProjectionCount += 1;
    refreshControls();
  }

  function requestProductTheme(value) {
    const theme = String(value || '').toUpperCase();
    if (
      !['LIGHT', 'DARK', 'AUTO'].includes(theme) ||
      !runtime.bridge ||
      !runtime.ready ||
      runtime.pageEpoch <= 0 ||
      runtime.pendingTheme ||
      theme === runtime.themePreference
    ) {
      return;
    }
    const id = requestId();
    runtime.pendingTheme = id;
    runtime.pendingThemeValue = theme;
    local.pendingThemeChanged = theme !== runtime.themePreference;
    refreshControls();
    runtime.bridge.setThemeV1(
      id,
      runtime.pageEpoch,
      theme,
      (ack) => {
        if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
          if (runtime.pendingTheme === id) {
            clearPendingTheme();
            showSettingsFailure(ack && ack.errorCode);
            refreshControls();
          }
        }
      },
    );
  }

  function requestProductThemeShortcut() {
    requestProductTheme(
      runtime.themePreference === 'DARK' ? 'LIGHT' : 'DARK',
    );
  }

  function onThemeSet(
    request,
    pageEpoch,
    _sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingTheme ||
      pageEpoch !== runtime.pageEpoch
    ) {
      return;
    }
    if (errorCode !== 'OK') {
      clearPendingTheme();
      showSettingsFailure(errorCode);
      refreshControls();
      return;
    }
    const requestedTheme = runtime.pendingThemeValue;
    const normalized = normalizeSettingsResult(result);
    if (!normalized || normalized.settings.theme !== requestedTheme) {
      clearPendingTheme();
      showSettingsFailure('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    local.pendingThemeRevision = normalized.settingsRevision;
    local.pendingThemeSettings = normalized.settings;
    if (
      hasProjectedSettingsSignal(
        normalized.settingsRevision,
        normalized.settings,
      )
    ) {
      finishPendingThemeProjection();
      return;
    }
    refreshControls();
  }

  function finishPendingThemeProjection() {
    const requestedTheme = runtime.pendingThemeValue;
    const showSuccess = local.pendingThemeChanged;
    clearPendingTheme();
    if (showSuccess) {
      const key = (
        requestedTheme === 'AUTO'
          ? 'toast.theme.auto'
          : requestedTheme === 'DARK'
            ? 'toast.theme.dark'
            : 'toast.theme.light'
      );
      showI18nToast(key, 'info');
      runtime.themeSuccessToastCount += 1;
    }
    refreshControls();
  }

  function clearPendingTheme() {
    runtime.pendingTheme = '';
    runtime.pendingThemeValue = '';
    local.pendingThemeChanged = false;
    local.pendingThemeRevision = '';
    local.pendingThemeSettings = null;
  }

  function requestProductLanguage(value = '') {
    if (
      !runtime.bridge ||
      !runtime.ready ||
      runtime.pageEpoch <= 0 ||
      runtime.pendingLanguage
    ) {
      return;
    }
    const requested = String(value || '').toUpperCase();
    const language = (
      ['ZH', 'EN'].includes(requested)
        ? requested
        : (runtime.language === 'ZH' ? 'EN' : 'ZH')
    );
    if (language === runtime.language) return;
    const id = requestId();
    runtime.pendingLanguage = id;
    runtime.pendingLanguageValue = language;
    refreshControls();
    runtime.bridge.setLanguageV1(
      id,
      runtime.pageEpoch,
      language,
      (ack) => {
        if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
          if (runtime.pendingLanguage === id) {
            clearPendingLanguage();
            showSettingsFailure(ack && ack.errorCode);
            refreshControls();
          }
        }
      },
    );
  }

  function onLanguageSet(
    request,
    pageEpoch,
    _sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingLanguage ||
      pageEpoch !== runtime.pageEpoch
    ) {
      return;
    }
    if (errorCode !== 'OK') {
      clearPendingLanguage();
      showSettingsFailure(errorCode);
      refreshControls();
      return;
    }
    const requestedLanguage = runtime.pendingLanguageValue;
    const normalized = normalizeSettingsResult(result);
    if (
      !normalized ||
      normalized.settings.language !== requestedLanguage
    ) {
      clearPendingLanguage();
      showSettingsFailure('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    local.pendingLanguageRevision = normalized.settingsRevision;
    local.pendingLanguageSettings = normalized.settings;
    if (
      hasProjectedSettingsSignal(
        normalized.settingsRevision,
        normalized.settings,
      )
    ) {
      finishPendingLanguageProjection();
      return;
    }
    refreshControls();
  }

  function finishPendingLanguageProjection() {
    clearPendingLanguage();
    refreshControls();
  }

  function clearPendingLanguage() {
    runtime.pendingLanguage = '';
    runtime.pendingLanguageValue = '';
    local.pendingLanguageRevision = '';
    local.pendingLanguageSettings = null;
  }

  function requestProductUiFontScale(value) {
    const scale = String(value || '');
    if (
      !['90', '100', '110', '125'].includes(scale) ||
      !runtime.bridge ||
      !runtime.ready ||
      runtime.pageEpoch <= 0 ||
      runtime.pendingUiFontScale ||
      scale === runtime.uiFontScale
    ) {
      return;
    }
    const id = requestId();
    runtime.pendingUiFontScale = id;
    runtime.pendingUiFontScaleValue = scale;
    refreshControls();
    runtime.bridge.setUiFontScaleV1(
      id,
      runtime.pageEpoch,
      scale,
      (ack) => {
        if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
          if (runtime.pendingUiFontScale === id) {
            clearPendingUiFontScale();
            projectUiFontScale(runtime.settings?.uiFontScale || '100');
            showSettingsFailure(ack && ack.errorCode);
            refreshControls();
          }
        }
      },
    );
  }

  function onUiFontScaleSet(
    request,
    pageEpoch,
    _sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingUiFontScale ||
      pageEpoch !== runtime.pageEpoch
    ) {
      return;
    }
    if (errorCode !== 'OK') {
      clearPendingUiFontScale();
      projectUiFontScale(runtime.settings?.uiFontScale || '100');
      showSettingsFailure(errorCode);
      refreshControls();
      return;
    }
    const requestedScale = runtime.pendingUiFontScaleValue;
    const normalized = normalizeSettingsResult(result);
    if (!normalized || normalized.settings.uiFontScale !== requestedScale) {
      clearPendingUiFontScale();
      projectUiFontScale(runtime.settings?.uiFontScale || '100');
      showSettingsFailure('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    local.pendingUiFontScaleRevision = normalized.settingsRevision;
    local.pendingUiFontScaleSettings = normalized.settings;
    if (
      hasProjectedSettingsSignal(
        normalized.settingsRevision,
        normalized.settings,
      )
    ) {
      finishPendingUiFontScaleProjection();
      return;
    }
    refreshControls();
  }

  function finishPendingUiFontScaleProjection() {
    clearPendingUiFontScale();
    refreshControls();
  }

  function clearPendingUiFontScale() {
    runtime.pendingUiFontScale = '';
    runtime.pendingUiFontScaleValue = '';
    local.pendingUiFontScaleRevision = '';
    local.pendingUiFontScaleSettings = null;
  }

  function requestProductStartupAutofill() {
    if (
      !runtime.bridge || !runtime.ready || runtime.state !== 'UNLOCKED' ||
      runtime.pageEpoch <= 0 || runtime.sessionEpoch <= 0 || !runtime.settings ||
      runtime.pendingStartupAutofill
    ) return;
    const enabled = !runtime.settings.startupAutofill;
    projectStartupAutofill(runtime.settings.startupAutofill);
    const id = requestId();
    runtime.pendingStartupAutofill = id;
    local.pendingStartupAutofillValue = enabled;
    refreshControls();
    runtime.bridge.setStartupAutofillV1(
      id, runtime.pageEpoch, runtime.sessionEpoch, enabled, (ack) => {
        if ((!ack || ack.accepted !== true || ack.errorCode !== 'OK') && runtime.pendingStartupAutofill === id) {
          clearPendingStartupAutofill();
          projectStartupAutofill(runtime.settings.startupAutofill);
          showSettingsFailure(ack?.errorCode || 'INTERNAL_FAILURE');
          refreshControls();
        }
      },
    );
  }

  function onStartupAutofillSet(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    if (request !== runtime.pendingStartupAutofill || pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) return;
    if (errorCode !== 'OK') {
      clearPendingStartupAutofill();
      if (runtime.settings) projectStartupAutofill(runtime.settings.startupAutofill);
      showSettingsFailure(errorCode);
      refreshControls();
      return;
    }
    const normalized = normalizeSettingsResult(result);
    if (!normalized || normalized.settings.startupAutofill !== local.pendingStartupAutofillValue) {
      clearPendingStartupAutofill();
      if (runtime.settings) projectStartupAutofill(runtime.settings.startupAutofill);
      showSettingsFailure('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    local.pendingStartupAutofillRevision = normalized.settingsRevision;
    local.pendingStartupAutofillSettings = normalized.settings;
    if (hasProjectedSettingsSignal(normalized.settingsRevision, normalized.settings)) finishPendingStartupAutofillProjection();
    else refreshControls();
  }

  function finishPendingStartupAutofillProjection() {
    const settings = local.pendingStartupAutofillSettings;
    if (settings) projectStartupAutofill(settings.startupAutofill);
    clearPendingStartupAutofill();
    refreshControls();
  }

  function clearPendingStartupAutofill() {
    runtime.pendingStartupAutofill = '';
    local.pendingStartupAutofillValue = false;
    local.pendingStartupAutofillRevision = '';
    local.pendingStartupAutofillSettings = null;
  }

  function requestProductDefaultView(value = '') {
    if (
      !runtime.bridge || !runtime.ready || runtime.state !== 'UNLOCKED' ||
      runtime.pageEpoch <= 0 || runtime.sessionEpoch <= 0 || !runtime.settings ||
      runtime.pendingDefaultView
    ) return;
    const requested = String(value || '').toUpperCase();
    const view = ['LIST', 'SPLIT'].includes(requested) ? requested : (
      runtime.settings.defaultView === 'LIST' ? 'SPLIT' : 'LIST'
    );
    if (view === runtime.settings.defaultView) return;
    projectDefaultView(runtime.settings.defaultView);
    const id = requestId();
    runtime.pendingDefaultView = id;
    local.pendingDefaultViewValue = view;
    refreshControls();
    runtime.bridge.setDefaultViewV1(
      id, runtime.pageEpoch, runtime.sessionEpoch, view, (ack) => {
        if ((!ack || ack.accepted !== true || ack.errorCode !== 'OK') && runtime.pendingDefaultView === id) {
          clearPendingDefaultView();
          projectDefaultView(runtime.settings.defaultView);
          showSettingsFailure(ack?.errorCode || 'INTERNAL_FAILURE');
          refreshControls();
        }
      },
    );
  }

  function onDefaultViewSet(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    if (request !== runtime.pendingDefaultView || pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) return;
    if (errorCode !== 'OK') {
      clearPendingDefaultView();
      if (runtime.settings) projectDefaultView(runtime.settings.defaultView);
      showSettingsFailure(errorCode);
      refreshControls();
      return;
    }
    const normalized = normalizeSettingsResult(result);
    if (!normalized || normalized.settings.defaultView !== local.pendingDefaultViewValue) {
      clearPendingDefaultView();
      if (runtime.settings) projectDefaultView(runtime.settings.defaultView);
      showSettingsFailure('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    local.pendingDefaultViewRevision = normalized.settingsRevision;
    local.pendingDefaultViewSettings = normalized.settings;
    if (hasProjectedSettingsSignal(normalized.settingsRevision, normalized.settings)) finishPendingDefaultViewProjection();
    else refreshControls();
  }

  function finishPendingDefaultViewProjection() {
    const settings = local.pendingDefaultViewSettings;
    if (settings) projectDefaultView(settings.defaultView);
    clearPendingDefaultView();
    refreshControls();
  }

  function clearPendingDefaultView() {
    runtime.pendingDefaultView = '';
    local.pendingDefaultViewValue = '';
    local.pendingDefaultViewRevision = '';
    local.pendingDefaultViewSettings = null;
  }

  function requestProductSidebarText() {
    if (
      !runtime.bridge || !runtime.ready ||
      !['LOCKED', 'UNLOCKED'].includes(runtime.state) ||
      runtime.pageEpoch <= 0 || !runtime.settings ||
      runtime.pendingSidebarText
    ) return;
    const enabled = !runtime.settings.sidebarText;
    projectSidebarText(runtime.settings.sidebarText);
    const id = requestId();
    runtime.pendingSidebarText = id;
    local.pendingSidebarTextValue = enabled;
    refreshControls();
    runtime.bridge.setSidebarTextV1(
      id, runtime.pageEpoch, enabled, (ack) => {
        if ((!ack || ack.accepted !== true || ack.errorCode !== 'OK') && runtime.pendingSidebarText === id) {
          clearPendingSidebarText();
          projectSidebarText(runtime.settings.sidebarText);
          showSettingsFailure(ack?.errorCode || 'INTERNAL_FAILURE');
          refreshControls();
        }
      },
    );
  }

  function onSidebarTextSet(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    if (request !== runtime.pendingSidebarText || pageEpoch !== runtime.pageEpoch || sessionEpoch !== 0) return;
    if (errorCode !== 'OK') {
      clearPendingSidebarText();
      if (runtime.settings) projectSidebarText(runtime.settings.sidebarText);
      showSettingsFailure(errorCode);
      refreshControls();
      return;
    }
    const normalized = normalizeSettingsResult(result);
    if (!normalized || normalized.settings.sidebarText !== local.pendingSidebarTextValue) {
      clearPendingSidebarText();
      if (runtime.settings) projectSidebarText(runtime.settings.sidebarText);
      showSettingsFailure('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    local.pendingSidebarTextRevision = normalized.settingsRevision;
    local.pendingSidebarTextSettings = normalized.settings;
    if (hasProjectedSettingsSignal(normalized.settingsRevision, normalized.settings)) finishPendingSidebarTextProjection();
    else refreshControls();
  }

  function finishPendingSidebarTextProjection() {
    const settings = local.pendingSidebarTextSettings;
    if (settings) projectSidebarText(settings.sidebarText);
    clearPendingSidebarText();
    refreshControls();
  }

  function clearPendingSidebarText() {
    runtime.pendingSidebarText = '';
    local.pendingSidebarTextValue = false;
    local.pendingSidebarTextRevision = '';
    local.pendingSidebarTextSettings = null;
  }

  function requestProductClipboardPolicy(mode = '', seconds = 0) {
    if (
      !runtime.bridge || !runtime.ready || runtime.state !== 'UNLOCKED' ||
      runtime.pageEpoch <= 0 || runtime.sessionEpoch <= 0 || !runtime.settings ||
      runtime.pendingClipboardPolicy
    ) return;
    const requestedMode = String(mode || '').toUpperCase();
    const nextMode = ['COUNTDOWN', 'MANUAL'].includes(requestedMode) ? requestedMode : (
      runtime.settings.clipboardMode === 'COUNTDOWN' ? 'MANUAL' : 'COUNTDOWN'
    );
    const parsed = Number.parseInt(String(seconds || runtime.settings.clipboardSeconds), 10);
    const nextSeconds = Number.isSafeInteger(parsed) ? Math.max(5, Math.min(60, parsed)) : runtime.settings.clipboardSeconds;
    if (nextMode === runtime.settings.clipboardMode && nextSeconds === runtime.settings.clipboardSeconds) return;
    projectClipboardPolicy(runtime.settings.clipboardMode, runtime.settings.clipboardSeconds);
    const id = requestId();
    runtime.pendingClipboardPolicy = id;
    local.pendingClipboardMode = nextMode;
    local.pendingClipboardSeconds = nextSeconds;
    refreshControls();
    runtime.bridge.setClipboardPolicyV1(
      id, runtime.pageEpoch, runtime.sessionEpoch, nextMode, nextSeconds, (ack) => {
        if ((!ack || ack.accepted !== true || ack.errorCode !== 'OK') && runtime.pendingClipboardPolicy === id) {
          clearPendingClipboardPolicy();
          projectClipboardPolicy(runtime.settings.clipboardMode, runtime.settings.clipboardSeconds);
          showSettingsFailure(ack?.errorCode || 'INTERNAL_FAILURE');
          refreshControls();
        }
      },
    );
  }

  function onClipboardPolicySet(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    if (request !== runtime.pendingClipboardPolicy || pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) return;
    if (errorCode !== 'OK') {
      clearPendingClipboardPolicy();
      if (runtime.settings) projectClipboardPolicy(runtime.settings.clipboardMode, runtime.settings.clipboardSeconds);
      showSettingsFailure(errorCode);
      refreshControls();
      return;
    }
    const normalized = normalizeSettingsResult(result);
    if (!normalized || normalized.settings.clipboardMode !== local.pendingClipboardMode || normalized.settings.clipboardSeconds !== local.pendingClipboardSeconds) {
      clearPendingClipboardPolicy();
      if (runtime.settings) projectClipboardPolicy(runtime.settings.clipboardMode, runtime.settings.clipboardSeconds);
      showSettingsFailure('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    local.pendingClipboardRevision = normalized.settingsRevision;
    local.pendingClipboardSettings = normalized.settings;
    if (hasProjectedSettingsSignal(normalized.settingsRevision, normalized.settings)) finishPendingClipboardPolicyProjection();
    else refreshControls();
  }

  function finishPendingClipboardPolicyProjection() {
    const settings = local.pendingClipboardSettings;
    if (settings) projectClipboardPolicy(settings.clipboardMode, settings.clipboardSeconds);
    clearPendingClipboardPolicy();
    refreshControls();
  }

  function clearPendingClipboardPolicy() {
    runtime.pendingClipboardPolicy = '';
    local.pendingClipboardMode = '';
    local.pendingClipboardSeconds = 30;
    local.pendingClipboardRevision = '';
    local.pendingClipboardSettings = null;
  }

  function selectNoteSort(value) {
    const sortMode = String(value || '').toUpperCase();
    if (
      !['UPDATED', 'NAME'].includes(sortMode) ||
      runtime.state !== 'UNLOCKED' ||
      noteWritePending() ||
      noteDraftDirty()
    ) {
      if (noteDraftDirty()) showUnsavedNoteWarning();
      return;
    }
    closeSortDropdown('note-sort-dropdown', true);
    if (sortMode === runtime.noteSort) return;
    projectNoteSort(sortMode);
    resetNotePagePosition();
    requestNotePage();
  }

  function requestProductSort(value) {
    const sortMode = String(value || '').toUpperCase();
    if (
      !['UPDATED', 'NAME', 'STRENGTH'].includes(sortMode) ||
      !runtime.bridge ||
      runtime.state !== 'UNLOCKED' ||
      !runtime.ready ||
      runtime.pageEpoch <= 0 ||
      runtime.sessionEpoch <= 0 ||
      runtime.pendingSort ||
      sortMode === runtime.vaultSort
    ) {
      return;
    }
    const id = requestId();
    runtime.pendingSort = id;
    local.pendingSortValue = sortMode;
    refreshControls();
    runtime.bridge.setSortModeV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      sortMode,
      (ack) => {
        if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
          if (runtime.pendingSort === id) {
            clearPendingSort();
            showSettingsFailure(ack && ack.errorCode);
            refreshControls();
          }
        }
      },
    );
  }

  function onSortModeSet(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingSort ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch
    ) {
      return;
    }
    if (errorCode !== 'OK') {
      clearPendingSort();
      showSettingsFailure(errorCode);
      refreshControls();
      return;
    }
    const requestedSort = local.pendingSortValue;
    const normalized = normalizeSettingsResult(result);
    if (!normalized || normalized.settings.sortMode !== requestedSort) {
      clearPendingSort();
      showSettingsFailure('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    local.pendingSortRevision = normalized.settingsRevision;
    local.pendingSortSettings = normalized.settings;
    if (
      hasProjectedSettingsSignal(
        normalized.settingsRevision,
        normalized.settings,
      )
    ) {
      finishPendingSortProjection();
      return;
    }
    refreshControls();
  }

  function finishPendingSortProjection() {
    const settings = local.pendingSortSettings;
    if (settings) {
      projectVaultSort(settings.sortMode);
      resetVaultPagePosition();
      if (runtime.state === 'UNLOCKED') queueVaultReload();
    }
    clearPendingSort();
    refreshControls();
  }

  function clearPendingSort() {
    runtime.pendingSort = '';
    local.pendingSortValue = '';
    local.pendingSortRevision = '';
    local.pendingSortSettings = null;
  }

  function requestProductCloseBehavior(value = '') {
    if (
      !runtime.bridge ||
      !runtime.ready ||
      runtime.state !== 'UNLOCKED' ||
      runtime.pageEpoch <= 0 ||
      runtime.sessionEpoch <= 0 ||
      !runtime.settings ||
      runtime.pendingClose
    ) {
      return;
    }
    const requested = String(value || '').toUpperCase();
    const behavior = (
      ['TO_TRAY', 'EXIT'].includes(requested)
        ? requested
        : (
          runtime.settings.closeBehavior === 'TO_TRAY'
            ? 'EXIT'
            : 'TO_TRAY'
        )
    );
    if (behavior === runtime.settings.closeBehavior) return;
    const id = requestId();
    runtime.pendingClose = id;
    runtime.pendingCloseValue = behavior;
    refreshControls();
    runtime.bridge.setCloseBehaviorV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      behavior,
      (ack) => {
        if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
          if (runtime.pendingClose === id) {
            clearPendingClose();
            showSettingsFailure(ack && ack.errorCode);
            refreshControls();
          }
        }
      },
    );
  }

  function onCloseBehaviorSet(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingClose ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch
    ) {
      return;
    }
    if (errorCode !== 'OK') {
      clearPendingClose();
      showSettingsFailure(errorCode);
      refreshControls();
      return;
    }
    const requestedBehavior = runtime.pendingCloseValue;
    const normalized = normalizeSettingsResult(result);
    if (
      !normalized ||
      normalized.settings.closeBehavior !== requestedBehavior
    ) {
      clearPendingClose();
      showSettingsFailure('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    local.pendingCloseRevision = normalized.settingsRevision;
    local.pendingCloseSettings = normalized.settings;
    if (
      hasProjectedSettingsSignal(
        normalized.settingsRevision,
        normalized.settings,
      )
    ) {
      finishPendingCloseProjection();
      return;
    }
    refreshControls();
  }

  function finishPendingCloseProjection() {
    const settings = local.pendingCloseSettings;
    if (settings) projectCloseBehavior(settings.closeBehavior);
    clearPendingClose();
    refreshControls();
  }

  function clearPendingClose() {
    runtime.pendingClose = '';
    runtime.pendingCloseValue = '';
    local.pendingCloseRevision = '';
    local.pendingCloseSettings = null;
  }

  function requestProductAutoLockToggle() {
    if (!runtime.settings) return;
    requestProductAutoLock(
      !runtime.settings.autoLockEnabled,
      runtime.settings.autoLockMinutes,
    );
  }

  function requestProductAutoLockMinutes(value) {
    if (!runtime.settings) return;
    const parsed = Number.parseInt(String(value), 10);
    if (!Number.isSafeInteger(parsed)) {
      projectAutoLockPolicy(
        runtime.settings.autoLockEnabled,
        runtime.settings.autoLockMinutes,
      );
      return;
    }
    requestProductAutoLock(
      runtime.settings.autoLockEnabled,
      Math.max(1, Math.min(60, parsed)),
    );
  }

  function requestProductAutoLock(enabled, minutes) {
    if (
      !runtime.bridge ||
      !runtime.ready ||
      runtime.state !== 'UNLOCKED' ||
      runtime.pageEpoch <= 0 ||
      runtime.sessionEpoch <= 0 ||
      !runtime.settings ||
      runtime.pendingAutoLock ||
      typeof enabled !== 'boolean' ||
      !Number.isSafeInteger(minutes) ||
      minutes < 1 ||
      minutes > 60
    ) {
      if (runtime.settings) {
        projectAutoLockPolicy(
          runtime.settings.autoLockEnabled,
          runtime.settings.autoLockMinutes,
        );
      }
      return;
    }
    if (
      enabled === runtime.settings.autoLockEnabled &&
      minutes === runtime.settings.autoLockMinutes
    ) {
      projectAutoLockPolicy(enabled, minutes);
      return;
    }
    // Native persistence is authoritative.  Undo the input element's own
    // eager browser paint until C47 and S02 prove the complete policy.
    projectAutoLockPolicy(
      runtime.settings.autoLockEnabled,
      runtime.settings.autoLockMinutes,
    );
    const id = requestId();
    runtime.pendingAutoLock = id;
    runtime.pendingAutoLockEnabled = enabled;
    runtime.pendingAutoLockMinutes = minutes;
    refreshControls();
    runtime.bridge.setAutoLockPolicyV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      enabled,
      minutes,
      (ack) => {
        if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
          if (runtime.pendingAutoLock === id) {
            clearPendingAutoLock();
            if (runtime.settings) {
              projectAutoLockPolicy(
                runtime.settings.autoLockEnabled,
                runtime.settings.autoLockMinutes,
              );
            }
            showSettingsFailure(ack && ack.errorCode);
            refreshControls();
          }
        }
      },
    );
  }

  function onAutoLockPolicySet(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingAutoLock ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch
    ) {
      return;
    }
    if (errorCode !== 'OK') {
      clearPendingAutoLock();
      if (runtime.settings) {
        projectAutoLockPolicy(
          runtime.settings.autoLockEnabled,
          runtime.settings.autoLockMinutes,
        );
      }
      showSettingsFailure(errorCode);
      refreshControls();
      return;
    }
    const requestedEnabled = runtime.pendingAutoLockEnabled;
    const requestedMinutes = runtime.pendingAutoLockMinutes;
    const normalized = normalizeSettingsResult(result);
    if (
      !normalized ||
      normalized.settings.autoLockEnabled !== requestedEnabled ||
      normalized.settings.autoLockMinutes !== requestedMinutes
    ) {
      clearPendingAutoLock();
      if (runtime.settings) {
        projectAutoLockPolicy(
          runtime.settings.autoLockEnabled,
          runtime.settings.autoLockMinutes,
        );
      }
      showSettingsFailure('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    local.pendingAutoLockRevision = normalized.settingsRevision;
    local.pendingAutoLockSettings = normalized.settings;
    if (
      hasProjectedSettingsSignal(
        normalized.settingsRevision,
        normalized.settings,
      )
    ) {
      finishPendingAutoLockProjection();
      return;
    }
    refreshControls();
  }

  function finishPendingAutoLockProjection() {
    const settings = local.pendingAutoLockSettings;
    if (settings) {
      projectAutoLockPolicy(
        settings.autoLockEnabled,
        settings.autoLockMinutes,
      );
    }
    clearPendingAutoLock();
    refreshControls();
  }

  function clearPendingAutoLock() {
    runtime.pendingAutoLock = '';
    runtime.pendingAutoLockEnabled = false;
    runtime.pendingAutoLockMinutes = 5;
    local.pendingAutoLockRevision = '';
    local.pendingAutoLockSettings = null;
  }

  function requestStaleThreshold(value) {
    const rawDays = String(value).trim();
    const days = /^\d+$/.test(rawDays) ? Number(rawDays) : Number.NaN;
    if (!runtime.bridge || !runtime.ready || runtime.state !== 'UNLOCKED' || !runtime.settings ||
        runtime.pendingStaleThreshold || !Number.isSafeInteger(days) || days < 30 || days > 365) {
      if (runtime.settings) projectStaleThreshold(runtime.settings.staleDays);
      return;
    }
    if (days === runtime.settings.staleDays) {
      projectStaleThreshold(days);
      return;
    }
    projectStaleThreshold(runtime.settings.staleDays);
    const id = requestId();
    runtime.pendingStaleThreshold = id;
    runtime.pendingStaleDays = days;
    refreshControls();
    runtime.bridge.setStaleThresholdV1(id, runtime.pageEpoch, runtime.sessionEpoch, days, (ack) => {
      if ((!ack || ack.accepted !== true || ack.errorCode !== 'OK') && runtime.pendingStaleThreshold === id) {
        runtime.pendingStaleThreshold = '';
        runtime.pendingStaleDays = 0;
        projectStaleThreshold(runtime.settings.staleDays);
        showSettingsFailure(ack?.errorCode || 'INTERNAL_FAILURE');
        refreshControls();
      }
    });
  }

  function onStaleThresholdSet(request, pageEpoch, sessionEpoch, errorCode, _argument, _retry, result) {
    if (request !== runtime.pendingStaleThreshold || pageEpoch !== runtime.pageEpoch || sessionEpoch !== runtime.sessionEpoch) return;
    const requestedDays = runtime.pendingStaleDays;
    runtime.pendingStaleThreshold = '';
    runtime.pendingStaleDays = 0;
    if (errorCode !== 'OK') {
      projectStaleThreshold(runtime.settings?.staleDays || 180);
      showSettingsFailure(errorCode);
      refreshControls();
      return;
    }
    const normalized = normalizeSettingsResult(result);
    if (!normalized || normalized.settings.staleDays !== requestedDays) {
      projectStaleThreshold(runtime.settings?.staleDays || 180);
      showSettingsFailure('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    applySettingsProjection(normalized.settingsRevision, normalized.settings, 'C46');
    if (state.currentNav === 'security') requestHealth();
  }

  function onPasswordGeneratorDefaultsSet(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingGeneratorDefaults ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch
    ) {
      return;
    }
    if (errorCode !== 'OK') {
      failGeneratorDefaults(errorCode);
      return;
    }
    const normalized = normalizeSettingsResult(result);
    if (
      !normalized ||
      generatorPolicyKey(normalized.settings.generator) !==
        generatorPolicyKey(runtime.pendingGeneratorPolicy)
    ) {
      failGeneratorDefaults('INTERNAL_FAILURE');
      return;
    }
    local.pendingGeneratorRevision = normalized.settingsRevision;
    local.pendingGeneratorSettings = normalized.settings;
    if (
      hasProjectedSettingsSignal(
        normalized.settingsRevision,
        normalized.settings,
      )
    ) {
      finishPendingGeneratorProjection();
      return;
    }
    refreshControls();
  }

  function finishPendingGeneratorProjection() {
    const saved = local.pendingGeneratorSettings?.generator;
    if (!saved) return;
    runtime.generatorCommittedPolicy = saved;
    const queued = runtime.queuedGeneratorPolicy;
    runtime.queuedGeneratorPolicy = null;
    clearPendingGeneratorDefaults();
    const current = generatorPolicy();
    if (queued && generatorPolicyKey(queued) !== generatorPolicyKey(saved)) {
      submitGeneratorDefaults(queued);
      return;
    }
    if (generatorPolicyKey(current) === generatorPolicyKey(saved)) {
      runtime.generatorDraftDirty = false;
      projectGeneratorPolicy(saved);
    }
    if (
      runtime.generatorGenerateAfterSaveKey &&
      runtime.generatorGenerateAfterSaveKey === generatorPolicyKey(saved) &&
      generatorPolicyKey(current) === generatorPolicyKey(saved)
    ) {
      runtime.generatorGenerateAfterSaveKey = '';
      requestGeneratedPassword('tool');
    }
    refreshControls();
  }

  function clearPendingGeneratorDefaults() {
    runtime.pendingGeneratorDefaults = '';
    runtime.pendingGeneratorPolicy = null;
    local.pendingGeneratorRevision = '';
    local.pendingGeneratorSettings = null;
  }

  function requestQuickbarOpen() {
    if (
      !runtime.bridge ||
      !runtime.ready ||
      runtime.state !== 'UNLOCKED' ||
      runtime.pageEpoch <= 0 ||
      runtime.sessionEpoch <= 0 ||
      !runtime.settings?.quickbarEnabled ||
      runtime.pendingQuickbarOpen
    ) {
      return;
    }
    const id = requestId();
    runtime.pendingQuickbarOpen = id;
    refreshControls();
    runtime.bridge.openQuickbarV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      (ack) => {
        if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
          if (runtime.pendingQuickbarOpen === id) {
            runtime.pendingQuickbarOpen = '';
            if (ack?.errorCode) showErrorToast(ack.errorCode);
            refreshControls();
          }
        }
      },
    );
  }

  function onQuickbarOpened(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingQuickbarOpen ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch
    ) {
      return;
    }
    runtime.pendingQuickbarOpen = '';
    if (
      errorCode !== 'OK' ||
      !result ||
      Object.keys(result).length !== 0
    ) {
      showErrorToast(errorCode || 'INTERNAL_FAILURE');
    }
    refreshControls();
  }

  function requestQuickbarEnabled() {
    if (!runtime.settings) return;
    requestQuickbarPolicy(
      !runtime.settings.quickbarEnabled,
      runtime.settings.quickbarIdleSeconds,
    );
  }

  function requestQuickbarIdleSeconds(value) {
    if (!runtime.settings) return;
    const parsed = Number.parseInt(String(value), 10);
    if (!Number.isSafeInteger(parsed)) {
      projectQuickbarSettings(runtime.settings);
      return;
    }
    requestQuickbarPolicy(
      runtime.settings.quickbarEnabled,
      Math.max(10, Math.min(600, parsed)),
    );
  }

  function requestQuickbarPolicy(enabled, idleSeconds) {
    if (
      !runtime.bridge ||
      !runtime.ready ||
      runtime.state !== 'UNLOCKED' ||
      runtime.pageEpoch <= 0 ||
      runtime.sessionEpoch <= 0 ||
      !runtime.settings ||
      runtime.pendingQuickbarEnabled ||
      runtime.pendingQuickbarHotkey ||
      typeof enabled !== 'boolean' ||
      !Number.isSafeInteger(idleSeconds) ||
      idleSeconds < 10 ||
      idleSeconds > 600
    ) {
      if (runtime.settings) projectQuickbarSettings(runtime.settings);
      return;
    }
    if (
      enabled === runtime.settings.quickbarEnabled &&
      idleSeconds === runtime.settings.quickbarIdleSeconds
    ) {
      projectQuickbarSettings(runtime.settings);
      return;
    }
    projectQuickbarSettings(runtime.settings);
    const id = requestId();
    runtime.pendingQuickbarEnabled = id;
    runtime.pendingQuickbarEnabledValue = enabled;
    runtime.pendingQuickbarIdleSeconds = idleSeconds;
    refreshControls();
    runtime.bridge.setQuickbarEnabledV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      enabled,
      idleSeconds,
      (ack) => {
        if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
          if (runtime.pendingQuickbarEnabled === id) {
            clearPendingQuickbarEnabled();
            projectQuickbarSettings(runtime.settings);
            showSettingsFailure(ack && ack.errorCode);
            refreshControls();
          }
        }
      },
    );
  }

  function onQuickbarEnabledSet(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingQuickbarEnabled ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch
    ) {
      return;
    }
    if (errorCode !== 'OK') {
      clearPendingQuickbarEnabled();
      if (runtime.settings) projectQuickbarSettings(runtime.settings);
      showSettingsFailure(errorCode);
      refreshControls();
      return;
    }
    const expected = runtime.pendingQuickbarEnabledValue;
    const expectedIdleSeconds = runtime.pendingQuickbarIdleSeconds;
    const normalized = normalizeSettingsResult(result);
    if (
      !normalized ||
      normalized.settings.quickbarEnabled !== expected ||
      normalized.settings.quickbarIdleSeconds !== expectedIdleSeconds
    ) {
      clearPendingQuickbarEnabled();
      if (runtime.settings) projectQuickbarSettings(runtime.settings);
      showSettingsFailure('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    local.pendingQuickbarEnabledRevision = normalized.settingsRevision;
    local.pendingQuickbarEnabledSettings = normalized.settings;
    if (hasProjectedSettingsSignal(normalized.settingsRevision, normalized.settings)) {
      finishPendingQuickbarEnabledProjection();
      return;
    }
    refreshControls();
  }

  function finishPendingQuickbarEnabledProjection() {
    const settings = local.pendingQuickbarEnabledSettings;
    if (settings) projectQuickbarSettings(settings);
    clearPendingQuickbarEnabled();
    refreshControls();
  }

  function clearPendingQuickbarEnabled() {
    runtime.pendingQuickbarEnabled = '';
    runtime.pendingQuickbarEnabledValue = false;
    runtime.pendingQuickbarIdleSeconds = 30;
    local.pendingQuickbarEnabledRevision = '';
    local.pendingQuickbarEnabledSettings = null;
  }

  function normalizedHotkeyMain(key) {
    if (typeof key !== 'string') return '';
    if (/^[a-z0-9]$/i.test(key)) return key.toUpperCase();
    if (/^F(?:[1-9]|1[0-2])$/i.test(key)) return key.toUpperCase();
    if (["`", '-', '=', '[', ']', '\\', ';', "'", ',', '.', '/'].includes(key)) {
      return key;
    }
    const special = {
      ' ': 'Space',
      Spacebar: 'Space',
      Tab: 'Tab',
      Enter: 'Enter',
      Backspace: 'Backspace',
    };
    return special[key] || '';
  }

  function canonicalHotkeyFromEvent(event) {
    const main = normalizedHotkeyMain(event.key);
    if (!main) return '';
    const modifiers = [];
    if (event.ctrlKey) modifiers.push('Ctrl');
    if (event.altKey) modifiers.push('Alt');
    if (event.shiftKey) modifiers.push('Shift');
    if (event.metaKey) modifiers.push('Win');
    if (!modifiers.length) return '';
    return [...modifiers, main].join('+');
  }

  function eventMatchesQuickbarHotkey(event) {
    if (!runtime.settings) return false;
    const parts = runtime.settings.quickbarHotkey.split('+');
    const main = parts.pop();
    return (
      normalizedHotkeyMain(event.key) === main &&
      event.ctrlKey === parts.includes('Ctrl') &&
      event.altKey === parts.includes('Alt') &&
      event.shiftKey === parts.includes('Shift') &&
      event.metaKey === parts.includes('Win')
    );
  }

  function resetHotkeyRecordingVisual() {
    runtime.hotkeyRecording = false;
    const button = byId('quickbar-hotkey-btn');
    const display = byId('quickbar-hotkey-display');
    button?.classList.remove('recording');
    display?.classList.remove('recording');
    if (button) {
      button.dataset.i18n = 'settings.hotkey.modify';
      button.textContent = t('settings.hotkey.modify');
    }
    if (runtime.settings) projectQuickbarSettings(runtime.settings);
  }

  function startProductHotkeyRecording() {
    if (
      runtime.state !== 'UNLOCKED' ||
      !runtime.settings ||
      runtime.pendingQuickbarEnabled ||
      runtime.pendingQuickbarHotkey
    ) {
      return;
    }
    runtime.hotkeyRecording = true;
    const button = byId('quickbar-hotkey-btn');
    const display = byId('quickbar-hotkey-display');
    button?.classList.add('recording');
    display?.classList.add('recording');
    if (button) {
      button.removeAttribute('data-i18n');
      button.textContent = fixedText('录制中…', 'Recording…');
    }
    if (display) {
      display.textContent = fixedText('请按下新快捷键', 'Press new shortcut');
    }
    refreshControls();
  }

  function requestQuickbarHotkey(hotkey) {
    resetHotkeyRecordingVisual();
    if (
      !runtime.bridge ||
      runtime.state !== 'UNLOCKED' ||
      !runtime.settings ||
      runtime.pendingQuickbarEnabled ||
      runtime.pendingQuickbarHotkey ||
      hotkey === runtime.settings.quickbarHotkey
    ) {
      return;
    }
    const id = requestId();
    runtime.pendingQuickbarHotkey = id;
    runtime.pendingQuickbarHotkeyValue = hotkey;
    refreshControls();
    runtime.bridge.setQuickbarHotkeyV1(
      id,
      runtime.pageEpoch,
      runtime.sessionEpoch,
      hotkey,
      (ack) => {
        if (!ack || ack.accepted !== true || ack.errorCode !== 'OK') {
          if (runtime.pendingQuickbarHotkey === id) {
            clearPendingQuickbarHotkey();
            projectQuickbarSettings(runtime.settings);
            showSettingsFailure(ack && ack.errorCode);
            refreshControls();
          }
        }
      },
    );
  }

  function onQuickbarHotkeySet(
    request,
    pageEpoch,
    sessionEpoch,
    errorCode,
    _errorArgumentIndex,
    _retryAfterMs,
    result,
  ) {
    if (
      request !== runtime.pendingQuickbarHotkey ||
      pageEpoch !== runtime.pageEpoch ||
      sessionEpoch !== runtime.sessionEpoch
    ) {
      return;
    }
    if (errorCode !== 'OK') {
      clearPendingQuickbarHotkey();
      if (runtime.settings) projectQuickbarSettings(runtime.settings);
      showSettingsFailure(errorCode);
      refreshControls();
      return;
    }
    const expected = runtime.pendingQuickbarHotkeyValue;
    const normalized = normalizeHotkeySettingsResult(result);
    if (!normalized || normalized.settings.quickbarHotkey !== expected) {
      clearPendingQuickbarHotkey();
      if (runtime.settings) projectQuickbarSettings(runtime.settings);
      showSettingsFailure('INTERNAL_FAILURE');
      refreshControls();
      return;
    }
    local.pendingQuickbarHotkeyRevision = normalized.settingsRevision;
    local.pendingQuickbarHotkeySettings = normalized.settings;
    local.pendingQuickbarHotkeyWarning = normalized.warning;
    if (hasProjectedSettingsSignal(normalized.settingsRevision, normalized.settings)) {
      finishPendingQuickbarHotkeyProjection();
      return;
    }
    refreshControls();
  }

  function finishPendingQuickbarHotkeyProjection() {
    const settings = local.pendingQuickbarHotkeySettings;
    const warning = local.pendingQuickbarHotkeyWarning;
    if (settings) projectQuickbarSettings(settings);
    clearPendingQuickbarHotkey();
    if (warning === 'KNOWN_CONFLICT') {
      showFixedToast(
        '该快捷键与常见系统或软件快捷键冲突；已保存，但可能无法稳定使用。',
        'This shortcut conflicts with a common system or app shortcut. It was saved, but may not work reliably.',
        'warning',
      );
    }
    refreshControls();
  }

  function clearPendingQuickbarHotkey() {
    runtime.pendingQuickbarHotkey = '';
    runtime.pendingQuickbarHotkeyValue = '';
    local.pendingQuickbarHotkeyRevision = '';
    local.pendingQuickbarHotkeySettings = null;
    local.pendingQuickbarHotkeyWarning = 'NONE';
  }

  function connectSettingsSignals(bridge) {
    bridge.setThemeCompletedV1.connect(onThemeSet);
    bridge.setLanguageCompletedV1.connect(onLanguageSet);
    bridge.setUiFontScaleCompletedV1.connect(onUiFontScaleSet);
    bridge.setStartupAutofillCompletedV1.connect(onStartupAutofillSet);
    bridge.setDefaultViewCompletedV1.connect(onDefaultViewSet);
    bridge.setSidebarTextCompletedV1.connect(onSidebarTextSet);
    bridge.setSortModeCompletedV1.connect(onSortModeSet);
    bridge.setClipboardPolicyCompletedV1.connect(onClipboardPolicySet);
    bridge.setCloseBehaviorCompletedV1.connect(onCloseBehaviorSet);
    bridge.setQuickbarEnabledCompletedV1.connect(onQuickbarEnabledSet);
    bridge.setQuickbarHotkeyCompletedV1.connect(onQuickbarHotkeySet);
    bridge.setStaleThresholdCompletedV1.connect(onStaleThresholdSet);
    bridge.setAutoLockPolicyCompletedV1.connect(onAutoLockPolicySet);
    bridge.setPasswordGeneratorDefaultsCompletedV1.connect(
      onPasswordGeneratorDefaultsSet,
    );
  }

  function clearPageSettingsRequests() {
    clearPendingTheme();
    clearPendingLanguage();
    clearPendingUiFontScale();
    clearPendingStartupAutofill();
    clearPendingDefaultView();
    clearPendingSidebarText();
    clearPendingClipboardPolicy();
    clearPendingSort();
  }

  function clearSessionSettingsRequests() {
    clearPendingClose();
    clearPendingAutoLock();
    clearPendingStartupAutofill();
    clearPendingDefaultView();
    clearPendingSidebarText();
    clearPendingClipboardPolicy();
    clearPendingGeneratorDefaults();
    runtime.queuedGeneratorPolicy = null;
    runtime.generatorGenerateAfterSaveKey = '';
    if (runtime.generatorCommittedPolicy) {
      runtime.generatorDraftDirty = false;
      projectGeneratorPolicy(runtime.generatorCommittedPolicy);
    }
    runtime.pendingQuickbarOpen = '';
    clearPendingQuickbarEnabled();
    clearPendingQuickbarHotkey();
    resetHotkeyRecordingVisual();
  }

  function releasePageSettings() {
    clearPendingClose();
    clearPendingAutoLock();
    clearPendingGeneratorDefaults();
    runtime.queuedGeneratorPolicy = null;
    runtime.generatorGenerateAfterSaveKey = '';
    runtime.pendingQuickbarOpen = '';
    clearPendingQuickbarEnabled();
    clearPendingQuickbarHotkey();
    runtime.hotkeyRecording = false;
    runtime.settingsRevision = '';
    runtime.settings = null;
    local.projectedSettingsSignals = [];
  }

  return {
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
  };
};
