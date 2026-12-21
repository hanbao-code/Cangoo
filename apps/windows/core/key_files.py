"""Windows 改密文件操作。调用方持有目录锁，负责核对本次记录与实际文件。"""

from __future__ import annotations

from contextlib import ExitStack, contextmanager, nullcontext
import ctypes
from ctypes import wintypes as wt
import hashlib
import msvcrt
import os
from pathlib import Path
import stat
from typing import BinaryIO, Iterator


class UnsafeVolume(OSError):
    """无法确认是可写、支持持续访问控制的本机 NTFS 卷。"""


class _Attributes(ctypes.Structure):
    _fields_ = [("size", wt.DWORD), ("descriptor", wt.LPVOID), ("inherit", wt.BOOL)]


class _FileInfo(ctypes.Structure):
    _fields_ = [
        ("attributes", wt.DWORD), ("created", wt.FILETIME), ("accessed", wt.FILETIME),
        ("written", wt.FILETIME), ("device", wt.DWORD), ("size_high", wt.DWORD),
        ("size_low", wt.DWORD), ("links", wt.DWORD), ("index_high", wt.DWORD), ("index_low", wt.DWORD),
    ]


class _RenameInfo(ctypes.Structure):
    _fields_ = [("flags", wt.DWORD), ("root", wt.HANDLE), ("length", wt.DWORD), ("name", wt.WCHAR * 1)]


class _Blob(ctypes.Structure):
    _fields_ = [("size", wt.DWORD), ("data", wt.LPVOID)]


class _AclSize(ctypes.Structure):
    _fields_ = [("count", wt.DWORD), ("used", wt.DWORD), ("free", wt.DWORD)]


class _AllowedAce(ctypes.Structure):
    _fields_ = [("kind", ctypes.c_ubyte), ("flags", ctypes.c_ubyte), ("size", wt.WORD),
                ("mask", wt.DWORD), ("sid_start", wt.DWORD)]


_kernel = ctypes.WinDLL("kernel32", use_last_error=True)
_security = ctypes.WinDLL("advapi32", use_last_error=True)
_crypt = ctypes.WinDLL("crypt32", use_last_error=True)
_kernel.CreateFileW.argtypes = (wt.LPCWSTR, wt.DWORD, wt.DWORD, wt.LPVOID, wt.DWORD, wt.DWORD, wt.HANDLE)
_kernel.CreateFileW.restype = wt.HANDLE
_kernel.ReOpenFile.argtypes = (wt.HANDLE, wt.DWORD, wt.DWORD, wt.DWORD)
_kernel.ReOpenFile.restype = wt.HANDLE
_kernel.CreateDirectoryW.argtypes = (wt.LPCWSTR, wt.LPVOID)
_kernel.ReplaceFileW.argtypes = (wt.LPCWSTR, wt.LPCWSTR, wt.LPCWSTR, wt.DWORD, wt.LPVOID, wt.LPVOID)
_kernel.CloseHandle.argtypes = (wt.HANDLE,)
_kernel.DuplicateHandle.argtypes = (wt.HANDLE, wt.HANDLE, wt.HANDLE, ctypes.POINTER(wt.HANDLE),
                                   wt.DWORD, wt.BOOL, wt.DWORD)
