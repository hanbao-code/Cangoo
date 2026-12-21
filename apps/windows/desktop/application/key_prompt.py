"""改密中断后的原生提示。只呈现控制器核定的状态，不持有文件能力。"""

from __future__ import annotations

from pathlib import Path

from PySide6.QtCore import QEvent, QSize, Qt, Signal
from PySide6.QtGui import QColor, QFont, QKeyEvent, QKeySequence, QTextOption
from PySide6.QtWidgets import (
    QDialog, QFrame, QGraphicsDropShadowEffect, QGridLayout, QHBoxLayout, QLabel, QLayout,
    QLineEdit, QPlainTextEdit, QPushButton, QSizePolicy, QToolButton, QVBoxLayout, QWidget,
)

from desktop.host.focus_visibility import NativeFocusVisibilityController
from desktop.host.resources import application_icon
from desktop.ui_font_scale import normalize_ui_font_scale, scaled_font_pixel_size


_STATES = {
    "OLD": (
        ("请用原密码连接", "Use your original password"),
        ("上次改密没有完成。原库仍在原位置，点“继续连接”后用原密码打开。",
         "The password change did not finish. Select Continue and open the original vault with its original password."),
    ),
    "NEW": (
        ("请用新密码连接", "Use your new password"),
        ("改密后的库已放回原位置，旧副本还没删掉。\n点“继续连接”后输入新密码，或点“重试清理”删除旧副本。",
         "The new vault is in place. Select Continue to sign in with the new password, "
         "or Retry cleanup to remove the old copy."),
    ),
    "CHANGED": (
        ("密码库内容有变化", "Vault contents changed"),
        ("当前文件可能包含后续修改。请用当前有效的主密码连接，小仓不会用旧副本覆盖它。",
         "This vault may contain later edits. Use its current master password. Cangoo will not overwrite the file."),
    ),
    "MISSING": (
        ("改密中断，找不到原密码库", "Original vault not found"),
        ("原路径下没有可连接的密码库。请先检查存储设备和路径，小仓不会在这里新建空库。",
         "The password change was interrupted. Check the drive and path. Cangoo will not create an empty vault here."),
    ),
    "UNKNOWN": (
        ("无法确认改密结果", "Password change unconfirmed"),
        ("无法确认哪份密码库有效。小仓会保留现有文件，不会自动覆盖或删除。",
         "Cangoo could not confirm which vault is valid. All files will stay in place."),
    ),
    "BUSY": (
        ("密码库正在使用", "Vault in use"),
        ("请等待其他小仓窗口完成改密，或关闭占用文件的程序后重试。",
         "Wait for the other Cangoo window to finish, or close the app using the files and try again."),
    ),
    "SAVED": (
        ("已另存并核对副本", "Copy saved and verified"),
        ("原件已保留。刚才输入的密码只用于核对副本。\n点“使用另存的库”，再输入改密前的主密码，就能打开这份副本。",
         "The originals are untouched. Your password was used only to verify the copy. "
         "Select Use saved copy and enter the original password again to open it."),
    ),
    "CLEANED": (
        ("改密副本已清理", "Copies removed"),
        ("刚才验证了当前库能打开，已删除改密留下的副本。\n密码库仍处于锁定状态。点“继续连接”后，请再输入当前密码。",
         "Cangoo verified the current vault and removed the leftover copies. The vault is still locked. "
         "Select Continue and enter its current password to open it."),
    ),
    "UNSUPPORTED": (
        ("此位置无法安全改密", "Cannot change the password here"),
        ("仅支持通过权限检查的本机 NTFS 位置，包括可移动盘。请在受保护的 NTFS 位置恢复加密备份，核对资料后再改密。",
         "Use a local NTFS drive that passes the permission checks. Removable NTFS drives are supported. "
         "Restore a backup to a protected NTFS location and verify the data before changing the password."),
    ),
    "PENDING": (
        ("请先核对上次改密", "Review the previous change"),
        ("请先锁定并重新选择原库，核对文件后再重试清理。旧副本可能仍能用原密码打开。",
         "Lock the vault and select it again to review the files and retry cleanup. "
         "The original password may still open a copy."),
    ),
    "BLOCKED": (
        ("未能修改主密码", "Password not changed"),
        ("原库没有修改。\n请检查磁盘空间和文件权限，关闭占用密码库的程序后再试。",
         "The original vault is unchanged. Check disk space and file permissions, then close any app using the vault and try again."),
    ),
}

