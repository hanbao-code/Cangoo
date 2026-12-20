"""后台下载专用的公开发行请求。网络费用不明确时只允许用户单次确认。"""

from __future__ import annotations

from contextlib import contextmanager
import ctypes
from ctypes import wintypes
import re
from threading import Event
import time
from uuid import UUID

from PySide6.QtCore import QCoreApplication, QEventLoop, QTimer, QUrl
from PySide6.QtNetwork import QNetworkAccessManager, QNetworkReply, QNetworkRequest

from .update_feed import API_VERSION, READ_CHUNK_BYTES, RELEASES_API, USER_AGENT


class DownloadError(Exception):
    """只向控制器返回固定类别，不携带请求、令牌网址或本机路径。"""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


@contextmanager
def network_cost():
    """复用当前工作线程的 INetworkCostManager，读取系统默认网络的费用标志。"""
    ole = ctypes.WinDLL("ole32")
    ole.CoInitializeEx.argtypes = [ctypes.c_void_p, wintypes.DWORD]
    ole.CoUninitialize.argtypes, ole.CoUninitialize.restype = [], None
    ole.CoCreateInstance.argtypes = [
        ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.c_void_p,
        ctypes.POINTER(ctypes.c_void_p),
    ]
    manager = ctypes.c_void_p()
    init = ole.CoInitializeEx(None, 0)
    try:
        # 线程已由宿主以另一种单元模型初始化时不改变其模型和引用计数。
        if init in (0, 1, -2147417850):  # RPC_E_CHANGED_MODE
            clsid = UUID("DCB00C01-570F-4A9B-8D69-199FDBA5723B").bytes_le
            iid = UUID("DCB00008-570F-4A9B-8D69-199FDBA5723B").bytes_le
            if ole.CoCreateInstance(clsid, None, 5, iid, ctypes.byref(manager)) != 0:
                manager = ctypes.c_void_p()
        get_cost = ctypes.WINFUNCTYPE(
            ctypes.c_long, ctypes.POINTER(wintypes.DWORD), ctypes.c_void_p,
        )(3, "GetCost")

        def current() -> int:
            if manager:
                value = wintypes.DWORD()
                try:
                    if get_cost(manager, ctypes.byref(value), None) == 0:
                        return value.value
                except OSError:
                    pass
            return 0

        yield current
    finally:
        if manager:
            ctypes.WINFUNCTYPE(wintypes.ULONG)(2, "Release")(manager)
        if init in (0, 1):
            ole.CoUninitialize()


def _asset_redirect(location: bytes) -> QUrl:
    # 只允许附件 API 的一次直接分发跳转。域名、端口和路径一并限定。
    if len(location) > 8192 or not re.fullmatch(
        rb"https://(?:release-assets|objects)\.githubusercontent\.com(?::443)?/"
        rb"github-production-release-asset(?:-[a-z0-9]+)?/[0-9]+/[a-zA-Z0-9_.-]+"
        rb"(?:\?[^\x00-\x20\x7f-\xff#\\]+)?", location,
    ):
        raise DownloadError("INVALID")
    url = QUrl.fromEncoded(location, QUrl.ParsingMode.StrictMode)
    if not url.isValid() or url.path().rsplit("/", 1)[-1] in {".", ".."}:
        raise DownloadError("INVALID")
    return url


def _request(url: QUrl, *, asset: bool, redirected: bool) -> QNetworkRequest:
    request = QNetworkRequest(url)
    request.setRawHeader(b"Accept", b"application/octet-stream" if asset else b"application/vnd.github+json")
    request.setRawHeader(b"Accept-Encoding", b"identity")
    request.setRawHeader(b"User-Agent", USER_AGENT)
    if not redirected:
        request.setRawHeader(b"X-GitHub-Api-Version", API_VERSION)
    attr = QNetworkRequest.Attribute
    for key in (attr.CookieLoadControlAttribute, attr.CookieSaveControlAttribute, attr.AuthenticationReuseAttribute):
        request.setAttribute(key, QNetworkRequest.LoadControl.Manual)
    request.setAttribute(attr.UseCredentialsAttribute, False)
    request.setAttribute(attr.CacheLoadControlAttribute, QNetworkRequest.CacheLoadControl.AlwaysNetwork)
    request.setAttribute(attr.CacheSaveControlAttribute, False)
    request.setAttribute(attr.RedirectPolicyAttribute, QNetworkRequest.RedirectPolicy.ManualRedirectPolicy)
    request.setTransferTimeout(10_000)
    return request


