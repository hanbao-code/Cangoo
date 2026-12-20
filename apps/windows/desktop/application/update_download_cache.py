"""安装包的本机私有缓存。回执用于定位，自有文件还需核对句柄身份和内容。"""

from __future__ import annotations

import base64
from contextlib import contextmanager, ExitStack
import ctypes
from ctypes import wintypes as wt
from dataclasses import dataclass, field
import hashlib
import json
import msvcrt
import os
from pathlib import Path
import re
import stat
import sys
import time
from uuid import uuid4

from desktop.runtime_paths import _windows_drive_type, database_candidate_syntax_is_safe

from .update_download_network import DownloadError
from .update_manifest import UpdatePackage, verify_manifest


_LIFETIME = 7 * 86400
_RECEIPT_LIMIT = 32 * 1024
# 不继承外层额外的用户授权。新建的子文件继承系统、管理员和所有者权限。
_PRIVATE_DACL = "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FA;;;OW)"


class _SecurityAttributes(ctypes.Structure):
    _fields_ = [("size", wt.DWORD), ("descriptor", wt.LPVOID), ("inherit", wt.BOOL)]


_kernel = ctypes.WinDLL("kernel32", use_last_error=True)
_security = ctypes.WinDLL("advapi32", use_last_error=True)
_kernel.CreateDirectoryW.argtypes = (wt.LPCWSTR, ctypes.POINTER(_SecurityAttributes))
_kernel.CreateFileW.argtypes = (wt.LPCWSTR, wt.DWORD, wt.DWORD, wt.LPVOID, wt.DWORD, wt.DWORD, wt.HANDLE)
_kernel.CreateFileW.restype = wt.HANDLE
_kernel.CloseHandle.argtypes = (wt.HANDLE,)
_kernel.LocalFree.argtypes = (wt.LPVOID,)
_kernel.LocalFree.restype = wt.LPVOID
_kernel.GetFileInformationByHandleEx.argtypes = (wt.HANDLE, ctypes.c_int, wt.LPVOID, wt.DWORD)
_kernel.SetFileInformationByHandle.argtypes = (wt.HANDLE, ctypes.c_int, wt.LPVOID, wt.DWORD)
_security.GetSecurityInfo.argtypes = (wt.HANDLE, ctypes.c_int, wt.DWORD, *([wt.LPVOID] * 5))
_security.ConvertStringSecurityDescriptorToSecurityDescriptorW.argtypes = (
    wt.LPCWSTR, wt.DWORD, wt.LPVOID, wt.LPVOID,
)
_security.ConvertSecurityDescriptorToStringSecurityDescriptorW.argtypes = (
    wt.LPVOID, wt.DWORD, wt.DWORD, wt.LPVOID, wt.LPVOID,
)


def _create_private(root: Path) -> None:
    descriptor = wt.LPVOID()
    if not _security.ConvertStringSecurityDescriptorToSecurityDescriptorW(
        _PRIVATE_DACL, 1, ctypes.byref(descriptor), None,
    ):
        raise DownloadError("STORAGE")
    try:
        attrs = _SecurityAttributes(ctypes.sizeof(_SecurityAttributes), descriptor, False)
        if not _kernel.CreateDirectoryW(str(root), ctypes.byref(attrs)) and ctypes.get_last_error() != 183:
            raise DownloadError("STORAGE")
    finally:
        _kernel.LocalFree(descriptor)


def _check_private(handle: int) -> None:
    descriptor, text = wt.LPVOID(), wt.LPWSTR()
    if _security.GetSecurityInfo(handle, 1, 4, None, None, None, None, ctypes.byref(descriptor)):
        raise DownloadError("STORAGE")
    try:
        if not _security.ConvertSecurityDescriptorToStringSecurityDescriptorW(
            descriptor, 1, 4, ctypes.byref(text), None,
        ) or text.value != _PRIVATE_DACL:
            raise DownloadError("STORAGE")
    finally:
        _kernel.LocalFree(text)
        _kernel.LocalFree(descriptor)


def _open_handle(path: Path, access: int, *, mode: int = 3, directory: bool = False) -> int:
    # FILE_FLAG_OPEN_REPARSE_POINT；以句柄查看属性，父链全程拒绝共享删除。
    flags = 0x00200000 | (0x02000000 if directory else 0)
    handle = _kernel.CreateFileW(str(path), access, 3 if directory else 0, None, mode, flags, None)
    if handle == wt.HANDLE(-1).value:
        error = ctypes.get_last_error()
        if error in (32, 33):
            raise DownloadError("BUSY")
        raise ctypes.WinError(error)
    info = (wt.DWORD * 2)()  # FileAttributeTagInfo
    if (not _kernel.GetFileInformationByHandleEx(handle, 9, info, ctypes.sizeof(info))
            or info[0] & 0x400 or bool(info[0] & 0x10) != directory):
        _kernel.CloseHandle(handle)
        raise DownloadError("STORAGE")
    return handle


