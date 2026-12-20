"""设备级下载任务。网页只收到公开状态和字节计数，文件留在原生层。"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import sys
from threading import Event
import time

from PySide6.QtCore import QObject, Signal, Slot, Qt

from .update_download import DownloadError, UpdateDownloader
from .update_feed import parse_version
from .update_install import detect_installation
from .update_key import UPDATE_PUBLIC_KEY
from .update_manifest import MAX_WINDOWS_BYTES
from .update_state import download_defaults, UpdateStateError


def installed_updates(runtime, paths, current_version):
    """仅在与本进程一致的 Inno 登记下创建下载端口。"""
    if not UPDATE_PUBLIC_KEY or getattr(sys, "_cangoo_official_updates", False) is not True:
        return None
    installation = detect_installation(paths, current_version)
    if installation is None:
        return None
    from .update_prompt import UpdatePrompt

    return (
        UpdateDownloader(paths.security_file.parent.parent / "Updates", UPDATE_PUBLIC_KEY, current_version),
        UpdatePrompt(runtime, paths, installation),
    )


class UpdatePackages(QObject):
    """网络和文件校验只经单个专用线程。取消立即撤销结果资格。"""

    _progress = Signal(object, str, int, int)
    _done = Signal(object, object, str)

    def __init__(self, owner, services):
        super().__init__(owner)
        self._owner = owner
        self._store = owner._store
        self._client, self._prompt = services or (None, None)
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="update") if services else None
        self._options = download_defaults()
        self._settings_ready = False
        self._loading = False
        self._pending_check = None
        self._handled = ""
        self._version = ""
        self._status, self._error = "IDLE", "NONE"
        self._received = self._total = 0
        self._task = None
        self._metered_revoked = Event()
        self._purpose = ""
        self._verified = None
        self._handoff = None
        self._closed = False
        self._progress.connect(self._on_progress, Qt.ConnectionType.QueuedConnection)
        self._done.connect(self._on_done, Qt.ConnectionType.QueuedConnection)

    @property
    def confirming(self):
        return self._status in {"RECHECKING", "CONFIRMING"}

    def manual_check_started(self):
        if self._status == "UPDATED":
            self._status = "IDLE"

    def snapshot(self):
        return {
            "canDownload": self._client is not None and self._settings_ready,
            "autoDownload": self._options["autoDownload"],
            "allowMetered": self._options["allowMetered"],
            "packageStatus": self._status, "packageError": self._error,
            "packageReceived": self._received, "packageTotal": self._total,
        }

    def _set(self, status, error="NONE"):
        self._status, self._error = status, error
        if not self._closed:
            self._owner._publish()

    def initialize(self):
        if self._client is None or self._loading:
            return
        self._loading = True

        def loaded(value, error):
            self._loading = False
            pending, self._pending_check = self._pending_check, None
            if error is not None:
                self.settings_unavailable()
                return
            _, self._options = value
            self._settings_ready = True
            if self._error == "SETTINGS":
                self._status, self._error = ("READY" if self._verified else "IDLE"), "NONE"
            if self._options["pendingVersion"] == self._owner._version:
                self._status = "UPDATED"
                self._save(pendingVersion="")
            state = self._owner._state
            fresh = bool(pending and state and state["attemptId"] == pending[0])
            self.select(state, initial=True, fresh=fresh, size=pending[1] if fresh else 0)
            self._owner._publish()

        self._owner._storage(self._store.download_settings, loaded)

    @staticmethod
    def _available(state, current_version):
        result = state and state["lastResult"]
        version = result["version"] if result else ""
        return version if version and parse_version(version) > parse_version(current_version) else ""

    def select(self, state, *, fresh=False, size=0, initial=False):
        if self._closed or self._client is None:
            return
        if not self._settings_ready:
            if fresh:
                self._pending_check = state["attemptId"], size
                self.initialize()
            return
        version = self._available(state, self._owner._version)
        changed = self._version != version
        if changed:
            self.abort_install()
            self._stop()
            self._verified = None
            self._version = version
            self._received = self._total = 0
            self._status, self._error = "IDLE", "NONE"
        if not version and not initial:
            return
        if (fresh and type(size) is int and 0 < size <= MAX_WINDOWS_BYTES and not self._verified
                and self._purpose in {"", "INSPECT"}):
            self._total = size
        automatic = bool(version and fresh and self._allowed(state, self._options, version))
        if automatic and self._purpose == "INSPECT":
            self._stop()
        if self._task is not None or self._verified is not None or self.confirming:
            return
        if not (fresh or changed or initial):
            return
        # 重启只核对私有缓存。预下载只能由刚完成的公开查询产生。
        self._start("AUTO" if automatic else "INSPECT", state["attemptId"] if state else "")

    def _allowed(self, state, options, version):
        ignored = state["ignoredVersions"].get(version)
        return (state["enabled"] and options["autoDownload"]
                and version not in (options["handledVersion"], self._handled)
                and (ignored is None or 0 < ignored <= self._owner._clock()))

    def settings_unavailable(self):
        if self._client is None:
            return
        self._settings_ready = False
        self._stop()
        self.abort_install()
        self._set("FAILED", "SETTINGS")

    def _save(self, complete=None, **changes):
        if "handledVersion" in changes:
            self._handled = changes["handledVersion"]

        def saved(value, error):
            if error is None:
                _, self._options = value
                if self._error == "SETTINGS" and self._settings_ready:
                    self._error = "NONE"
            else:
                self._stop_auto()
                self._error = "SETTINGS"
                if getattr(error, "kind", None) == "SETTINGS_UNAVAILABLE":
                    self.settings_unavailable()
            self._owner._publish()
            if complete:
                complete(self._owner.snapshot() if error is None else None,
                         "OK" if error is None else "INTERNAL_FAILURE")

        self._owner._storage(lambda: self._store.download_settings(**changes), saved)

    def set_policy(self, enabled, metered, complete):
        if (not self._settings_ready or type(enabled) is not bool or type(metered) is not bool):
            complete(None, "INVALID_ARGUMENT")
            return
        if not enabled or not metered and self._options["allowMetered"]:
            self._stop_auto()
        if not metered:
            self._metered_revoked.set()
        self._save(complete, autoDownload=enabled, allowMetered=metered)

    def _stop_auto(self):
        if self._purpose == "AUTO":
            self._stop()
            self._received = 0
            self._set("IDLE")

    def policy_changed(self, state):
        if self._purpose == "AUTO" and not self._allowed(state, self._options, self._version):
            self._stop_auto()
        self.select(state)

    def action(self, tag, action):
        if self._closed or not self._version or tag != "windows-v" + self._version:
            return False
        if action == "CANCEL":
            if self.confirming:
                self.abort_install()
                return True
            if self._purpose not in {"AUTO", "DOWNLOAD", "ONCE"} and self._status != "CONFIRM_METERED":
                return False
            self._stop()
            self._received = 0
            self._set("CANCELLED")
            self._save(handledVersion=self._version)
            return True
        if (not self._settings_ready or not self._owner._settings_ready
                or self._task is not None or self.confirming or self._owner._running):
            return False
        if action == "INSTALL" and self._verified:
            if not self._prompt.begin(self._verified, self._confirmed, self.abort_install):
                self._set("READY", "BUSY")
            else:
                self._start("INSTALL")
            return True
        if action == "REMOVE" and self._verified:
            self._start("REMOVE")
            return True
        if self._verified or self._owner._status != "UPDATE_AVAILABLE":
            return False
        if action == "DOWNLOAD" or (action == "ALLOW_ONCE" and self._status == "CONFIRM_METERED"):
            self._start("ONCE" if action == "ALLOW_ONCE" else "DOWNLOAD")
            return True
        return False

    def _stop(self):
        if self._task is not None:
            self._task.set()
        self._task, self._purpose = None, ""

    def _start(self, purpose, attempt=""):
        task = self._task = Event()
        self._metered_revoked = Event()
        self._purpose = purpose
        target, saved = self._version, self._verified
        if purpose == "INSTALL":
            self._set("RECHECKING")
        elif purpose == "REMOVE":
            self._set("REMOVING")
        elif purpose == "INSPECT" and target:
            self._set("INSPECTING")
        elif purpose != "INSPECT":
            self._received = 0
            self._set("PREPARING")
        self._pool.submit(self._run, task, purpose, target, saved, attempt, self._total, self._metered_revoked)

    def _run(self, task, purpose, version, saved, attempt, expected_size, metered_revoked):
        value, error = None, "NONE"
        try:
            if task.is_set():
                return
            if purpose == "INSTALL":
                value = self._client.recheck(saved, cancel=task)
            elif purpose == "REMOVE":
                self._client.remove(version)
            elif purpose == "INSPECT":
                value = self._client.inspect(version, cancel=task)
            else:
                if purpose == "AUTO":
                    value = self._client.inspect(version, cancel=task)
                if value is None:
                    value = self._download(task, purpose, version, attempt, expected_size, metered_revoked)
            if value is not None and value.package.version != version:
                raise DownloadError("INVALID")
        except DownloadError as failure:
            error = failure.code
        except UpdateStateError:
            error = "SETTINGS"
        except Exception:
            error = "INVALID"
        if not task.is_set():
            try:
                self._done.emit(task, value, error)
            except RuntimeError:
                pass

    def _download(self, task, purpose, version, attempt, expected_size, metered_revoked):
        check, policy = self._store.download_settings()
        metered = check["enabled"] and policy["autoDownload"] and policy["allowMetered"]
        next_check = 0.0

        def progress(phase, received, total):
            nonlocal next_check
            if task.is_set():
                raise DownloadError("CANCELLED")
            # 多窗口共同使用一个设置文件。长下载期间也要尊重另一窗口的撤销。
            if (purpose == "AUTO" or metered and purpose == "DOWNLOAD") and time.monotonic() >= next_check:
                state, current = self._store.download_settings()
                if not current["allowMetered"]:
                    metered_revoked.set()
                if purpose == "AUTO" and (self._available(state, self._owner._version) != version
                        or not self._allowed(state, current, version)
                        or metered and not current["allowMetered"]):
                    raise DownloadError("CANCELLED")
                next_check = time.monotonic() + 1
            self._progress.emit(task, phase, received, total)

        if self._available(check, self._owner._version) != version:
            raise DownloadError("UNAVAILABLE")
        if purpose == "AUTO" and (check["attemptId"] != attempt or not self._allowed(check, policy, version)):
            raise DownloadError("CANCELLED")
        return self._client.download(version, allow_metered=metered, allow_once=purpose == "ONCE",
                                     automatic=purpose == "AUTO", expected_size=expected_size,
                                     metered_revoked=metered_revoked,
                                     cancel=task, progress=progress)

    @Slot(object, str, int, int)
    def _on_progress(self, task, phase, received, total):
        if task is not self._task or phase not in {"PREPARING", "DOWNLOADING", "VERIFYING"}:
            return
        if 0 <= received <= total <= MAX_WINDOWS_BYTES:
            self._received, self._total = received, total or self._total
            self._set(phase)

    @Slot(object, object, str)
    def _on_done(self, task, value, error):
        if self._closed or task is not self._task:
            return
        purpose = self._purpose
        self._task, self._purpose = None, ""
        if error != "NONE":
            if error == "SETTINGS":
                self.settings_unavailable()
                return
            if purpose == "INSTALL":
                self._prompt.dismiss()
            if error == "METERED":
                self._set("WAITING_NETWORK" if purpose == "AUTO" else "CONFIRM_METERED", error)
            elif self._verified and error not in {"INVALID", "EXPIRED", "UNAVAILABLE"}:
                self._set("READY", error)
            else:
                self._verified = None
                self._set("FAILED", error)
            return
        self._verified = value
        if purpose == "INSTALL":
            if value is None or not self._prompt.ready(value):
                self.abort_install()
            else:
                self._set("CONFIRMING")
        elif purpose == "REMOVE":
            self._received = 0
            self._set("IDLE")
            self._save(handledVersion=self._version)
        elif value is not None:
            self._received = self._total = value.package.size
            self._set("READY")
            if self._options["handledVersion"] != self._version:
                self._save(handledVersion=self._version)
        elif purpose == "INSPECT" and self._status == "INSPECTING":
            self._set("IDLE")
        elif purpose != "INSPECT":
            self._set("FAILED", "INVALID")

    def abort_install(self):
        if self.confirming:
            self._stop()
            self._prompt.dismiss()
            self._set("READY" if self._verified else "IDLE")

    def _confirmed(self, request):
        if (self._closed or self._status != "CONFIRMING" or not self._verified
                or request.download != self._verified):
            return
        self._handoff = request
        try:
            self._prompt.request_exit()
        finally:
            if not self._closed:
                self._handoff = None
                self.abort_install()

    def take_install(self):
        request, self._handoff = self._handoff, None
        if not self._closed or request is None:
            return None
        try:
            self._store.download_settings(pendingVersion=request.download.package.version)
        except UpdateStateError:
            # 安装结果提示是辅助信息，不能在重启时拿它再次启动安装。
            pass
        return request

    def close(self):
        self._closed = True
        self._stop()
        if self._prompt is not None:
            self._prompt.dismiss()
        if self._pool is not None:
            self._pool.shutdown(wait=False, cancel_futures=True)
