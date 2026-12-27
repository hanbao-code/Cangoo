'use strict';

// 最近打开的库及其时间刷新。
const createProductRecents = ({
  fixedText, byId, runtime, selectRecentDatabase, removeRecentDatabase,
}) => {
  const local = {
    recentTimeTimer: 0,
    recentTimeGeneration: 0,
  };

  function formatRelativeTime(unixMs, nowMs = Date.now()) {
    if (!Number.isSafeInteger(unixMs) || unixMs < 0) return '';
    const now = new Date(nowMs);
    const past = new Date(unixMs);
    if (Number.isNaN(past.getTime())) return '';
    const elapsed = Math.max(0, now - past);
    const minutes = Math.floor(elapsed / 60000);
    if (minutes < 1) {
      return fixedText('刚刚', 'Just now');
    }
    if (minutes < 60) {
      return fixedText(`${minutes} 分钟前`, `${minutes}m ago`);
    }
    const day = (value) => Date.UTC(
      value.getFullYear(), value.getMonth(), value.getDate(),
    ) / 86400000;
    const days = day(now) - day(past);
    if (days === 0) return fixedText('今天', 'Today');
    if (days === 1) return fixedText('昨天', 'Yesterday');
    if (days < 7) {
      return fixedText(`${days} 天前`, `${days}d ago`);
    }
    if (days < 30) {
      const weeks = Math.floor(days / 7);
      return fixedText(`${weeks} 周前`, `${weeks}w ago`);
    }
    const months = Math.floor(days / 30);
    return fixedText(`${months} 个月前`, `${months}mo ago`);
  }

  function stopRecentTimeRefresh() {
    window.clearTimeout(local.recentTimeTimer);
    local.recentTimeTimer = 0;
    local.recentTimeGeneration += 1;
  }

  function syncRecentTimeRefresh() {
    stopRecentTimeRefresh();
    const startup = byId('startup-page');
    if (!runtime.ready || runtime.pageUnloading || runtime.state !== 'LOCKED' ||
        !runtime.hostWindowPresentable || document.hidden || !startup ||
        startup.classList.contains('hidden') || startup.classList.contains('minimized')) return;
    const now = Date.now();
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    // 最长一分钟重读墙钟，避免系统改时后一直沿用旧的截止时间。
    let delay = Math.min(60000, midnight.getTime() - now);
    let valid = false;
    startup.querySelectorAll('[data-pdm-relative-time]').forEach((label) => {
      const timestamp = Number(label.dataset.pdmRelativeTime);
      const text = formatRelativeTime(timestamp, now);
      if (label.textContent !== text) label.textContent = text;
      if (!text) return;
      valid = true;
      const elapsed = Math.max(0, now - timestamp);
      if (elapsed < 3600000) {
        delay = Math.min(delay, timestamp + (Math.floor(elapsed / 60000) + 1) * 60000 - now);
      }
    });
    if (!valid) return;
    const generation = local.recentTimeGeneration;
    local.recentTimeTimer = window.setTimeout(() => {
      if (generation !== local.recentTimeGeneration) return;
      syncRecentTimeRefresh();
    }, Math.max(1, delay));
  }

  function setStatusDisconnected() {
    const dot = byId('status-dot');
    const text = byId('status-text');
    if (dot) dot.classList.remove('connected');
    if (text) {
      text.dataset.i18n = 'status.disconnected';
      text.textContent = t('status.disconnected');
    }
  }

  function setStatusConnected(label) {
    const dot = byId('status-dot');
    const text = byId('status-text');
    if (dot) dot.classList.add('connected');
    if (!text) return;
    text.removeAttribute('data-i18n');
    text.replaceChildren(
      document.createTextNode(t('status.connect.prefix')),
    );
    const strong = document.createElement('strong');
    strong.className = 'pdm-inline-1552366efe';
    strong.textContent = label;
    text.append(strong);
  }

  function renderBoundedRecents(values) {
    const list = byId('recent-list');
    if (!list) return;
    list.dataset.pdmM4RecentsReady = 'false';
    list.replaceChildren();
    for (const [index, value] of (Array.isArray(values) ? values.slice(0, 5) : []).entries()) {
      if (
        !value ||
        typeof value.recentDatabaseId !== 'string' ||
        !/^[A-Za-z0-9_-]{16,64}$/.test(value.recentDatabaseId) ||
        typeof value.displayName !== 'string' ||
        typeof value.displayPath !== 'string' ||
        !Number.isSafeInteger(value.lastUsedUnixMs) ||
        !Number.isSafeInteger(value.lockedUntilUnixMs)
      ) {
        continue;
      }
      const entry = Object.freeze({
        recentDatabaseId: value.recentDatabaseId,
        displayName: value.displayName,
        displayPath: value.displayPath,
        lastUsedUnixMs: value.lastUsedUnixMs,
        lockedUntilUnixMs: value.lockedUntilUnixMs,
      });
      const item = document.createElement('li');
      item.className = 'recent-item';
      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'recent-select';
      select.dataset.pdmRecentAction = 'select';
      select.dataset.pdmRecentName = entry.displayName;
      select.dataset.pdmNativeFocusKey = `recent-select:${entry.recentDatabaseId}`;
      select.setAttribute('aria-label', fixedText(
        `选择最近数据库：${entry.displayName}`,
        `Select recent database: ${entry.displayName}`,
      ));
      const icon = document.createElement('div');
      icon.className = 'recent-icon';
      icon.innerHTML = svgIcon('database', 16);
      const info = document.createElement('div');
      info.className = 'recent-info';
      const name = document.createElement('div');
      name.className = 'recent-name';
      name.textContent = entry.displayName;
      const path = document.createElement('div');
      path.className = 'recent-path';
      path.textContent = entry.displayPath;
      const time = document.createElement('div');
      time.className = 'recent-time';
      time.dataset.pdmRelativeTime = String(entry.lastUsedUnixMs);
      time.textContent = formatRelativeTime(entry.lastUsedUnixMs);
      info.append(name, path);
      select.append(icon, info, time);
      select.addEventListener('click', () => {
        if (select.dataset.pdmM4Disabled === 'true') return;
        selectRecentDatabase(entry);
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'recent-remove';
      remove.dataset.pdmRecentAction = 'remove';
      remove.dataset.pdmRecentName = entry.displayName;
      remove.dataset.pdmNativeFocusKey = `recent-remove:${entry.recentDatabaseId}`;
      remove.textContent = fixedText('移除', 'Remove');
      remove.setAttribute('aria-label', fixedText(
        `从最近列表移除：${entry.displayName}`,
        `Remove from recent list: ${entry.displayName}`,
      ));
      remove.addEventListener('click', () => {
        if (remove.dataset.pdmM4Disabled === 'true') return;
        removeRecentDatabase(entry, index);
      });
      item.append(select, remove);
      list.append(item);
    }
    list.dataset.pdmM4RecentsReady = 'true';
    syncRecentTimeRefresh();
  }

  return {
    formatRelativeTime, stopRecentTimeRefresh, syncRecentTimeRefresh, setStatusDisconnected,
    setStatusConnected, renderBoundedRecents,
  };
};