_kernel.GetFileType.argtypes = (wt.HANDLE,)
_kernel.GetFileInformationByHandle.argtypes = (wt.HANDLE, ctypes.POINTER(_FileInfo))
_kernel.SetFileInformationByHandle.argtypes = (wt.HANDLE, ctypes.c_int, wt.LPVOID, wt.DWORD)
_kernel.GetVolumeInformationByHandleW.argtypes = (
    wt.HANDLE, wt.LPWSTR, wt.DWORD, wt.LPVOID, wt.LPVOID, wt.LPVOID, wt.LPWSTR, wt.DWORD,
)
_kernel.GetFinalPathNameByHandleW.argtypes = (wt.HANDLE, wt.LPWSTR, wt.DWORD, wt.DWORD)
_kernel.GetDriveTypeW.argtypes = (wt.LPCWSTR,)
_kernel.LocalFree.argtypes = (wt.LPVOID,)
_kernel.LocalFree.restype = wt.LPVOID
_security.OpenProcessToken.argtypes = (wt.HANDLE, wt.DWORD, ctypes.POINTER(wt.HANDLE))
_security.GetTokenInformation.argtypes = (wt.HANDLE, ctypes.c_int, wt.LPVOID, wt.DWORD, wt.LPVOID)
_security.ConvertSidToStringSidW.argtypes = (wt.LPVOID, ctypes.POINTER(wt.LPWSTR))
_security.ConvertStringSecurityDescriptorToSecurityDescriptorW.argtypes = (
    wt.LPCWSTR, wt.DWORD, wt.LPVOID, wt.LPVOID,
)
_security.GetSecurityInfo.argtypes = (wt.HANDLE, ctypes.c_int, wt.DWORD, *([wt.LPVOID] * 5))
_security.SetSecurityInfo.argtypes = (wt.HANDLE, ctypes.c_int, wt.DWORD, *([wt.LPVOID] * 4))
_security.GetSecurityDescriptorControl.argtypes = (wt.LPVOID, ctypes.POINTER(wt.WORD), wt.LPDWORD)
_security.GetAclInformation.argtypes = (wt.LPVOID, wt.LPVOID, wt.DWORD, ctypes.c_int)
_security.GetAce.argtypes = (wt.LPVOID, wt.DWORD, wt.LPVOID)
_security.GetLengthSid.argtypes = (wt.LPVOID,)
_security.EqualSid.argtypes = (wt.LPVOID, wt.LPVOID)
_crypt.CryptProtectData.argtypes = _crypt.CryptUnprotectData.argtypes = (
    ctypes.POINTER(_Blob), wt.LPVOID, ctypes.POINTER(_Blob), wt.LPVOID, wt.LPVOID,
    wt.DWORD, ctypes.POINTER(_Blob),
)

_DELETE = 0x10000
_READ_CONTROL = 0x20000
_WRITE_DAC = 0x40000
_WRITE_OWNER = 0x80000
_READ_DIRECTORY = 0x81  # FILE_LIST_DIRECTORY | FILE_READ_ATTRIBUTES
_PURPOSE = b"Cangoo Windows change-key recovery record v1"


def _require(result) -> None:
    if not result:
        raise ctypes.WinError(ctypes.get_last_error())


def _local_path(path: Path) -> None:
    if (not isinstance(path, Path) or not path.is_absolute() or len(path.drive) != 2 or ".." in path.parts
            or any(":" in p or "\0" in p or p.rstrip(". ") != p or Path(p).is_reserved()
                   for p in path.parts[1:])):
        raise OSError("改密路径无效")


def _token_user():
    token = wt.HANDLE()
    _require(_security.OpenProcessToken(-1, 8, ctypes.byref(token)))  # 当前进程，TOKEN_QUERY
    try:
        # TOKEN_USER 的首字段是 SID 指针，缓冲另含完整的用户 SID。
        user = ctypes.create_string_buffer(256)
        _require(_security.GetTokenInformation(token, 1, user, len(user), ctypes.byref(wt.DWORD())))
        return user
    finally:
        _kernel.CloseHandle(token)


def _user_sid() -> str:
    user, sid = _token_user(), wt.LPWSTR()
    try:
        _require(_security.ConvertSidToStringSidW(wt.LPVOID.from_buffer(user), ctypes.byref(sid)))
        return sid.value
    finally:
        _kernel.LocalFree(sid)


def _private_acl(directory: bool) -> str:
    # 只授权当前用户，不给原库未授权的其他账号或组增加副本读取权限。
    sid = _user_sid()
    flags = "OICI" if directory else ""
    return f"O:{sid}D:P(A;{flags};FA;;;{sid})"


@contextmanager
def _private_attributes(directory: bool):
    descriptor = wt.LPVOID()
    _require(_security.ConvertStringSecurityDescriptorToSecurityDescriptorW(
        _private_acl(directory), 1, ctypes.byref(descriptor), None,
    ))
    try:
        yield ctypes.byref(_Attributes(ctypes.sizeof(_Attributes), descriptor, False))
    finally:
        _kernel.LocalFree(descriptor)