_BUSY = {
    "CHECKING": ("正在检查上次改密…", "Checking the last password change…"),
    "VERIFYING": ("正在验证主密码…", "Verifying the master password…"),
    "SAVING": ("正在另存并核对副本…", "Saving and checking the copy…"),
    "CLEANING": ("正在核对并清理副本…", "Checking and removing copies…"),
}

_ERRORS = {
    "AUTH_FAILED_RETRY_2": ("主密码不正确，还可尝试 2 次。", "Incorrect master password. 2 attempts left."),
    "AUTH_FAILED_RETRY_1": ("主密码不正确，还可尝试 1 次。", "Incorrect master password. 1 attempt left."),
    "LOCKED_OUT": ("这份密码库已锁定。请在锁定期结束后重试。",
                   "This vault is locked. Try again after the lock period ends."),
    "CANCELLED": ("已取消，原件已保留。", "Cancelled. The originals are untouched."),
    "OCCUPIED": ("该位置已有文件。请重新验证并选择空闲位置。",
                 "A file already exists there. Verify again and choose an unused location."),
    "DATABASE_SPACE_INSUFFICIENT": ("磁盘空间不足。请腾出空间后重试。",
                                    "Not enough disk space. Free some space and try again."),
    "DATABASE_IO_FAILED": ("无法读写文件。请检查权限和文件占用后重试。",
                           "Check file permissions and close apps using the files, then try again."),
    "CLEANUP_PENDING": ("有文件被占用或无法核实。请解除占用后重试，保留不明文件。",
                        "Some files are busy or unverified. Close other apps and retry. Keep any unknown files."),
    "DATABASE_INVALID": ("无法核实文件，请保留原件，不要覆盖。",
                         "Could not verify the files. Keep the originals and do not overwrite them."),
    "INTERNAL_FAILURE": ("操作未完成。请保留原件，稍后重试。",
                         "Could not finish. Keep the originals and try again later."),
    "INVALID_ARGUMENT": ("主密码最多 1024 个字符，不能包含空字符。",
                         "Use at most 1,024 characters with no null characters."),
}


class _RecoveryFocus(NativeFocusVisibilityController):
    def eventFilter(self, watched, event):  # noqa: N802
        # 按住回车打开输入页时，连发按键不能替用户提交合法空密码。
        if (event.type() == QEvent.Type.KeyPress and isinstance(event, QKeyEvent)
                and event.isAutoRepeat() and event.key() in {Qt.Key.Key_Return, Qt.Key.Key_Enter}
                and isinstance(watched, QWidget) and watched.window() is self.parent()):
            return True
        return super().eventFilter(watched, event)


class _PasswordInput(QLineEdit):
    composition_finished = Signal()
    composing = False

    def inputMethodEvent(self, event):  # noqa: N802
        if not self.isVisible() or not self.isEnabled():
            event.ignore()
            return
        # 只记录是否尚在选字，不持有输入法的预编辑内容。
        previous = self.composing
        self.composing = bool(event.preeditString())
        super().inputMethodEvent(event)
        if previous and not self.composing:
            self.composition_finished.emit()

    def keyPressEvent(self, event):  # noqa: N802
        if event.matches(QKeySequence.StandardKey.Copy) or event.matches(QKeySequence.StandardKey.Cut):
            event.accept()
            return
        super().keyPressEvent(event)


