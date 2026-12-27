'use strict';

// 界面提示、错误文案和双语标记。
const createProductFeedback = ({
  byId,
}) => {
  function setFeedback(
    kind,
    text,
    fixedZh = '',
    fixedEn = '',
    i18nKey = '',
  ) {
    const feedback = byId('connection-feedback');
    if (!feedback) return;
    feedback.className = 'connection-feedback';
    if (kind) feedback.classList.add(kind);
    const visible = setRuntimeText(
      feedback,
      text,
      fixedZh,
      fixedEn,
      i18nKey,
    );
    if (!visible) feedback.className = 'connection-feedback';
    feedback.setAttribute('aria-hidden', visible ? 'false' : 'true');
  }

  function fixedText(zh, en) {
    return state.lang === 'en' ? en : zh;
  }

  function connectionTargetErrorText(code) {
    if (code === 'INVALID_ARGUMENT') {
      return fixedText(
        '数据库路径格式无效或不在当前允许目录内，请使用右侧“…”重新选择。',
        'The database path is invalid or outside the current allowed directory. Use the path-side “…” button to select it again.',
      );
    }
    return errorText(code);
  }

  function errorPair(code) {
    const values = {
      AUTH_FAILED_RETRY_2: [
        '主密码错误，还可尝试 2 次。',
        'Incorrect master password. 2 attempts remaining.',
      ],
      AUTH_FAILED_RETRY_1: [
        '主密码错误，还可尝试 1 次。',
        'Incorrect master password. 1 attempt remaining.',
      ],
      LOCKED_OUT: [
        '密码错误次数过多，该数据库已锁定 24 小时。',
        'Too many failed attempts. This database is locked for 24 hours.',
      ],
      NOT_FOUND: [
        '数据库文件不存在，请重新选择。',
        'The database file no longer exists. Select it again.',
      ],
      REQUEST_BUSY: [
        '已有操作正在进行，请稍候。',
        'Another operation is in progress.',
      ],
      SELECTION_EXPIRED: [
        '数据库目标授权已过期，请重新选择。',
        'The database selection expired. Select it again.',
      ],
      DATABASE_INVALID: [
        '数据库文件已损坏、无法读取或在选择后发生变化。',
        'The database is damaged, unreadable, or changed after selection.',
      ],
      DATABASE_IO_FAILED: [
        '无法访问该位置，请检查读取或写入权限后重试。',
        'This location cannot be accessed. Check its read or write permissions and retry.',
      ],
      DATABASE_LIMIT_EXCEEDED: [
        '当前可用内存不足以完成此操作。请释放一些内存后重试。',
        'There is not enough memory to complete this operation. Free some memory and retry.',
      ],
      DATABASE_SPACE_INSUFFICIENT: [
        '磁盘空间不足以完成此操作。请释放空间后重试。',
        'There is not enough disk space to complete this operation. Free some space and retry.',
      ],
      CLIPBOARD_UNAVAILABLE: [
        '剪贴板暂时不可用，请稍后重试。',
        'The clipboard is temporarily unavailable. Try again.',
      ],
      EMPTY_FIELD: [
        '目标字段为空，未复制。',
        'The field is empty and was not copied.',
      ],
      PLATFORM_CONFLICT: [
        '平台名已存在，请使用不同的名称',
        'Platform name already exists, use a different name',
      ],
      EMPTY_CHARACTER_SET: [
        '请至少选择一种字符类型。',
        'Select at least one character set.',
      ],
      GENERATOR_LENGTH_TOO_SHORT: [
        '密码长度不能小于已选择的字符类型数量。',
        'Password length cannot be shorter than the selected character-set count.',
      ],
      PASSWORD_STRENGTH_FAILED: [
        '密码强度检测失败，记录未保存，请重试。',
        'Password strength check failed. The record was not saved. Try again.',
      ],
      BACKUP_TARGET_IS_DATABASE: [
        '不能用备份覆盖当前数据库，请选择其他保存位置。',
        'A backup cannot overwrite the current database. Choose another destination.',
      ],
      BACKUP_PASSWORD_MISMATCH: ['两次备份密码不一致，请重新确认。', 'The backup passwords do not match. Confirm the password again.'],
      BACKUP_AUTH_FAILED: ['备份密码不正确，请重新输入并预览。', 'The backup password is incorrect. Enter it again and preview.'],
      BACKUP_INVALID: ['备份无效或已损坏，请重新选择。', 'The backup is invalid or damaged. Choose another file.'],
      BACKUP_LIMIT_EXCEEDED: ['备份超过可处理的大小或记录数上限。', 'The backup exceeds the supported size or record count.'],
      BACKUP_CONFLICTS_UNRESOLVED: ['仍有未处理的冲突，请先完成选择。', 'Some conflicts are unresolved. Complete the choices first.'],
      CANCELLED: [
        '操作已安全取消。',
        'The operation was cancelled safely.',
      ],
      INVALID_ARGUMENT: [
        '请求状态无效，请重新加载当前列表。',
        'The request state is invalid. Reload the current list.',
      ],
      REQUEST_TOO_LARGE: [
        '密码库记录过多，请先使用搜索缩小范围。',
        'The vault is too large. Narrow it with search.',
      ],
      SESSION_REQUIRED: [
        '数据库会话已结束，请重新连接。',
        'The database session ended. Connect again.',
      ],
      STALE_SESSION: [
        '数据库会话已变化，请重新连接。',
        'The database session changed. Connect again.',
      ],
      REVISION_CONFLICT: [
        '记录已发生变化，列表将自动刷新。',
        'The record changed. The list will refresh.',
      ],
      SECRET_LEASE_EXPIRED: [
        '删除确认已失效，请重新确认。',
        'The delete confirmation expired. Confirm again.',
      ],
      STALE_PAGE: [
        '页面授权已失效，界面将保持锁定。',
        'Page authorization expired. The app remains locked.',
      ],
      INTERNAL_FAILURE: [
        '安全连接未完成，请退出隔离候选后重试。',
        'The secure operation did not complete. Exit and retry.',
      ],
      AUTH_FAILED: [
        '当前数据库密码不正确。',
        'The current database password is incorrect.',
      ],
      CHANGE_KEY_FAILED_UNCHANGED: [
        '修改未完成，原数据库未改变。请稍后重试。',
        'The change did not complete. The original database is unchanged. Try again shortly.',
      ],
      CHANGE_KEY_FAILED_RESTORED: [
        '原数据库已恢复，请使用旧密码重新连接。',
        'The original database was restored. Reconnect with the old password.',
      ],
      CHANGE_KEY_RECOVERY_FAILED: [
        '自动恢复未完成。数据库操作已停止，请退出应用。',
        'Automatic recovery did not complete. Database activity has stopped. Exit the app.',
      ],
      HOTKEY_INVALID: [
        '该快捷键组合无效，请同时按下至少一个修饰键和主键。',
        'That shortcut is invalid. Hold at least one modifier with a main key.',
      ],
      HOTKEY_REGISTER_FAILED: [
        '新快捷键无法注册，原设置和旧快捷键保持不变。',
        'The new shortcut could not be registered. The previous setting and shortcut remain active.',
      ],
      UNSUPPORTED_STATE: [
        'Quick Bar 当前不可用，请检查开关和热键设置。',
        'Quick Bar is unavailable. Check its switch and shortcut setting.',
      ],
    };
    return values[code] || values.INTERNAL_FAILURE;
  }

  function errorText(code) {
    const pair = errorPair(code);
    return fixedText(pair[0], pair[1]);
  }

  const KNOWN_ERROR_CODES = [
    'AUTH_FAILED_RETRY_2', 'AUTH_FAILED_RETRY_1', 'LOCKED_OUT',
    'NOT_FOUND', 'REQUEST_BUSY', 'SELECTION_EXPIRED',
    'BACKUP_TARGET_IS_DATABASE', 'BACKUP_PASSWORD_MISMATCH', 'BACKUP_AUTH_FAILED',
    'BACKUP_INVALID', 'BACKUP_LIMIT_EXCEEDED', 'BACKUP_CONFLICTS_UNRESOLVED',
    'DATABASE_INVALID', 'DATABASE_IO_FAILED', 'DATABASE_LIMIT_EXCEEDED',
    'DATABASE_SPACE_INSUFFICIENT', 'CLIPBOARD_UNAVAILABLE',
    'EMPTY_FIELD',
    'PLATFORM_CONFLICT', 'EMPTY_CHARACTER_SET',
    'GENERATOR_LENGTH_TOO_SHORT', 'PASSWORD_STRENGTH_FAILED',
    'CANCELLED', 'INVALID_ARGUMENT',
    'REQUEST_TOO_LARGE', 'SESSION_REQUIRED', 'STALE_SESSION',
    'REVISION_CONFLICT', 'SECRET_LEASE_EXPIRED', 'STALE_PAGE',
    'INTERNAL_FAILURE', 'AUTH_FAILED', 'CHANGE_KEY_FAILED_UNCHANGED',
    'CHANGE_KEY_FAILED_RESTORED', 'CHANGE_KEY_RECOVERY_FAILED',
    'HOTKEY_INVALID', 'HOTKEY_REGISTER_FAILED', 'UNSUPPORTED_STATE',
  ];

  function knownErrorCodeForText(text) {
    for (const code of KNOWN_ERROR_CODES) {
      if (errorPair(code).includes(text)) return code;
    }
    return '';
  }

  function tagKnownError(element, text) {
    if (!element) return;
    const code = knownErrorCodeForText(text);
    if (code) element.dataset.pdmErrorCode = code;
    else delete element.dataset.pdmErrorCode;
  }

  function clearRuntimeTextMetadata(element) {
    if (!element) return;
    delete element.dataset.pdmErrorCode;
    delete element.dataset.pdmFixedZh;
    delete element.dataset.pdmFixedEn;
    delete element.dataset.pdmI18nKey;
    delete element.dataset.pdmI18nPrefixKey;
    delete element.dataset.pdmI18nSuffixKey;
    delete element.pdmI18nLabel;
  }

  function setRuntimeText(
    element,
    text = '',
    fixedZh = '',
    fixedEn = '',
    i18nKey = '',
  ) {
    if (!element) return false;
    clearRuntimeTextMetadata(element);
    if (i18nKey) {
      element.dataset.pdmI18nKey = i18nKey;
      element.textContent = t(i18nKey);
    } else if (fixedZh || fixedEn) {
      element.dataset.pdmFixedZh = fixedZh;
      element.dataset.pdmFixedEn = fixedEn;
      element.textContent = fixedText(fixedZh, fixedEn);
    } else {
      const value = String(text || '');
      element.textContent = value;
      tagKnownError(element, value);
    }
    return Boolean(element.textContent);
  }

  function setRuntimeI18nText(element, key) {
    return setRuntimeText(element, '', '', '', key);
  }

  function setRuntimeCompositeI18nText(
    element,
    prefixKey,
    label,
    suffixKey,
  ) {
    if (!element) return false;
    clearRuntimeTextMetadata(element);
    element.dataset.pdmI18nPrefixKey = prefixKey || '';
    element.dataset.pdmI18nSuffixKey = suffixKey || '';
    element.pdmI18nLabel = String(label || '');
    element.textContent = (
      (prefixKey ? t(prefixKey) : '') +
      element.pdmI18nLabel +
      (suffixKey ? t(suffixKey) : '')
    );
    return Boolean(element.textContent);
  }

  function lastToastMessage() {
    return byId('toast-container')?.lastElementChild?.querySelector(
      'span:last-child',
    ) || null;
  }

  function showErrorToast(code) {
    const text = errorText(code);
    showToast(text, 'error');
    setRuntimeText(lastToastMessage(), text);
    announceOperationText(text);
  }

  function showFixedToast(zh, en, type = 'info') {
    const text = fixedText(zh, en);
    showToast(text, type);
    setRuntimeText(lastToastMessage(), '', zh, en);
    announceOperationText(text);
  }

  function showI18nToast(key, type = 'info') {
    showToast(t(key), type);
    setRuntimeI18nText(lastToastMessage(), key);
    if (type === 'error') announceOperationText(t(key));
    else if (type === 'success') announceOperationStatus(key);
  }

  function clearRuntimeToasts() {
    byId('toast-container')?.querySelectorAll('.toast').forEach(
      (element) => dismissToast(element),
    );
    clearOperationStatus();
  }

  function showCompositeI18nToast(
    prefixKey,
    label,
    suffixKey,
    type = 'info',
  ) {
    const message = (
      (prefixKey ? t(prefixKey) : '') +
      String(label || '') +
      (suffixKey ? t(suffixKey) : '')
    );
    showToast(message, type);
    setRuntimeCompositeI18nText(
      lastToastMessage(),
      prefixKey,
      label,
      suffixKey,
    );
    if (type === 'error') announceOperationStatus('toast.operation.failed');
  }

  function localizedRuntimeTextIssueCount() {
    const selectors = [
      '#connection-feedback',
      '#m4-delete-error',
      '#nf-title-err',
      '#nf-save-err',
      '#kf-current-err',
      '#kf-form-error',
      '#mf-save-err',
      '[id^="mf-"][id$="-err"]',
      '#mf-totp-hint',
      '#mf-totp-remove',
      '#mf-edit-reload',
      '#mf-edit-retry',
      '#kf-confirm-btn[aria-busy="true"]',
      '#toast-container .toast > span:last-child',
    ];
    return [...document.querySelectorAll(selectors.join(','))].filter(
      (element) => {
        if (!String(element.textContent || '').trim()) return false;
        if (element.closest('[data-pdm-settings-error]')) return false;
        return !(
          element.dataset.i18n ||
          element.dataset.pdmErrorCode ||
          element.dataset.pdmFixedZh ||
          element.dataset.pdmI18nKey ||
          element.dataset.pdmI18nPrefixKey
        );
      },
    ).length;
  }

  return {
    setFeedback, fixedText, connectionTargetErrorText, errorText, setRuntimeText,
    setRuntimeI18nText, showErrorToast, showFixedToast, showI18nToast, clearRuntimeToasts,
    showCompositeI18nToast, localizedRuntimeTextIssueCount,
  };
};