@contextmanager
def _access_control(handle: int):
    descriptor, owner, acl = wt.LPVOID(), wt.LPVOID(), wt.LPVOID()
    error = _security.GetSecurityInfo(handle, 1, 5, ctypes.byref(owner), None, ctypes.byref(acl), None,
                                      ctypes.byref(descriptor))
    if error:
        raise ctypes.WinError(error)
    try:
        yield descriptor, owner, acl
    finally:
        _kernel.LocalFree(descriptor)


def _check_private(handle: int, *, directory: bool) -> None:
    # 同一个 SID 可以写成数字或系统缩写。只比较实际身份、访问项及保护位。
    user = _token_user()
    sid = wt.LPVOID.from_buffer(user)
    with _access_control(handle) as (descriptor, owner, acl):
        if not owner or not _security.EqualSid(owner, sid):
            raise OSError("改密副本所有者不是当前用户")
        control = wt.WORD()
        _require(_security.GetSecurityDescriptorControl(descriptor, ctypes.byref(control), ctypes.byref(wt.DWORD())))
        # 要求 DACL 存在且阻止继承，不以系统是否曾计算过继承作为授权依据。
        if not acl or control.value & 0x1004 != 0x1004:
            raise OSError("改密副本权限未受保护")
        info, entry = _AclSize(), wt.LPVOID()
        _require(_security.GetAclInformation(acl, ctypes.byref(info), ctypes.sizeof(info), 2))
        if info.count != 1:
            raise OSError("改密副本权限项数量不符")
        _require(_security.GetAce(acl, 0, ctypes.byref(entry)))
        ace = _AllowedAce.from_address(entry.value)
        length = _security.GetLengthSid(sid)
        # 唯一显式允许项须为当前用户的 FILE_ALL_ACCESS，只有目录向文件和子目录传递。
        if (ace.kind != 0 or ace.flags != (3 if directory else 0) or ace.mask != 0x1F01FF
                or ace.size != _AllowedAce.sid_start.offset + length
                or ctypes.string_at(entry.value + _AllowedAce.sid_start.offset, length) != ctypes.string_at(sid, length)):
            raise OSError("改密副本权限项不符")


def file_permissions(stream: BinaryIO) -> tuple[bytes, int, tuple[bytes, ...]]:
    """只供本次切换前后比较，不保存账号标识。按系统返回的原始顺序核对访问项。"""
    return _handle_permissions(msvcrt.get_osfhandle(stream.fileno()))


def _handle_permissions(handle):
    with _access_control(handle) as (descriptor, owner, acl):
        if not owner or not acl:
            raise OSError("无法确认原库权限")
        control, info = wt.WORD(), _AclSize()
        _require(_security.GetSecurityDescriptorControl(descriptor, ctypes.byref(control), ctypes.byref(wt.DWORD())))
        _require(_security.GetAclInformation(acl, ctypes.byref(info), ctypes.sizeof(info), 2))
        entries = []
        for index in range(info.count):
            entry = wt.LPVOID()
            _require(_security.GetAce(acl, index, ctypes.byref(entry)))
            # 所有 ACE 共有四字节头，头中记录该项的完整字节数。
            size = wt.WORD.from_address(entry.value + 2).value
            entries.append(ctypes.string_at(entry, size))
        return ctypes.string_at(owner, _security.GetLengthSid(owner)), control.value & 0x1004, tuple(entries)


def preserve_permissions(source: BinaryIO, candidate: BinaryIO) -> None:
    """只在切换已获授权后，用已核验的句柄沿用原库所有者和访问项。"""
    handle = msvcrt.get_osfhandle(candidate.fileno())
    _check_private(handle, directory=False)
    expected = file_permissions(source)
    current = file_permissions(candidate)
    if expected == current:
        return
    with _access_control(msvcrt.get_osfhandle(source.fileno())) as (_, owner, acl):
        if not owner or not acl:
            raise OSError("无法核对原库权限")
        # Windows 在替换时会合并权限。事先对齐访问项，避免引入候选原有的显式授权。
        # 只有所有者不同时才申请沿用原所有者，不修改源库，也不启用额外特权。
        assign_owner = expected[0] != current[0]
        inheritance = 0x80000000 if expected[1] & 0x1000 else 0x20000000
        flags = 4 | inheritance | int(assign_owner)
        error = _security.SetSecurityInfo(handle, 1, flags, owner if assign_owner else None, None, acl, None)
        if error:
            raise ctypes.WinError(error)
    if file_permissions(candidate) != expected:
        raise OSError("无法完整保留原库权限")


