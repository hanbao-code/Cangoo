"""改密中断的原生复核。密码只交给同一数据库工作线程，网页只能拿到普通选库票据。"""

from __future__ import annotations

import errno
from pathlib import Path
import threading
import time

from PySide6.QtCore import QObject, Qt, QTimer, Signal
from PySide6.QtWidgets import QApplication, QDialog, QFileDialog

from core.database_resources import DatabaseOperationCancelled, DatabaseSpaceError
from core.key_files import UnsafeVolume
from core.key_recovery import (
    InvalidRecoveryPassword, authenticate_recovery, inspect_recovery, retry_cleanup, save_recovery,
)
from core.security import SecurityStateCommitError
from desktop.host.security_lifecycle import SecurityCleanupPhase
from .key_prompt import KeyRecoveryDialog


class _Locked(Exception):
    pass


class KeyRecoveryController(QObject):
    """同一时刻只处理一个原生选库请求。关闭、挂起和页面重建撤销本次意图。"""

    _completed = Signal(object)

    def __init__(self, runtime, paths):
        super().__init__(runtime)
        self._runtime = runtime
        self._paths = paths
        self._host = runtime._host
        self._security = runtime.adapter._security
        self._dialog = None
        self._chooser = None
        self._worker = None
        self._grant = None
        self._callback = None
        self._stop = threading.Event()
        self._page = 0
        self._path = None
        self._selected = None
        self._completed.connect(self._done, Qt.ConnectionType.QueuedConnection)
        runtime.adapter.bind_key_review(self.begin)
        security = self._host.security
        security.register(SecurityCleanupPhase.STOP_ACTIVITY, "m4.key_review.stop", lambda _ctx: self.stop())
        security.register(SecurityCleanupPhase.CONCEAL_RENDERER, "m4.key_review.dismiss", lambda _ctx: self.dismiss())
        security.register(SecurityCleanupPhase.CLEAR_NATIVE_SECRETS, "m4.key_review.settle", lambda _ctx: self.settle())

    @property
    def busy(self):
        return self._dialog is not None or self._worker is not None

    def _current(self):
        return (self._dialog is not None and not self._stop.is_set()
                and self._runtime.attached and self._runtime.active_page_epoch == self._page
                and self._runtime.active_session_epoch == 0 and time.monotonic() < self._deadline
                and not self._host._exit_cleanup_started and not self._host._m4_power_suspended)

    def _show(self, path, page, callback):
        self._path = path
        self._page = page
        self._selected = path
        self._callback = callback
        self._stop = threading.Event()
        self._deadline = time.monotonic() + 300
        self._dialog = dialog = KeyRecoveryDialog(
            self._host, self._runtime._settings_language, self._runtime._settings_effective_theme,
            self._runtime._settings_ui_font_scale, path,
        )
        dialog.submit.connect(self._submit)
        dialog.finished.connect(lambda code: self._closed(dialog, code))
        expiry = QTimer(dialog)
        expiry.setSingleShot(True)
        expiry.timeout.connect(dialog.reject)
        expiry.start(300_000)
        return dialog

    def begin(self, path, page, callback):
        if (self.busy or not self._runtime.attached or self._runtime.active_page_epoch != page
                or self._runtime.active_session_epoch or not self._host.isVisible() or self._host.isMinimized()
                or self._host._exit_cleanup_started or self._host._m4_power_suspended
                or QApplication.activeModalWidget() or not self._host.ensure_m4_power_protection()):
            callback(None)
            return
        dialog = self._show(path, page, callback)
        dialog.show()
        self._start("CHECKING", self._inspect, path)

    def show_change_failure(self, _request, page, session, code, *_args):
        if code not in {"CHANGE_KEY_FAILED_UNCHANGED", "CANCELLED"}:
            return
        path, issue = self._runtime.adapter.take_key_change_notice()
        if (not issue or not path or self.busy or not self._runtime.attached
                or not session or self._runtime.active_page_epoch != page
                or self._runtime.active_session_epoch != session or not self._host.isVisible()
                or self._host._m4_power_suspended or self._host._exit_cleanup_started):
            return
        dialog = self._show(path, page, None)
        dialog.set_state(issue if issue in {"PENDING", "UNSUPPORTED"} else "BLOCKED", False, False, False)
        dialog.show()

    def _check_lock(self, path):
        value = str(path)
        if (self._security.commit_pending_authentication_lock(value) is not None
                or self._security.get_lock_until_unix_ms(value, strict=True) > 0):
            raise _Locked

    def _inspect(self, path, cancel):
        self._check_lock(path)
        return "REVIEW", inspect_recovery(path, should_cancel=cancel)

    def _verify(self, path, action, password, operation, cancel):
        self._check_lock(path)
        try:
            grant = authenticate_recovery(path, password, restore=action == "RESTORE",
                                          operation=operation, should_cancel=cancel)
            self._check_lock(path)
            if not grant.restore:
                return self._apply(grant, None, cancel, password=password)
            return action, grant
        except InvalidRecoveryPassword:
            # 副本不能获得独立的三次机会，也不能通过另存重置原库计数。
            state = self._security.record_authentication_failure(str(path))
            if state.locked_until_unix_ms:
                raise _Locked
            return f"AUTH_FAILED_RETRY_{state.remaining_attempts}", None
        finally:
            password = ""

    def _apply(self, grant, destination, cancel, *, password=None):
        def authorize():
            self._check_lock(grant.target)
            return not cancel()

        if grant.restore:
            save_recovery(grant, destination, should_cancel=cancel, authorize=authorize)
            return "SAVED", destination
        if retry_cleanup(grant, password=password, should_cancel=cancel, authorize=authorize):
            return "CLEANED", grant.target
        return "CLEANUP_PENDING", None

    @staticmethod
    def _run(action, arguments, stop, deadline):
        def cancelled():
            return stop.is_set() or time.monotonic() >= deadline

        try:
            if cancelled():
                return "CANCELLED", None
            return action(*arguments, cancelled)
        except _Locked:
            return "LOCKED_OUT", None
        except DatabaseOperationCancelled:
            return "CANCELLED", None
        except FileExistsError:
            return "OCCUPIED", None
        except DatabaseSpaceError:
            return "DATABASE_SPACE_INSUFFICIENT", None
        except UnsafeVolume:
            return "UNSUPPORTED", None
        except OSError as exc:
            if exc.errno == errno.ENOSPC or getattr(exc, "winerror", 0) in (39, 112):
                return "DATABASE_SPACE_INSUFFICIENT", None
            return "DATABASE_IO_FAILED", None
        except SecurityStateCommitError:
            return "INTERNAL_FAILURE", None
        except Exception:
            return "DATABASE_INVALID", None

    def _start(self, label, action, *args):
        if self._worker is not None or not self._current():
            return
        self._dialog.set_busy(label)
        self._worker = self._runtime.adapter._submit_worker(
            self._run, action, args, self._stop, self._deadline,
        )
        self._worker.add_done_callback(self._completed.emit)

    def _submit(self, action):
        if (not self._current() or self._worker or self._chooser
                or action not in {"RESTORE", "CLEAN"} or not self._dialog.isActiveWindow()
                or QApplication.activeModalWidget() is not self._dialog):
            self.dismiss()
            return
        self._start("VERIFYING" if action == "RESTORE" else "CLEANING", self._verify, self._path, action,
                    self._dialog.take_password(), self._operation)

    def _done(self, worker):
        if worker is not self._worker:
            return
        self._worker = None
        if not self._current():
            self.dismiss()
            return
        try:
            code, value = worker.result()
        except Exception:
            code, value = "INTERNAL_FAILURE", None
        if code == "REVIEW":
            self._operation = value.operation
            # 旧副本可能只是暂时占用。允许用户释放占用后重试，删除仍需重新认证并逐个核实。
            retry = value.can_clean or value.kind in {"OLD", "NEW", "CHANGED"}
            self._dialog.set_state(value.kind, value.can_open, value.can_restore, retry)
        elif code == "RESTORE":
            self._choose_destination(value)
        elif code in {"SAVED", "CLEANED"}:
            self._selected = value
            self._dialog.set_path(value)
            self._dialog.set_state(code, True, False, False)
        elif code == "UNSUPPORTED":
            self._dialog.set_state(code, False, False, False)
        else:
            self._dialog.show_error(code)

    def _choose_destination(self, grant):
        self._grant = grant
        self._chooser = chooser = QFileDialog(self._dialog)
        english = self._runtime._settings_language == "EN"
        chooser.setWindowTitle("Save original vault as" if english else "另存改密前的密码库")
        chooser.setDirectory(str(self._path.parent))
        chooser.setNameFilter("Vault (*.db)" if english else "密码库 (*.db)")
        chooser.setDefaultSuffix("db")
        chooser.setAcceptMode(QFileDialog.AcceptMode.AcceptSave)
        chooser.setFileMode(QFileDialog.FileMode.AnyFile)
        # 任何同名目标都要拒绝，不显示会误导用户的覆盖确认。
        chooser.setOption(QFileDialog.Option.DontConfirmOverwrite)
        chooser.selectFile("recovered.db")
        chooser.finished.connect(lambda result: self._chosen(chooser, result))
        chooser.open()

    def _chosen(self, chooser, result):
        if chooser is not self._chooser:
            return
        self._chooser = None
        grant, self._grant = self._grant, None
        selected = chooser.selectedFiles()
        chooser.deleteLater()
        if not self._current():
            self.dismiss()
            return
        if result != QDialog.DialogCode.Accepted or len(selected) != 1:
            self._dialog.show_error("CANCELLED")
            return
        try:
            path = Path(selected[0])
            if not self._paths.database_candidate_syntax_is_safe(path):
                raise ValueError
            path = self._paths.normalize_database_candidate(path)
            if path == grant.target or not self._paths.allows_new_database(path):
                self._dialog.show_error("OCCUPIED" if path.exists() else "DATABASE_IO_FAILED")
                return
        except (ValueError, OSError, RuntimeError):
            self._dialog.show_error("DATABASE_IO_FAILED")
            return
        self._start("SAVING", self._apply, grant, path)

    def _closed(self, dialog, code):
        if dialog is not self._dialog:
            return
        accepted = code == QDialog.DialogCode.Accepted and self._current() and not self._worker
        callback, self._callback = self._callback, None
        self._stop.set()
        self._dialog = None
        self._grant = None
        chooser, self._chooser = self._chooser, None
        if chooser is not None:
            chooser.reject()
            chooser.deleteLater()
        dialog.deleteLater()
        if callback is not None:
            callback(self._selected if accepted else None)

    def stop(self):
        self._stop.set()

    def dismiss(self):
        self.stop()
        if self._dialog is not None:
            self._dialog.reject()

    def settle(self):
        """先撤权并遮蔽再等待工作线程。工作线程不等 GUI 回调。"""
        worker, self._worker = self._worker, None
        if worker is not None and not worker.cancel():
            worker.result()