@contextmanager
def _file(path: Path, *, new=False, lock=False, removable=False):
    access = 0x80000000  # GENERIC_READ
    if new or removable:
        access |= 0x00010000  # DELETE
    if new:
        access |= 0x40000000
    handle = _open_handle(path, access, mode=1 if new else 4 if lock else 3)
    try:
        fd = msvcrt.open_osfhandle(handle, os.O_BINARY | (os.O_RDWR if new else os.O_RDONLY))
    except OSError:
        _kernel.CloseHandle(handle)
        raise
    with os.fdopen(fd, "r+b" if new else "rb") as stream:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or not info.st_ino or info.st_nlink != 1 or (lock and info.st_size):
            raise DownloadError("STORAGE")
        yield stream


def _discard_on_close(stream, discard: bool) -> None:
    # FileDispositionInfo 在下载一开始就标记，取消或进程退出时由系统回收未完成文件。
    flag = wt.BOOL(discard)
    handle = msvcrt.get_osfhandle(stream.fileno())
    if not _kernel.SetFileInformationByHandle(handle, 4, ctypes.byref(flag), ctypes.sizeof(flag)):
        raise DownloadError("STORAGE")


def _identity(stream) -> tuple[int, int, int]:
    info = os.fstat(stream.fileno())
    return info.st_dev, info.st_ino, info.st_ctime_ns


@contextmanager
def locked_cache(root: Path, *, create: bool):
    if (not root.is_absolute() or ".." in root.parts or root == root.parent
            or not database_candidate_syntax_is_safe(root) or _windows_drive_type(root) != 3):
        raise DownloadError("STORAGE")
    with ExitStack() as stack:
        for parent in list(reversed(root.parents))[1:]:
            handle = _open_handle(parent, 0x80, directory=True)
            stack.callback(_kernel.CloseHandle, handle)
        if create:
            _create_private(root)
        try:
            directory = _open_handle(root, 0x20080, directory=True)
        except FileNotFoundError:
            if create:
                raise
            yield False
            return
        stack.callback(_kernel.CloseHandle, directory)
        _check_private(directory)
        with _file(root / "download.lock", lock=True):
            yield True


@dataclass(frozen=True)
class VerifiedDownload:
    package: UpdatePackage
    path: Path = field(repr=False)
    identity: tuple[int, int, int] = field(default=(), repr=False)

    def expired(self) -> bool:
        return not 0 <= time.time() - self.identity[2] / 1_000_000_000 < _LIFETIME


def _encode(record: dict) -> bytes:
    return json.dumps(record, separators=(",", ":"), sort_keys=True).encode("ascii")


def _receipt_path(root: Path, key: bytes) -> Path:
    # 过渡版本换公钥时不能继续信任旧回执，也不能因旧签名无法通过而阻断新版本。
    return root / f"receipt_{hashlib.sha256(key).hexdigest()}.json"


def read_receipt(root: Path, key: bytes) -> VerifiedDownload | None:
    try:
        with _file(_receipt_path(root, key)) as stream:
            data = stream.read(_RECEIPT_LIMIT + 1)
    except FileNotFoundError:
        return None
    if len(data) > _RECEIPT_LIMIT:
        raise DownloadError("INVALID")
    try:
        record = json.loads(data.decode("ascii"))
        if (type(record) is not dict or set(record) != {"name", "version", "identity", "manifest", "signature"}
                or type(record["identity"]) is not list or len(record["identity"]) != 3
                or any(type(number) is not int or not 0 <= number < 2**128 for number in record["identity"])
                or _encode(record) != data):
            raise ValueError
        package = verify_manifest(
            base64.b64decode(record["manifest"], validate=True),
            base64.b64decode(record["signature"], validate=True),
            version=record["version"], public_key=key, system_version=sys.getwindowsversion().build,
        )
        prefix = re.escape(f"Cangoo-{package.version}-Setup-")
        if not re.fullmatch(prefix + r"[0-9a-f]{32}\.exe", record["name"]):
            raise ValueError
        return VerifiedDownload(package, root / record["name"], tuple(record["identity"]))
    except (ValueError, UnicodeError, TypeError, RecursionError):
        raise DownloadError("INVALID") from None