def _duplicated_inheritance(before, after):
    """只识别同一组允许项被逐项复制成显式和继承两组的情形。"""
    entries = before[2]
    if not entries or before[:2] != after[:2] or before[1] & 0x1000 or len(after[2]) != len(entries) * 2:
        return False
    for index, item in enumerate(entries):
        if item[0] != 0 or item[1] not in (0, 0x10):
            return False
        if after[2][index] != b"\x00\x00" + item[2:] or after[2][index + len(entries)] != b"\x00\x10" + item[2:]:
            return False
    return True


@contextmanager
def _retain_access(candidate: BinaryIO, expected):
    """替换时数据句柄必须关闭。保留同一文件的权限句柄，绝不按新路径修改权限。"""
    handle = _kernel.ReOpenFile(msvcrt.get_osfhandle(candidate.fileno()), _READ_CONTROL | _WRITE_DAC, 7, 0)
    if handle == wt.HANDLE(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        with _access_control(handle) as (_, _, acl):
            if not acl or _handle_permissions(handle) != expected:
                raise OSError("切换前候选权限已变化")
            try:
                yield
            finally:
                # 系统即使没有移走原件，也可能已在候选上合并了权限。成功和失败都核对。
                # 只还原完全重复的两组授权，其他差异留给调用方按实际文件状态处理。
                if _duplicated_inheritance(expected, _handle_permissions(handle)):
                    error = _security.SetSecurityInfo(handle, 1, 4 | 0x20000000, None, None, acl, None)
                    if error:
                        raise ctypes.WinError(error)
    finally:
        _kernel.CloseHandle(handle)


def _check_volume(handle: int) -> None:
    # 由打开的目录找实际挂载卷。网络共享无法提供本地卷 GUID，不能只看输入盘符。
    name = ctypes.create_unicode_buffer(32768)
    size = _kernel.GetFinalPathNameByHandleW(handle, name, len(name), 1)  # VOLUME_NAME_GUID
    if not 0 < size < len(name) or not name.value.startswith("\\\\?\\Volume{"):
        raise UnsafeVolume("无法确认密码库所在卷")
    root = name.value.partition("}\\")[0] + "}\\"
    fs, flags = ctypes.create_unicode_buffer(261), wt.DWORD()
    if (_kernel.GetDriveTypeW(root) not in (2, 3)
            or not _kernel.GetVolumeInformationByHandleW(
                handle, None, 0, None, None, ctypes.byref(flags), fs, len(fs),
            ) or fs.value.upper() != "NTFS" or not flags.value & 8 or flags.value & 0x80000):
        raise UnsafeVolume("密码库所在卷不支持安全改密")


def _open(path: Path, access: int, share: int, *, directory=False, new=False,
          pending=False) -> tuple[int, tuple[int, int]]:
    _local_path(path)
    # FILE_FLAG_OPEN_REPARSE_POINT 避免跟随末级链接。每级父目录由 pinned_directory 固定。
    flags = 0x00200000 | (0x02000000 if directory else 0)
    if pending:
        if not new or directory or not access & _DELETE:
            raise ValueError("只允许临时创建有删除权限的新文件")
        # 创建即随关闭删除。即使进程在取得句柄后立刻中断，也不留下未登记的零字节文件。
        flags |= 0x04000000  # FILE_FLAG_DELETE_ON_CLOSE
    with _private_attributes(False) if new else nullcontext() as security:
        handle = _kernel.CreateFileW(str(path), access, share, security, 1 if new else 3, flags, None)
        if handle == wt.HANDLE(-1).value:
            raise ctypes.WinError(ctypes.get_last_error())
    try:
        info = _FileInfo()
        _require(_kernel.GetFileInformationByHandle(handle, ctypes.byref(info)))
        index = info.index_high << 32 | info.index_low
        if (_kernel.GetFileType(handle) != 1 or info.attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT
                or bool(info.attributes & stat.FILE_ATTRIBUTE_DIRECTORY) != directory
                or not info.device or not index or not directory and info.links != 1):
            raise OSError("改密文件身份无效")
        if new:
            _check_private(handle, directory=False)
        return handle, (info.device, index)
    except BaseException:
        _kernel.CloseHandle(handle)
        raise


@contextmanager
def pinned_directory(path: Path, *, private=False) -> Iterator[tuple[int, int]]:
    """从盘根逐级固定目录，拒绝重解析点及改名，返回末级目录的卷号、文件号。"""
    _local_path(path)
    if _kernel.GetDriveTypeW(path.anchor) not in (2, 3):
        raise UnsafeVolume("密码库路径不在本机磁盘")
    with ExitStack() as stack:
        for part in (*reversed(path.parents), path):
            access = _READ_DIRECTORY | (_READ_CONTROL if private and part == path else 0)
            # 允许共享读写，拒绝共享删除。禁止共享写入会阻止 ReplaceFileW 移入文件。
            handle, identity = _open(part, access, 3, directory=True)
            stack.callback(_kernel.CloseHandle, handle)
        _check_volume(handle)
        if private:
            _check_private(handle, directory=True)
        yield identity


def create_private_directory(path: Path) -> None:
    """父目录须已固定。排他新建，已存在的同名目录不能代替本次目录。"""
    _local_path(path)
    with _private_attributes(True) as attributes:
        _require(_kernel.CreateDirectoryW(str(path), attributes))


@contextmanager
def file_stream(path: Path, *, new=False, writable=False, delete=False, share=0,
                publish=False, pending=False) -> Iterator[BinaryIO]:
    """父目录须已固定。默认独占、只读，写入已有文件不截断。"""
    writing = new or writable
    access = 0x80000000 | (0x40000000 if writing else 0) | (_DELETE if delete else 0)
    if publish:
        access |= _WRITE_OWNER | _WRITE_DAC
    handle, _ = _open(path, access, share, new=new, pending=pending)
    try:
        fd = msvcrt.open_osfhandle(handle, os.O_BINARY | (os.O_RDWR if writing else os.O_RDONLY))
    except BaseException:
        _kernel.CloseHandle(handle)
        raise
    with os.fdopen(fd, "r+b" if writing else "rb") as stream:
        yield stream


def _set_disposition(handle: int, enabled: bool) -> None:
    flag = wt.BOOL(enabled)
    _require(_kernel.SetFileInformationByHandle(handle, 4, ctypes.byref(flag), ctypes.sizeof(flag)))


def discard(stream: BinaryIO, enabled=True) -> None:
    """按持有的 DELETE 句柄标记或撤销关闭时删除，不重新按路径打开。"""
    _set_disposition(msvcrt.get_osfhandle(stream.fileno()), enabled)


def _keep_pending(handle: int) -> None:
    # FileDispositionInfoEx + FILE_DISPOSITION_FLAG_ON_CLOSE，专门撤销创建时的随关闭删除。
    flags = wt.DWORD(8)
    _require(_kernel.SetFileInformationByHandle(handle, 21, ctypes.byref(flags), ctypes.sizeof(flags)))


def keep_pending(stream: BinaryIO) -> None:
    """核实已同步的临时文件后，按原始句柄保留它。"""
    _keep_pending(msvcrt.get_osfhandle(stream.fileno()))


@contextmanager
def retain_pending(stream: BinaryIO):
    """保持同一临时文件的随关闭删除状态，直至整批文件的身份证明落盘。"""
    other = wt.HANDLE()
    _require(_kernel.DuplicateHandle(-1, msvcrt.get_osfhandle(stream.fileno()), -1,
                                     ctypes.byref(other), 0, False, 2))
    try:
        yield lambda: _keep_pending(other)
    finally:
        _kernel.CloseHandle(other)


def remove_empty_directory(path: Path, identity: tuple[int, int]) -> None:
    """释放末级目录锁后调用，系统在标记删除时拒绝非空目录。"""
    with pinned_directory(path.parent):
        handle, current = _open(path, _READ_DIRECTORY | _READ_CONTROL | _DELETE, 0, directory=True)
        try:
            if current != identity:
                raise OSError("改密目录已更换")
            _check_private(handle, directory=True)
            _set_disposition(handle, True)
        finally:
            _kernel.CloseHandle(handle)


def rename_new(stream: BinaryIO, target: Path) -> None:
    """用原句柄发布已同步的文件。目标父目录须已固定，目标在此期间出现则失败。"""
    _local_path(target)
    name = str(target).encode("utf-16-le")
    buffer = ctypes.create_string_buffer(ctypes.sizeof(_RenameInfo) + len(name))
    # FileRenameInfo 的 ReplaceIfExists 和 RootDirectory 均保持为零。
    _RenameInfo.from_buffer(buffer).length = len(name)
    ctypes.memmove(ctypes.addressof(buffer) + _RenameInfo.name.offset, name, len(name))
    _require(_kernel.SetFileInformationByHandle(msvcrt.get_osfhandle(stream.fileno()), 3, buffer, len(buffer)))


def require_encryption(source: BinaryIO, destination: BinaryIO) -> None:
    """复制首字节前检查，禁止把受 EFS 保护的原件写入未加密的临时文件。"""
    if (os.fstat(source.fileno()).st_file_attributes & stat.FILE_ATTRIBUTE_ENCRYPTED
            and not os.fstat(destination.fileno()).st_file_attributes & stat.FILE_ATTRIBUTE_ENCRYPTED):
        raise OSError("密码库副本未继承文件系统加密")


def replace_file(target: Path, candidate: Path, displaced: Path) -> None:
    """同卷替换。原件另存到本次私有目录，返回或抛错后都必须重新核实三个位置。"""
    for path in (target, candidate, displaced):
        _local_path(path)
    # Windows 会在候选所在位置合并权限，跨目录替换可能让原库改用私有目录的继承项。
    if target == candidate or target.parent != candidate.parent:
        raise OSError("改密候选必须与原库同目录且不同名")
    with file_stream(target, share=5) as source, ExitStack() as permissions:
        with file_stream(candidate, share=1) as replacement:
            require_encryption(source, replacement)
            permissions.enter_context(_retain_access(replacement, file_permissions(source)))
        try:
            displaced.lstat()
        except FileNotFoundError:
            pass
        else:
            raise FileExistsError("原件留存位置已占用")
        _require(_kernel.ReplaceFileW(str(target), str(candidate), str(displaced), 0, None, None))


def _dpapi(function, data: bytes, purpose: bytes | None = None) -> bytes:
    if len(data) > 0xFFFFFFFF:
        raise OSError("改密恢复记录过大")
    purpose = _PURPOSE if purpose is None else purpose
    source, entropy_bytes = ctypes.create_string_buffer(data), ctypes.create_string_buffer(purpose)
    payload = _Blob(len(data), ctypes.addressof(source))
    entropy = _Blob(len(purpose), ctypes.addressof(entropy_bytes))
    result = _Blob()
    try:
        # 只绑定当前用户，禁止交互式提示。这里不接受主密码或记录内容。
        _require(function(ctypes.byref(payload), None, ctypes.byref(entropy), None,
                          None, 1, ctypes.byref(result)))
        return ctypes.string_at(result.data, result.size)
    finally:
        _kernel.LocalFree(result.data)


def protect_record(data: bytes, *, purpose: bytes | None = None) -> bytes:
    """只保护本次恢复所需的元数据。身份认证由 DPAPI 负责。"""
    sealed = _dpapi(_crypt.CryptProtectData, hashlib.sha256(data).digest() + data, purpose)
    # Windows 可能接受尾随字节，损坏输入也可能返回成功，分别复核封装和解封结果。
    return hashlib.sha256(sealed).digest() + sealed


def unprotect_record(data: bytes, *, purpose: bytes | None = None) -> bytes:
    if hashlib.sha256(data[32:]).digest() != data[:32]:
        raise OSError("改密恢复记录损坏")
    plain = _dpapi(_crypt.CryptUnprotectData, data[32:], purpose)
    if hashlib.sha256(plain[32:]).digest() != plain[:32]:
        raise OSError("改密恢复记录损坏")
    return plain[32:]