class GitHubDownload:
    """仅在工作线程创建并使用。取消、费用变化和超时在等待数据期间仍生效。"""

    def __init__(self, cancel):
        if QCoreApplication.instance() is None:
            raise DownloadError("NETWORK")
        self._cancel = cancel
        self._manager = QNetworkAccessManager()
        # 不接管系统认证、不询问账号。只留拒绝标记，避免在 Qt 认证回调中重入网络栈。
        denied = self._denied = Event()
        self._manager.authenticationRequired.connect(lambda *_: denied.set())
        self._manager.proxyAuthenticationRequired.connect(lambda *_: denied.set())
        self._deadline = time.monotonic() + 40

    def get(self, suffix: str, limit: int, *, consume=None, guard=None) -> bytes:
        asset = suffix.startswith("assets/")
        url = QUrl(f"{RELEASES_API}/{suffix}")
        if consume is not None:
            self._deadline = time.monotonic() + 1800
        for redirected in (False, True):
            self._check(guard)
            reply = self._manager.get(_request(url, asset=asset, redirected=redirected))
            try:
                data = self._receive(reply, limit, asset, consume, guard)
                if isinstance(data, bytes):
                    return data
                if not asset or redirected:
                    raise DownloadError("INVALID")
                url = data
            finally:
                if not reply.isFinished():
                    reply.abort()
                reply.deleteLater()
        raise DownloadError("INVALID")

    def _check(self, guard):
        if self._cancel.is_set() or QCoreApplication.closingDown():
            raise DownloadError("CANCELLED")
        if self._denied.is_set():
            raise DownloadError("NETWORK")
        if time.monotonic() >= self._deadline:
            raise DownloadError("TIMEOUT")
        if guard:
            guard()

    def _receive(self, reply, limit, asset, consume, guard) -> bytes | QUrl:
        loop = QEventLoop()
        poll = QTimer(loop)
        poll.timeout.connect(loop.quit)
        poll.start(100)
        reply.setReadBufferSize(READ_CHUNK_BYTES)
        denied = self._denied
        reply.sslErrors.connect(lambda _errors: denied.set())
        reply.metaDataChanged.connect(loop.quit)
        reply.readyRead.connect(loop.quit)
        reply.finished.connect(loop.quit)
        received = 0
        buffer = bytearray()
        headers_checked = False
        declared = None
        idle = time.monotonic() + 10
        while True:
            self._check(guard)
            if time.monotonic() >= idle:
                raise DownloadError("TIMEOUT")
            if not headers_checked:
                status = reply.attribute(QNetworkRequest.Attribute.HttpStatusCodeAttribute)
                if status == 302:
                    if not asset:
                        raise DownloadError("INVALID")
                    return _asset_redirect(bytes(reply.rawHeader("Location")))
                if status in (404, 410):
                    raise DownloadError("UNAVAILABLE")
                if status is not None:
                    if status != 200:
                        raise DownloadError("NETWORK")
                    length = bytes(reply.rawHeader("Content-Length"))
                    if bytes(reply.rawHeader("Content-Encoding")).lower() not in (b"", b"identity"):
                        raise DownloadError("INVALID")
                    if length:
                        if not re.fullmatch(rb"[0-9]{1,12}", length):
                            raise DownloadError("INVALID")
                        declared = int(length)
                        if declared > limit or (asset and declared != limit):
                            raise DownloadError("INVALID")
                    headers_checked = True
            if headers_checked and reply.bytesAvailable():
                chunk = bytes(reply.read(min(READ_CHUNK_BYTES, limit - received + 1)))
                if not chunk or received + len(chunk) > limit:
                    raise DownloadError("INVALID")
                received += len(chunk)
                if consume is None:
                    buffer.extend(chunk)
                else:
                    consume(chunk)
                idle = time.monotonic() + 10
                continue
            if reply.isFinished():
                if reply.error() == QNetworkReply.NetworkError.TimeoutError:
                    raise DownloadError("TIMEOUT")
                if not headers_checked or reply.error() != QNetworkReply.NetworkError.NoError:
                    raise DownloadError("NETWORK")
                if (asset and received != limit) or (declared is not None and received != declared):
                    raise DownloadError("INVALID")
                return bytes(buffer)
            if loop.exec() < 0:
                raise DownloadError("CANCELLED")
