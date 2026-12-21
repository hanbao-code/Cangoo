"""原生窗口持有唯一更新确认。网页只能请求查看，不能代替用户点击确认。"""

from __future__ import annotations

from html import escape
import time

from PySide6.QtCore import QPointF, QRectF, QSize, Qt, QTimer
from PySide6.QtGui import QColor, QFont, QPainter, QPen, QPixmap, QTextOption
from PySide6.QtWidgets import (
    QApplication, QDialog, QFrame, QGraphicsDropShadowEffect, QHBoxLayout,
    QLabel, QLayout, QPlainTextEdit, QPushButton, QSizePolicy, QToolButton, QVBoxLayout,
)

from desktop.host.focus_visibility import NativeFocusVisibilityController
from desktop.host.resources import application_icon
from desktop.ui_font_scale import normalize_ui_font_scale, scaled_font_pixel_size

from .update_install import InstallRequest, detect_installation


def _status_icon(size, ratio, color, verified):
    """与界面文字一起缩放，避免依赖系统字体中是否有对应符号。"""
    image = QPixmap(round(size * ratio), round(size * ratio))
    image.setDevicePixelRatio(ratio)
    image.fill(Qt.GlobalColor.transparent)
    with QPainter(image) as painter:
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        painter.scale(size / 18, size / 18)
        painter.setPen(QPen(QColor(color), 1.6, Qt.PenStyle.SolidLine,
                            Qt.PenCapStyle.RoundCap, Qt.PenJoinStyle.RoundJoin))
        painter.drawEllipse(QRectF(1.6, 1.6, 14.8, 14.8))
        if verified:
            painter.drawLine(QPointF(5.6, 9.3), QPointF(8, 11.7))
            painter.drawLine(QPointF(8, 11.7), QPointF(12.5, 6.7))
        else:
            painter.drawLine(QPointF(9, 5), QPointF(9, 9))
            painter.drawLine(QPointF(9, 9), QPointF(12, 10.5))
    return image