class KeyRecoveryDialog(QDialog):
    """使用 show() 非阻塞展示。提交信号仅传意图，密码由原生槽同步取走。"""

    submit = Signal(str)

    def __init__(self, host, language: str, theme: str, scale: str, path: Path):
        super().__init__(host, Qt.WindowType.Dialog | Qt.WindowType.FramelessWindowHint)
        self.setWindowModality(Qt.WindowModality.ApplicationModal)
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground)
        self.setWindowIcon(application_icon())
        self._en = language == "EN"
        self._scale = normalize_ui_font_scale(scale)
        self._action = ""
        self._state = None
        self._busy = True
        self._style(theme == "DARK")
        root = QGridLayout(self)
        root.setContentsMargins(30, 24, 30, 36)
        root.setSizeConstraint(QLayout.SizeConstraint.SetFixedSize)
        # 透明窗口反复显隐字段时，投影缓存可能漏绘文字。只给同尺寸空层加阴影。
        shadow_base = QFrame(self)
        shadow_base.setObjectName("shadow")
        shadow_base.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents)
        shadow = QGraphicsDropShadowEffect(shadow_base)
        shadow.setBlurRadius(28 * self.devicePixelRatioF())
        shadow.setOffset(0, 6 * self.devicePixelRatioF())
        shadow.setColor(QColor(0, 0, 0, 140) if theme == "DARK" else QColor(53, 35, 99, 64))
        shadow_base.setGraphicsEffect(shadow)
        root.addWidget(shadow_base, 0, 0)
        card = QFrame(self)
        card.setObjectName("card")
        card.setFixedWidth({"110": 530, "125": 578}.get(self._scale, 500))
        root.addWidget(card, 0, 0)
        panel = QVBoxLayout(card)
        panel.setContentsMargins(0, 0, 0, 0)
        panel.setSpacing(0)
        content = QVBoxLayout()
        content.setContentsMargins(24, 22, 24, 22)
        content.setSpacing(12)
        panel.addLayout(content)
        content.addLayout(self._heading())
        self.full_path = QPlainTextEdit()
        self.full_path.setReadOnly(True)
        self.full_path.setWordWrapMode(QTextOption.WrapMode.WrapAnywhere)
        self.full_path.setAccessibleName(self._text("完整路径", "Full path"))
        self._font(self.full_path, 13)
        self.full_path.setFixedHeight(self.full_path.fontMetrics().lineSpacing() * 4 + 16)
        content.addWidget(self.full_path)
        # 除去内边距、图标、关闭按钮和间距，给不同 DPI 的字形取整留余量。
        self._path_space = card.width() - 48 - 44 - 14 - 28 - 14 - 8
        self.set_path(path)
        self.body = self._label("body", 14)
        self.warning = self._label("warning", 13)
        content.addWidget(self.body)
        content.addWidget(self.warning)
        self.password = _PasswordInput()
        self.password.setObjectName("password")
        self.password.composition_finished.connect(self._input_hint)
        self.password.setEchoMode(QLineEdit.EchoMode.Password)
        self.password.setInputMethodHints(
            Qt.InputMethodHint.ImhHiddenText | Qt.InputMethodHint.ImhSensitiveData
            | Qt.InputMethodHint.ImhNoPredictiveText | Qt.InputMethodHint.ImhNoAutoUppercase
        )
        self.password.setContextMenuPolicy(Qt.ContextMenuPolicy.PreventContextMenu)
        self.password.setAcceptDrops(False)
        self.password.setDragEnabled(False)
        self._font(self.password, 15)
        self.password.setFixedHeight(46 if self._scale == "125" else 40)
        content.addWidget(self.password)
        self.feedback = self._label("feedback", 13)
        self.feedback.setMinimumHeight(self.feedback.fontMetrics().lineSpacing())
        content.addWidget(self.feedback)
        divider = QFrame()
        divider.setObjectName("divider")
        divider.setFixedHeight(1)
        panel.addWidget(divider)
        footer = QHBoxLayout()
        footer.setContentsMargins(24, 16, 24, 16)
        footer.setSpacing(10)
        panel.addLayout(footer)
        self.cancel = self._button("cancel", self.reject)
        self.cancel.setDefault(True)
        footer.addStretch(1)
        footer.addWidget(self.cancel)
        self.back = self._button("back", self._back, self._text("返回", "Back"))
        self.restore = self._button("restore", lambda: self._begin("RESTORE"), self._text("另存改密前副本", "Save original as…"))
        self.clean = self._button("clean", lambda: self._begin("CLEAN"), self._text("重试清理", "Retry cleanup"))
        self.proceed = self._button("proceed", self.accept)
        self.confirm = self._button("confirm", self._submit)
        for button in (self.back, self.restore, self.clean, self.proceed, self.confirm):
            footer.addWidget(button)
        self.focus_ring = _RecoveryFocus(
            self, lambda: (self.details, self.full_path, self.cancel, self.restore,
                           self.clean, self.proceed, self.back, self.password, self.confirm),
            effective_theme=theme, default_action=self.reject,
            focused_target_action=self._activate, parent=self,
        )
        self.set_busy("CHECKING")

    def _text(self, zh, en):
        return en if self._en else zh

    def _font(self, widget, size, bold=False):
        font = QFont(self.font())
        font.setFamilies(["Segoe UI", "Microsoft YaHei UI"] if self._en else ["Microsoft YaHei UI", "Segoe UI"])
        font.setPixelSize(scaled_font_pixel_size(size, self._scale))
        if bold:
            font.setWeight(QFont.Weight.DemiBold)
        widget.setFont(font)

    def _label(self, name, size):
        label = QLabel()
        label.setObjectName(name)
        label.setTextFormat(Qt.TextFormat.PlainText)
        label.setWordWrap(True)
        self._font(label, size, name == "title")
        return label

    def _button(self, name, action, text=""):
        button = QPushButton(text)
        button.setObjectName(name)
        button.setAutoDefault(False)
        button.setFixedHeight(40 if self._scale == "125" else 36)
        button.setProperty("pdmFocusRadius", 8)
        self._font(button, 14, True)
        button.clicked.connect(action)
        return button

    def _heading(self):
        row = QHBoxLayout()
        row.setSpacing(14)
        icon = QLabel()
        icon.setPixmap(self.windowIcon().pixmap(QSize(44, 44), self.devicePixelRatioF()))
        icon.setFixedSize(44, 44)
        row.addWidget(icon)
        heading = QVBoxLayout()
        heading.setSpacing(4)
        self.title = self._label("title", 18)
        heading.addWidget(self.title)
        location = QHBoxLayout()
        location.setSpacing(6)
        self.path_label = self._label("path", 13)
        self.path_label.setWordWrap(False)
        self.path_label.setSizePolicy(QSizePolicy.Policy.Ignored, QSizePolicy.Policy.Preferred)
        location.addWidget(self.path_label, 1)
        self.details = QToolButton()
        self.details.setObjectName("details")
        self.details.setCheckable(True)
        self.details.setProperty("pdmFocusRadius", 6)
        self._font(self.details, 13, True)
        self.details.toggled.connect(self._show_path)
        location.addWidget(self.details)
        heading.addLayout(location)
        row.addLayout(heading, 1)
        close = QToolButton()
        close.setObjectName("close")
        close.setAccessibleName(self._text("关闭", "Close"))
        close.setText("×")
        self._font(close, 22)
        close.setFixedSize(28, 28)
        close.setFocusPolicy(Qt.FocusPolicy.NoFocus)
        close.clicked.connect(self.reject)
        row.addWidget(close, 0, Qt.AlignmentFlag.AlignTop)
        return row

    def _style(self, dark):
        surface, edge = ("#252640", "#40425f") if dark else ("#ffffff", "#ded8eb")
        title, muted = ("#e2e4f0", "#b5b7cc") if dark else ("#2d2640", "#6b6480")
        body, field = ("#d6d8e8", "#1c1d34") if dark else ("#514964", "#faf8ff")
        accent, hover = ("#6366f1", "#7c7ff5") if dark else ("#8b5cf6", "#7c3aed")
        secondary, raised = ("#323452", "#414363") if dark else ("#f1edf8", "#e6e0f2")
        warning, error = ("#ffce85", "#ffadad") if dark else ("#935300", "#b52d40")
        link = "#b5b7ff" if dark else "#6d28d9"
        self.setStyleSheet(
            f"QFrame#card,QFrame#shadow{{background:{surface};border:1px solid {edge};border-radius:14px;}}"
            f"QFrame#divider{{background:{edge};border:0;}}"
            f"QLabel{{color:{body};background:transparent;}}"
            f"QLabel#title{{color:{title};}}QLabel#path{{color:{muted};}}"
            f"QLabel#warning{{color:{warning};}}QLabel#feedback{{color:{muted};}}"
            f"QLabel#feedback[error=true]{{color:{error};}}"
            f"QLineEdit,QPlainTextEdit{{color:{title};background:{field};border:1px solid {edge};border-radius:8px;}}"
            "QLineEdit{padding:0 10px;lineedit-password-mask-delay:0;}"
            f"QLineEdit:focus,QPlainTextEdit:focus{{border:1px solid {accent};}}"
            f"QToolButton{{background:transparent;color:{muted};border:0;border-radius:6px;}}"
            f"QToolButton#details{{color:{link};padding:1px 4px;}}"
            f"QToolButton:hover{{background:{secondary};color:{title};}}"
            f"QPushButton{{padding:0 12px;background:{secondary};color:{title};border:0;border-radius:8px;}}"
            f"QPushButton:hover{{background:{raised};}}QPushButton:pressed{{background:{edge};}}"
            f"QPushButton#proceed,QPushButton#confirm,QPushButton#restore[primary=true]{{background:{accent};color:white;}}"
            f"QPushButton#proceed:hover,QPushButton#confirm:hover,QPushButton#restore[primary=true]:hover{{background:{hover};}}"
            f"QPushButton#confirm:disabled,QPushButton#back:disabled{{background:{secondary};color:{muted};}}"
        )

    def set_path(self, path: Path) -> None:
        text = str(path)
        self.full_path.setPlainText(text)
        self.path_label.setAccessibleName(text)
        self.details.setChecked(False)
        self._show_path(False)
        metrics = self.path_label.fontMetrics()
        clipped = metrics.horizontalAdvance(text) > self._path_space
        self.details.setVisible(clipped)
        width = self._path_space - self.details.sizeHint().width() - 6 if clipped else self._path_space
        self.path_label.setText(metrics.elidedText(text, Qt.TextElideMode.ElideMiddle, width))

    def _show_path(self, expanded):
        self.details.setText(self._text("收起", "Hide") if expanded else self._text("查看", "View"))
        self.details.setAccessibleName(
            self._text("收起完整路径", "Hide full path") if expanded else self._text("查看完整路径", "View full path")
        )
        self.full_path.setVisible(expanded)

    def resizeEvent(self, event):  # noqa: N802
        super().resizeEvent(event)
        if self.isVisible():
            self._center()

    def showEvent(self, event):  # noqa: N802
        super().showEvent(event)
        self._center()

    def _center(self):
        if self.parentWidget() is not None:
            area = self.screen().availableGeometry()
            center = self.parentWidget().window().frameGeometry().center()
            corner = center - self.rect().center()
            self.move(max(area.left(), min(corner.x(), area.right() - self.width() + 1)),
                      max(area.top(), min(corner.y(), area.bottom() - self.height() + 1)))

    def _heading_text(self, text):
        self.setWindowTitle(text)
        self.title.setText(text)

    @staticmethod
    def _style_flag(widget, name, enabled):
        if widget.property(name) != enabled:
            widget.setProperty(name, enabled)
            widget.style().unpolish(widget)
            widget.style().polish(widget)

    def _feedback(self, text, *, error=False):
        self.feedback.setText(text)
        self._style_flag(self.feedback, "error", error)
        self.feedback.show()

    def _controls(self, *, can_open=False, can_restore=False, can_clean=False):
        editing = bool(self._action)
        for widget in (self.password, self.back, self.confirm):
            widget.setVisible(editing)
            widget.setEnabled(editing and not self._busy)
        self.restore.setVisible(can_restore)
        self._style_flag(self.restore, "primary", can_restore and not can_open)
        self.clean.setVisible(can_clean)
        self.proceed.setVisible(can_open)
        dismiss = not (self._busy or editing or can_open or can_restore or can_clean)
        self.cancel.setText(self._text("知道了", "Got it") if dismiss else self._text("取消", "Cancel"))
        self.feedback.hide()
        (self.password if editing and not self._busy else self.cancel).setFocus()

    def set_state(self, kind: str, can_open: bool, can_restore: bool, can_clean: bool) -> None:
        self.clear_secrets()
        self._action = ""
        self._busy = False
        if kind not in _STATES or kind in {"BUSY", "BLOCKED", "PENDING", "UNSUPPORTED"}:
            can_open = can_restore = can_clean = False
        if kind in {"SAVED", "CLEANED"}:
            can_restore = can_clean = False
        self._state = kind, can_open, can_restore, can_clean
        title, body = _STATES.get(kind, _STATES["UNKNOWN"])
        self._heading_text(self._text(*title))
        self.body.setText(self._text(*body))
        self.body.show()
        warning = ""
        if kind == "OLD":
            warning = self._text(
                "工作副本还在。原密码或新密码为空时，副本可能没有主密码保护。",
                "A working copy remains. It may be unprotected if either password was blank.",
            )
        elif kind == "NEW":
            warning = self._text(
                "原密码仍可能打开旧副本。原密码为空时，旧副本没有主密码保护。",
                "The original password may still open the old copy. If it was blank, that copy is unprotected.",
            )
        elif kind == "CHANGED":
            warning = self._text(
                "原密码仍可能打开旧副本。\n原密码或新密码为空时，遗留副本可能没有主密码保护。",
                "The original password may still open an old copy. If either password was blank, a copy may be unprotected.",
            )
        elif can_restore:
            warning = self._text(
                "可先验证改密前的副本，再另存到新位置。副本不含后续修改。",
                "Verify the original copy and save it elsewhere. It does not include later edits.",
            )
        elif kind in {"UNKNOWN", "MISSING"}:
            warning = self._text(
                "请用原电脑和原 Windows 账号重试。若仍无法核对，可将已有的加密备份导入另一份新库。",
                "Retry on the original PC with the same Windows account. If needed, import an encrypted backup into a separate vault.",
            )
        self.warning.setText(warning)
        self.warning.setVisible(bool(warning))
        self.proceed.setText(self._text("使用另存的库", "Use saved copy") if kind == "SAVED"
                             else self._text("继续连接", "Continue"))
        self._controls(can_open=can_open, can_restore=can_restore, can_clean=can_clean)

    def _begin(self, action):
        button = self.restore if action == "RESTORE" else self.clean
        if self._busy or self._action or not button.isVisible():
            return
        self.clear_secrets()
        self._action = action
        if action == "RESTORE":
            self._heading_text(self._text("另存改密前副本", "Save the original copy"))
            self.body.setText(self._text(
                "请输入改密前的主密码，核对这份副本能否打开。\n验证通过后请另选文件名。原件会保留，副本不含后续修改。",
                "Verify your original master password, then choose an unused location. The originals stay in place. "
                "The copy does not include later edits.",
            ))
            self.password.setAccessibleName(self._text("改密前的主密码", "Original master password"))
            self.confirm.setText(self._text("验证并选择位置", "Verify and choose location"))
        else:
            self._heading_text(self._text("清理改密副本", "Remove leftover copies"))
            self.body.setText(self._text(
                "请输入当前有效的主密码，确认这份库能打开。\n验证通过后只删除本次改密留下的副本，保留当前密码库。",
                "Enter the current master password to delete copies left by this change. The current vault will stay in place.",
            ))
            self.password.setAccessibleName(self._text("当前有效的主密码", "Current master password"))
            self.confirm.setText(self._text("验证并清理", "Verify and remove"))
        self.password.setPlaceholderText(self.password.accessibleName())
        self.warning.hide()
        self._controls()
        self._input_hint()

    def _input_hint(self):
        if self._action and not self._busy:
            self._feedback(self._text("没有设置主密码时请留空。", "Leave blank if no password was set."))

    def _back(self):
        if self._action and not self._busy:
            self.set_state(*self._state)

    def set_busy(self, text_code: str) -> None:
        self.clear_secrets()
        self._busy = True
        self._controls()
        text = self._text(*_BUSY[text_code])
        if self._action:
            self._feedback(text)
        else:
            self._heading_text(text)
            self.body.hide()
            self.warning.hide()

    def show_error(self, code: str) -> None:
        self.clear_secrets()
        self._busy = False
        if self._action and code != "LOCKED_OUT":
            self._controls()
        else:
            self._action = ""
            self._heading_text(self._text("无法继续", "Cannot continue"))
            self.body.hide()
            self.warning.hide()
            self._controls()
        self._feedback(self._text(*_ERRORS.get(code, _ERRORS["INTERNAL_FAILURE"])), error=True)

    def _activate(self, widget):
        if widget is self.password:
            self._submit()
        elif widget is not self.full_path:
            widget.click()
        return True

    def _submit(self):
        if self._busy or not self._action or not self.confirm.isVisible():
            return
        if self.password.composing:
            self.password.setFocus()
            self._feedback(self._text("请先完成输入法选字。", "Finish composing the password first."), error=True)
            return
        value = self.password.text()
        try:
            if "\x00" in value or len(value) > 1024 or len(value.encode("utf-8")) > 4096:
                self.show_error("INVALID_ARGUMENT")
                return
        except UnicodeError:
            self.show_error("INVALID_ARGUMENT")
            return
        finally:
            value = ""
        self._busy = True
        self.confirm.setEnabled(False)
        try:
            self.submit.emit(self._action)
        finally:
            self.clear_secrets()

    def take_password(self) -> str:
        value = self.password.text()
        self.clear_secrets()
        return value

    def clear_secrets(self) -> None:
        # setText 同时清除撤销历史，回退和关闭不能找回刚才的输入。
        self.password.composing = False
        self.password.setText("")

    def keyPressEvent(self, event):  # noqa: N802
        if event.key() == Qt.Key.Key_F4 and event.modifiers() & Qt.KeyboardModifier.AltModifier:
            event.accept()
            self.reject()
            return
        super().keyPressEvent(event)

    def accept(self) -> None:
        if not self._busy and not self._action and self.proceed.isVisible():
            super().accept()

    def done(self, result):
        self.clear_secrets()
        self.focus_ring.dispose()
        super().done(result)

    def hideEvent(self, event):  # noqa: N802
        self.clear_secrets()
        super().hideEvent(event)