def _save_receipt(download: VerifiedDownload, manifest: bytes, signature: bytes, key: bytes,
                  previous: VerifiedDownload | None):
    record = dict(name=download.path.name, version=download.package.version, identity=download.identity,
                  manifest=base64.b64encode(manifest).decode("ascii"),
                  signature=base64.b64encode(signature).decode("ascii"))
    target = _receipt_path(download.path.parent, key)
    with _staged_bytes(download.path.parent, "receipt", _encode(record)) as (temp, _):
        if previous is None:
            # Windows rename 在目标已出现时失败，不覆盖下载期间新出现的未知文件。
            temp.rename(target)
        elif read_receipt(target.parent, key) == previous:
            os.replace(temp, target)
        else:
            raise DownloadError("INVALID")
    if read_receipt(target.parent, key) != download:
        raise DownloadError("STORAGE")


@contextmanager
def _staged_bytes(root: Path, prefix: str, payload: bytes):
    temp = root / f"{prefix}_{uuid4().hex}.tmp"
    with _file(temp, new=True) as output:
        _discard_on_close(output, True)
        output.write(payload)
        output.flush()
        os.fsync(output.fileno())
        identity = _identity(output)
        _discard_on_close(output, False)
    try:
        yield temp, identity
    except (OSError, DownloadError):
        with _file(temp, removable=True) as output:
            if _identity(output) == identity:
                _discard_on_close(output, True)
        raise


def stage_helper(root: Path, payload: bytes, digest: str) -> Path:
    """调用方已持有缓存锁。生成新的临时助手，移交前仍须固定文件并复核摘要。"""
    if not 0 < len(payload) < 4 * 1024 * 1024 or hashlib.sha256(payload).hexdigest() != digest:
        raise DownloadError("INVALID")
    with _staged_bytes(root, "apply", payload) as (temp, identity):
        _, number, created = identity
        return temp.rename(root / f"apply_{number:x}_{created:x}_{digest}.exe")


def cleanup_helpers(root: Path) -> None:
    """仅清理与本机文件身份、创建时间及全部内容均相符的已结束助手。"""
    try:
        with os.scandir(root) as entries:
            for entry in entries:
                match = re.fullmatch(r"apply_([0-9a-f]{1,32})_([0-9a-f]{1,16})_([0-9a-f]{64})\.exe",
                                     entry.name)
                if match is None:
                    continue
                try:
                    with _file(Path(entry.path), removable=True) as stream:
                        info = os.fstat(stream.fileno())
                        if (info.st_ino == int(match[1], 16) and info.st_ctime_ns == int(match[2], 16)
                                and 0 < info.st_size < 4 * 1024 * 1024
                                and hashlib.sha256(stream.read(info.st_size)).hexdigest() == match[3]):
                            _discard_on_close(stream, True)
                except (OSError, DownloadError):
                    continue
    except OSError:
        return


def _verify_file(stream, package: UpdatePackage, cancel) -> None:
    if os.fstat(stream.fileno()).st_size != package.size:
        raise DownloadError("INVALID")
    digest = hashlib.sha256()
    stream.seek(0)
    while chunk := stream.read(1024 * 1024):
        if cancel is not None and cancel.is_set():
            raise DownloadError("CANCELLED")
        digest.update(chunk)
    if digest.hexdigest() != package.sha256:
        raise DownloadError("INVALID")


def verify_cached(download: VerifiedDownload, *, cancel=None, remove=False) -> bool:
    """删除也要求旧文件仍为本次签名内容；删除载荷不抹掉版本及摘要上限记录。"""
    try:
        with _file(download.path, removable=remove) as stream:
            if _identity(stream) != download.identity:
                raise DownloadError("INVALID")
            _verify_file(stream, download.package, cancel)
            if remove:
                _discard_on_close(stream, True)
    except FileNotFoundError:
        return False
    return True


def save_package(root: Path, package: UpdatePackage, manifest: bytes, signature: bytes,
                 *, key: bytes, previous: VerifiedDownload | None, receive, cancel, progress) -> VerifiedDownload:
    # 系统确认窗口展示真实文件名，先显示产品和版本，再用随机后缀避免覆盖旧文件。
    path = root / f"Cangoo-{package.version}-Setup-{uuid4().hex}.exe"
    with _file(path, new=True) as stream:
        _discard_on_close(stream, True)
        receive(stream)
        stream.flush()
        os.fsync(stream.fileno())
        progress("VERIFYING", package.size, package.size)
        _verify_file(stream, package, cancel)
        if cancel.is_set():
            raise DownloadError("CANCELLED")
        download = VerifiedDownload(package, path, _identity(stream))
        _save_receipt(download, manifest, signature, key, previous)
        _discard_on_close(stream, False)
    return download