class _InstallDialog(QDialog):
    """独立的原生确认卡。复核前后只更新状态，默认操作始终为稍后。"""

    def __init__(self, host, language, theme, scale, installation, target):
        super().__init__(host, Qt.WindowType.Dialog | Qt.WindowType.FramelessWindowHint)
        self.setWindowModality(Qt.WindowModality.ApplicationModal)
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground)
        self.setWindowIcon(application_icon())
        self.english = en = language == "en"
        self.dark = theme == "DARK"
        self.scale = scale
        self.portable = installation.scope == "portable"
        self.location = None
        self.setWindowTitle("Update Cangoo" if en else "更新小仓")
        self._apply_theme()
        panel = self._card()
        content = QVBoxLayout()
        content.setContentsMargins(24, 22, 24, 22)
        content.setSpacing(0)
        panel.addLayout(content)
        content.addLayout(self._heading(installation, target))
        content.addSpacing(18)
        if self.portable:
            self._add_location(content, installation.directory)
            lines = (("Save your changes and back up important data.",
                      "Cangoo will lock your vault, exit and reopen after the update.") if en else
                     ("请先保存修改并备份重要资料。", "小仓会锁定密码库并退出，更新后自动重新打开。"))
        else:
            lines = (("Save your changes and back up important data.",
                      "Cangoo will lock your vault and exit. Reopen the app after installation.") if en else
                     ("请先保存修改并备份重要资料。", "小仓会锁定密码库并退出，安装后请重新打开。"))
        for index, line in enumerate(lines):
            if index:
                content.addSpacing(6)
            label = QLabel(line)
            self._font(label, 14)
            label.setWordWrap(True)
            content.addWidget(label)
        divider = QFrame()
        divider.setObjectName("divider")
        divider.setFixedHeight(1)
        panel.addWidget(divider)
        panel.addLayout(self._actions())
        self.later.setFocus()
        self.set_verified(False)
        self.focus_ring = NativeFocusVisibilityController(
            self, lambda: (self.later, self.install, self.location) if self.portable else (self.later, self.install),
            effective_theme=theme,
            default_action=self.reject, focused_target_action=self._activate, parent=self,
        )

    def _apply_theme(self):
        dark = self.dark
        surface, edge = ("#252640", "#40425f") if dark else ("#ffffff", "#ded8eb")
        title, muted = ("#e2e4f0", "#b5b7cc") if dark else ("#2d2640", "#6b6480")
        body = "#d6d8e8" if dark else "#514964"
        accent, hover = ("#6366f1", "#7c7ff5") if dark else ("#8b5cf6", "#7c3aed")
        secondary, raised = ("#323452", "#414363") if dark else ("#f1edf8", "#e6e0f2")
        inactive, dim = ("#383b5b", "#a5a7ba") if dark else ("#e9e4f3", "#827a96")
        self.setStyleSheet(
            f"QFrame#card{{background:{surface};border:1px solid {edge};border-radius:14px;}}"
            f"QFrame#divider{{background:{edge};border:0;}}"
            f"QLabel{{color:{body};background:transparent;}}"
            f"QLabel#title{{color:{title};}}QLabel#versions,QLabel#status{{color:{muted};}}"
            f"QPlainTextEdit#location{{color:{title};background:{secondary};padding:7px 10px;"
            f"border:1px solid {secondary};border-radius:7px;}}"
            f"QPlainTextEdit#location:focus{{border-color:{accent};}}"
            f"QPlainTextEdit#location QScrollBar:vertical{{width:8px;background:{secondary};}}"
            f"QPlainTextEdit#location QScrollBar::handle:vertical{{min-height:16px;background:{dim};border-radius:4px;}}"
            "QPlainTextEdit#location QScrollBar::add-line:vertical,"
            "QPlainTextEdit#location QScrollBar::sub-line:vertical{height:0;}"
            "QPlainTextEdit#location QScrollBar::add-page:vertical,"
            "QPlainTextEdit#location QScrollBar::sub-page:vertical{background:transparent;}"
            f"QToolButton{{background:transparent;color:{muted};border:0;border-radius:7px;}}"
            f"QToolButton:hover{{background:{secondary};color:{title};}}"
            f"QPushButton{{padding:0 16px;background:{secondary};color:{title};border:0;border-radius:8px;}}"
            f"QPushButton:hover{{background:{raised};}}QPushButton:pressed{{background:{edge};}}"
            f"QPushButton#install{{background:{accent};color:white;}}"
            f"QPushButton#install:hover{{background:{hover};}}"
            f"QPushButton#install:pressed{{background:{'#4f46e5' if dark else '#6d28d9'};}}"
            f"QPushButton#install:disabled{{background:{inactive};color:{dim};}}"
        )

    def _card(self):
        layout = QVBoxLayout(self)
        layout.setContentsMargins(30, 24, 30, 36)
        layout.setSizeConstraint(QLayout.SizeConstraint.SetFixedSize)
        card = QFrame(self)
        card.setObjectName("card")
        self.card_width = ({"110": 508, "125": 536}.get(self.scale, 480) if self.portable
                           else {"110": 456, "125": 480}.get(self.scale, 440))
        card.setFixedWidth(self.card_width)
        shadow = QGraphicsDropShadowEffect(card)
        shadow.setBlurRadius(28 * self.devicePixelRatioF())
        shadow.setOffset(0, 6 * self.devicePixelRatioF())
        shadow.setColor(QColor(0, 0, 0, 140) if self.dark else QColor(53, 35, 99, 64))
        card.setGraphicsEffect(shadow)
        layout.addWidget(card)
        panel = QVBoxLayout(card)
        panel.setContentsMargins(0, 0, 0, 0)
        panel.setSpacing(0)
        return panel

    def _heading(self, installation, target):
        en = self.english
        highlight = "#b5b7ff" if self.dark else "#7c3aed"
        header = QHBoxLayout()
        header.setSpacing(14)
        icon = QLabel()
        icon.setPixmap(self.windowIcon().pixmap(QSize(44, 44), self.devicePixelRatioF()))
        icon.setFixedSize(44, 44)
        header.addWidget(icon, 0, Qt.AlignmentFlag.AlignVCenter)
        heading = QVBoxLayout()
        heading.setSpacing(4)
        text = QLabel(self.windowTitle())
        text.setObjectName("title")
        self._font(text, 18, bold=True)
        heading.addWidget(text)
        scope = (("All users" if en else "所有用户") if installation.scope == "machine"
                 else ("Current user" if en else "当前用户"))
        if self.portable:
            scope = "Portable" if en else "便携版"
        versions = QLabel()
        versions.setObjectName("versions")
        self._font(versions, 13)
        versions.setTextFormat(Qt.TextFormat.RichText)
        versions.setText(f'{escape(installation.version)} &nbsp;→&nbsp; '
                         f'<b style="color:{highlight}">{escape(target)}</b> &nbsp;·&nbsp; {scope}')
        versions.setWordWrap(True)
        heading.addWidget(versions)
        header.addLayout(heading, 1)
        close = QToolButton()
        close.setObjectName("close")
        close.setAccessibleName("Close" if en else "关闭")
        close.setText("×")
        self._font(close, 22)
        close.setFixedSize(28, 28)
        close.setFocusPolicy(Qt.FocusPolicy.NoFocus)
        close.clicked.connect(self.reject)
        header.addWidget(close, 0, Qt.AlignmentFlag.AlignTop)
        return header

    def _add_location(self, content, directory):
        label = QLabel("Only the portable copy in this folder will be updated." if self.english
                       else "只更新这个文件夹中的便携版。")
        self._font(label, 14)
        label.setWordWrap(True)
        content.addWidget(label)
        content.addSpacing(8)
        # 目录只从原生身份取得，不进入网页。完整路径按纯文本换行，较长时可滚动查看。
        self.location = path = QPlainTextEdit()
        path.setObjectName("location")
        path.setReadOnly(True)
        path.setAcceptDrops(False)
        path.setTextInteractionFlags(Qt.TextInteractionFlag.TextSelectableByMouse |
                                     Qt.TextInteractionFlag.TextSelectableByKeyboard)
        path.setTabChangesFocus(True)
        path.setWordWrapMode(QTextOption.WrapMode.WrapAnywhere)
        path.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        path.setAccessibleName("Portable folder" if self.english else "便携版所在文件夹")
        path.document().setDocumentMargin(0)
        self._font(path, 13)
        path.setPlainText(str(directory))
        metrics = path.fontMetrics()
        width = self.card_width - 48 - 2 - 22 - 12
        lines = min(3, 1 + metrics.horizontalAdvance(str(directory)) // width)
        path.setFixedHeight(metrics.lineSpacing() * lines + (16 if lines == 3 else 20))
        content.addWidget(path)
        content.addSpacing(14)

    def _actions(self):
        en = self.english
        footer = QHBoxLayout()
        footer.setContentsMargins(24, 16, 24, 16)
        footer.setSpacing(0)
        self.indicator = QLabel()
        self.status = QLabel()
        self.status.setObjectName("status")
        self.status.setSizePolicy(QSizePolicy.Policy.Ignored, QSizePolicy.Policy.Preferred)
        self._font(self.status, 13)
        footer.addWidget(self.indicator)
        footer.addSpacing(6)
        footer.addWidget(self.status, 1)
        footer.addSpacing(10)
        self.later = QPushButton("Later" if en else "稍后")
        self.install = QPushButton("Exit and install" if en else "退出并安装")
        if self.portable:
            self.install.setText("Exit and update" if en else "退出并更新")
        self.install.setObjectName("install")
        for button in (self.later, self.install):
            self._font(button, 14, bold=True)
            button.setFixedHeight(40 if self.scale == "125" else 36)
            button.setProperty("pdmFocusRadius", 8)
            button.setAutoDefault(False)
        if self.portable:
            self.later.setMinimumWidth(self.later.fontMetrics().horizontalAdvance("Cancel" if en else "取消") + 34)
        footer.addWidget(self.later)
        footer.addSpacing(10)
        footer.addWidget(self.install)
        self.later.clicked.connect(self.reject)
        self.later.setDefault(True)
        return footer

    def _font(self, widget, size, *, bold=False):
        font = QFont(self.font())
        font.setFamilies(["Segoe UI", "Microsoft YaHei UI"] if self.english else ["Microsoft YaHei UI", "Segoe UI"])
        font.setPixelSize(scaled_font_pixel_size(size, self.scale))
        if bold:
            font.setWeight(QFont.Weight.DemiBold)
        widget.setFont(font)

    @staticmethod
    def _activate(button):
        if not isinstance(button, QPushButton):
            return False
        button.click()
        return True

    def set_verified(self, verified):
        if verified:
            color = "#56d6a5" if self.dark else "#087658"
            text = "Installer verified" if self.english else "已核对安装包"
            if self.portable:
                text = "Ready to update" if self.english else "已准备好更新"
        else:
            color = "#b5b7cc" if self.dark else "#6b6480"
            text = "Checking…" if self.english else "正在复核…"
        if self.portable:
            if verified:
                self.later.setText("Later" if self.english else "稍后")
            else:
                self.later.setText("Cancel" if self.english else "取消")
        self.status.setText(text)
        size = scaled_font_pixel_size(17, self.scale)
        self.indicator.setPixmap(_status_icon(size, self.devicePixelRatioF(), color, verified))
        self.install.setEnabled(verified)


class UpdatePrompt:
    def __init__(self, runtime, paths, installation):
        self._runtime = runtime
        self._host = runtime._host
        self._paths = paths
        self._installation = installation
        self._dialog = None
        self._install = None
        self._epochs = None
        self._download = None
        self._confirm = None
        self._cancel = None
        self._deadline = 0.0
        self._request = None
        self._checking = False

    def _current_epochs(self):
        return self._runtime.active_page_epoch, self._runtime.active_session_epoch

    def _eligible(self):
        runtime, host = self._runtime, self._host
        transfer = getattr(host, "_m4_direct_transfer", None)
        return (runtime.attached and runtime.active_page_epoch > 0
                and not host.m4_power_rebind_pending() and not host._m4_power_suspended
                and host._transfer_lock_monitor_ready() and host.isVisible() and not host.isMinimized()
                and not host._exit_cleanup_started and not host._tray_hide_settling
                and runtime.adapter.editor_occupancy is None
                and runtime.adapter.pending_operation_count == 0
                and not getattr(runtime.adapter, "pending_key_recovery", False)
                and not getattr(getattr(runtime, "key_recovery", None), "busy", False)
                and runtime.backup_window.window is None
                and (transfer is None or transfer.window is None)
                and runtime.bridge.pending_change_key_token is None
                and detect_installation(self._paths, self._installation.version) == self._installation)

    def begin(self, download, confirm, cancel):
        if (self._dialog is not None or not self._host.isActiveWindow()
                or QApplication.activeModalWidget() is not None or not self._eligible()):
            return False
        self._epochs = self._current_epochs()
        self._download, self._confirm, self._cancel = download, confirm, cancel
        self._language = "en" if self._runtime._settings_language == "EN" else "zh"
        theme = "LIGHT" if getattr(self._runtime, "_settings_effective_theme", None) == "LIGHT" else "DARK"
        scale = normalize_ui_font_scale(getattr(self._runtime, "_settings_ui_font_scale", None))
        self._dialog = dialog = _InstallDialog(
            self._host, self._language, theme, scale, self._installation, download.package.version,
        )
        self._install = dialog.install
        self._install.clicked.connect(lambda: self._accept(dialog))
        dialog.rejected.connect(lambda: self._reject(dialog))
        # 确认页长期闲置时不沿用旧的在线核验结果。
        timeout = QTimer(dialog)
        timeout.setSingleShot(True)
        timeout.timeout.connect(dialog.reject)
        timeout.start(120_000)
        self._deadline = time.monotonic() + 120
        dialog.show()
        return True

    def _unchanged(self, download):
        return (self._dialog is not None and self._dialog.isVisible()
                and self._epochs == self._current_epochs() and self._download == download
                and time.monotonic() < self._deadline and self._eligible())

    def ready(self, download):
        if self._request is not None or not self._unchanged(download):
            return False
        self._dialog.set_verified(True)
        return True

    def progress(self, done, total):
        """准备阶段的真实展开字节只在这张确认卡上展示，不与 ZIP 下载进度混用。"""
        dialog = self._dialog
        if (dialog is None or not dialog.portable or dialog.install.isEnabled() or self._request is not None
                or type(done) is not int or type(total) is not int or not 0 <= done <= total or not total):
            return
        if done == total:
            text = "Verifying files…" if dialog.english else "正在核对文件…"
        else:
            percent = done * 100 // total
            text = f"Preparing {percent}%" if dialog.english else f"正在准备 {percent}%"
        dialog.status.setText(text)

    def _accept(self, dialog):
        # 旧窗口在 deleteLater 生效前仍可能送达点击，不能授权随后打开的新窗口。
        if dialog is not self._dialog or self._request is not None:
            return
        if (not self._install.isEnabled() or not dialog.isActiveWindow()
                or QApplication.activeModalWidget() is not dialog or not self._unchanged(self._download)):
            dialog.reject()
            return
        request = InstallRequest(self._installation, self._download, self._language)
        confirm = self._confirm
        if dialog.portable:
            # 保留同一张卡和取消入口。一次点击只允许本次请求去做最后的在线复核。
            self._request = request
            dialog.set_verified(False)
            dialog.status.setText("Final check…" if dialog.english else "退出前复核…")
            dialog.later.setFocus()
        else:
            self.dismiss()
        confirm(request)

    def _request_active(self, request):
        dialog = self._dialog
        return (dialog is not None and request is not None and request is self._request
                and dialog.isActiveWindow() and QApplication.activeModalWidget() is dialog
                and self._unchanged(request.download))

    def start_final_check(self, request):
        if self._checking or not self._request_active(request):
            return False
        self._checking = True
        return True

    def finish_final_check(self, request):
        if not self._checking or request is not self._request:
            return False
        eligible = self._request_active(request)
        self.dismiss()
        return eligible

    def _reject(self, dialog):
        if self._dialog is dialog:
            cancel = self._cancel
            self.dismiss()
            cancel()

    def dismiss(self):
        dialog, self._dialog = self._dialog, None
        self._install = None
        self._epochs = self._download = self._confirm = self._cancel = None
        self._request = None
        self._checking = False
        if dialog is not None:
            dialog.focus_ring.dispose()
            dialog.hide()
            dialog.deleteLater()

    def request_exit(self):
        self._host.request_exit()
