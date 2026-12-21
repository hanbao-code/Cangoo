"""设备级下载任务。网页只收到公开状态和字节计数，文件留在原生层。"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
import sys
from threading import Event, Lock
import time

from PySide6.QtCore import QObject, Signal, Slot, Qt

from .update_download import DownloadError, UpdateDownloader
from .update_feed import parse_version
from . import update_install
from .update_key import UPDATE_PUBLIC_KEY
from .update_manifest import MAX_WINDOWS_BYTES
from .update_state import download_defaults, UpdateStateError


def installed_updates(runtime, paths, current_version):
    """正式身份与部署位置都可确认时才创建下载端口。便携不合格时仍保留手动入口。"""
    portable = update_install.is_portable(paths)
    manual = (None, None) if portable else None
    if not UPDATE_PUBLIC_KEY or getattr(sys, "_cangoo_official_updates", False) is not True:
        return manual
    installation = update_install.detect_installation(paths, current_version)
    if installation is None or (installation.scope == "portable") != portable:
        return manual
    from .update_prompt import UpdatePrompt

    if portable:
        client = UpdateDownloader(
            installation.cache_root, UPDATE_PUBLIC_KEY, current_version, installation=installation,
            validate=lambda: update_install.detect_installation(paths, current_version) == installation,
        )
    else:
        client = UpdateDownloader(paths.security_file.parent.parent / "Updates", UPDATE_PUBLIC_KEY, current_version)
    return (
        client,
        UpdatePrompt(runtime, paths, installation),
    )


class UpdatePackages(QObject):
    """网络和文件校验只经单个专用线程。取消立即撤销结果资格。"""

    _progress = Signal(object, str, object, object)
    _done = Signal(object, object, str)
    _updated = Signal(bool, str)

    def __init__(self, owner, services):
        super().__init__(owner)
        self._owner = owner
        self._store = owner._store
        self._client, self._prompt = services or (None, None)
        self.portable = services is not None and (
            self._client is None or getattr(self._client, "portable", False) is True
        )
        self._installation = self._client.installation if self.portable and self._client else None
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="update") if self._client else None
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
        self._preparation_lock = Lock()
        self._prepared = None
        self._final_request = None
        self._report_update = self._installation is not None
        self._probing = self._report_update
        self._launch_error = "NONE"
        self._closed = False
        self._progress.connect(self._on_progress, Qt.ConnectionType.QueuedConnection)
        self._done.connect(self._on_done, Qt.ConnectionType.QueuedConnection)
        self._updated.connect(self._on_updated, Qt.ConnectionType.QueuedConnection)
        if self._report_update:
            self._pool.submit(self._check_updated)

    @property
    def confirming(self):
        return self._status in {"RECHECKING", "CONFIRMING"}

    def manual_check_started(self):
        self._report_update = False
        if self._status == "UPDATED":
            self._status = "IDLE"
        if self._launch_error != "NONE" and not self._probing and self._task is None:
            self._probing = True
            self._pool.submit(self._check_updated)

    def _check_updated(self):
        # 只有当前实例、实际版本和已提交结果都经过原生核实后才给出更新完成提示。
        try:
            updated, error = update_install.portable_updated(self._installation) is True, "NONE"
        except DownloadError as failure:
            updated, error = False, failure.code
        except Exception:
            updated, error = False, "INVALID"
        try:
            self._updated.emit(updated, error)
        except RuntimeError:
            pass

    @Slot(bool, str)
    def _on_updated(self, updated, error):
        if self._closed:
            return
        self._probing = False
        if self._launch_error != "NONE" and self._error == self._launch_error:
            self._status, self._error = "IDLE", "NONE"
        self._launch_error = error
        if error != "NONE":
            self._status, self._error = "FAILED", error
        elif updated and self._report_update and not self._version:
            self._status, self._error = "UPDATED", "NONE"
        self._resume_selection()
        self._owner._publish()

    def snapshot(self):
        kind = "PORTABLE" if self.portable else "INSTALLER" if self._client is not None else "MANUAL"
        status = self._status
        if self._installation is not None and (not self._settings_ready or self._probing) and status == "IDLE":
            status = "INSPECTING"
        # 展开大小只在本机准备窗显示，不让网页把展开字节当成需下载的流量。
        preparing = self.portable and status == "RECHECKING"
        return {
            "packageKind": kind,
            "canDownload": self._client is not None and self._settings_ready and not self._probing,
            "autoDownload": self._options["autoDownload"],
            "allowMetered": self._options["allowMetered"],
            "packageStatus": status, "packageError": self._error,
            "packageReceived": 0 if preparing else self._received,
            "packageTotal": 0 if preparing else self._total,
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
            if error is not None:
                self.settings_unavailable()
                return
            _, self._options = value
            self._settings_ready = True
            if self._error == "SETTINGS":
                self._status, self._error = ("READY" if self._verified else "IDLE"), "NONE"
            if not self.portable and self._options["pendingVersion"] == self._owner._version:
                self._status = "UPDATED"
                self._save(pendingVersion="")
            self._resume_selection()
            self._owner._publish()

        self._owner._storage(self._download_settings, loaded)

    def _resume_selection(self):
        if self._probing or not self._settings_ready:
            return
        pending, self._pending_check = self._pending_check, None
        state = self._owner._state
        fresh = bool(pending and state and state["attemptId"] == pending[0])
        self.select(state, initial=True, fresh=fresh, size=pending[1] if fresh else 0)

    def _download_settings(self, **changes):
        if self._installation is not None:
            return self._store.download_settings(portable_root=self._installation.cache_root, **changes)
        return self._store.download_settings(**changes)

    @staticmethod
    def _available(state, current_version):
        result = state and state["lastResult"]
        version = result["version"] if result else ""
        return version if version and parse_version(version) > parse_version(current_version) else ""

    def select(self, state, *, fresh=False, size=0, initial=False):
        if self._closed or self._client is None:
            return
        if not self._settings_ready or self._probing:
            if fresh:
                self._pending_check = state["attemptId"], size
                if not self._settings_ready:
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
        if (fresh and type(size) is int and 0 < size <= MAX_WINDOWS_BYTES and not self._verified
                and self._purpose in {"", "INSPECT"}):
            self._total = size
        if self._launch_error != "NONE":
            self._status, self._error = "FAILED", self._launch_error
            return
        if not version and not initial:
            return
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

        self._owner._storage(lambda: self._download_settings(**changes), saved)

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
        if (not self._settings_ready or self._probing or not self._owner._settings_ready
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

    def _take_preparation(self):
        with self._preparation_lock:
            prepared, self._prepared = self._prepared, None
            return prepared

    def _discard(self):
        self._final_request = None
        prepared = self._take_preparation()
        if prepared is not None:
            self._pool.submit(update_install.discard_preparation, prepared)

    def _prepare(self, task, download):
        next_report = 0.0

        def report(done, total):
            nonlocal next_report
            if task.is_set():
                raise DownloadError("CANCELLED")
            now = time.monotonic()
            if now >= next_report or done == total:
                self._progress.emit(task, "RECHECKING", done, total)
                next_report = now + 0.1

        prepared = update_install.prepare_portable(self._installation, download, cancel=task, progress=report)
        if prepared is None:
            raise DownloadError("INVALID")
        # 撤销可能发生于后台完成到 GUI 收到结果之间。锁只交接对象，不执行磁盘操作。
        with self._preparation_lock:
            if not task.is_set() and self._prepared is None:
                self._prepared = prepared
                return
        update_install.discard_preparation(prepared)
        raise DownloadError("CANCELLED")

    def _start(self, purpose, attempt=""):
        task = self._task = Event()
        self._metered_revoked = Event()
        self._purpose = purpose
        target, saved = self._version, self._verified
        if purpose in {"INSTALL", "FINAL"}:
            self._set("RECHECKING")
        elif purpose == "REMOVE":
            self._set("REMOVING")
        elif purpose == "INSPECT" and target:
            self._set("INSPECTING")
        elif purpose != "INSPECT":
            self._received = 0
            self._set("PREPARING")
        if task is self._task and not self._closed:
            self._pool.submit(self._run, task, purpose, target, saved, attempt, self._total, self._metered_revoked)

    def _run(self, task, purpose, version, saved, attempt, expected_size, metered_revoked):
        value, error = None, "NONE"
        try:
            if task.is_set():
                return
            if self._launch_error != "NONE":
                # 未解决的恢复只允许用户主动复查，不沿用旧下载意图。
                if purpose not in {"DOWNLOAD", "ONCE"}:
                    raise DownloadError(self._launch_error)
                update_install.portable_updated(self._installation)
                if task.is_set():
                    return
            if purpose in {"INSTALL", "FINAL"}:
                value = self._client.recheck(saved, cancel=task)
                if value is None or value != saved:
                    raise DownloadError("INVALID")
                if self.portable and purpose == "INSTALL" and not task.is_set():
                    self._prepare(task, value)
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
        check, policy = self._download_settings()
        metered = check["enabled"] and policy["autoDownload"] and policy["allowMetered"]
        next_check = 0.0

        def progress(phase, received, total):
            nonlocal next_check
            if task.is_set():
                raise DownloadError("CANCELLED")
            # 多窗口共同使用一个设置文件。长下载期间也要尊重另一窗口的撤销。
            if (purpose == "AUTO" or metered and purpose == "DOWNLOAD") and time.monotonic() >= next_check:
                state, current = self._download_settings()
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

    @Slot(object, str, object, object)
    def _on_progress(self, task, phase, received, total):
        if task is not self._task or type(received) is not int or type(total) is not int:
            return
        if self.portable and phase == "RECHECKING" and self._purpose == "INSTALL":
            if 0 <= received <= total:
                self._prompt.progress(received, total)
            return
        if phase not in {"PREPARING", "DOWNLOADING", "VERIFYING"}:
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
            if purpose in {"INSTALL", "FINAL"}:
                self._discard()
                self._prompt.dismiss()
            if error == "METERED":
                self._set("WAITING_NETWORK" if purpose == "AUTO" else "CONFIRM_METERED", error)
            elif self.portable and error == "RECOVERY":
                self._launch_error = error
                self._verified = None
                self._set("FAILED", error)
            elif self._verified and error not in {"INVALID", "EXPIRED", "UNAVAILABLE"}:
                self._set("READY", error)
            else:
                self._verified = None
                self._set("FAILED", error)
            return
        self._launch_error = "NONE"
        self._verified = value
        if purpose == "INSTALL":
            if value is None or not self._prompt.ready(value):
                self.abort_install()
            else:
                self._set("CONFIRMING")
        elif purpose == "FINAL":
            request = self._final_request
            if (request is None or request.download != value or value.expired()
                    or not self._prompt.finish_final_check(request)):
                self.abort_install()
                return
            self._final_request = None
            prepared = self._take_preparation()
            if prepared is None:
                self.abort_install()
                return
            self._exit(replace(request, prepared=prepared))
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
            self._discard()
            self._prompt.dismiss()
            self._set("READY" if self._verified else "IDLE")

    def _confirmed(self, request):
        if (self._closed or self._status != "CONFIRMING" or not self._verified
                or request.download != self._verified):
            return
        if self.portable:
            if request.installation != self._installation or not self._prompt.start_final_check(request):
                self.abort_install()
                return
            self._final_request = request
            self._start("FINAL")
            return
        self._exit(request)

    def _exit(self, request):
        self._handoff = request
        try:
            self._prompt.request_exit()
        finally:
            if not self._closed:
                self._handoff = None
                if self.portable:
                    self._pool.submit(update_install.discard_preparation, request.prepared)
                self.abort_install()

    def take_install(self):
        if not self._closed:
            return None
        request, self._handoff = self._handoff, None
        if request is None:
            return None
        if self.portable:
            return request
        try:
            self._store.download_settings(pendingVersion=request.download.package.version)
        except UpdateStateError:
            # 安装结果提示是辅助信息，不能在重启时拿它再次启动安装。
            pass
        return request

    def abandon_install(self):
        request, self._handoff = self._handoff, None
        if self.portable and request is not None:
            update_install.discard_preparation(request.prepared)

    def close(self):
        self._closed = True
        self._stop()
        self._discard()
        if self._prompt is not None:
            self._prompt.dismiss()
        if self._pool is not None:
            # 已撤权的下载在入口即返回。不能一并丢掉排队中的准备区回收任务。
            self._pool.shutdown(wait=False, cancel_futures=not self.portable)
