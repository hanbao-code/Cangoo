"""便携版的两代程序清单、发行 ZIP 核对和私有暂存。这里不替换活动文件。"""

from __future__ import annotations

from collections.abc import Mapping
from contextlib import contextmanager, ExitStack
from dataclasses import dataclass, field
import hashlib
from itertools import groupby
import os
from pathlib import Path
import re
import shutil
import stat
import struct
from time import monotonic
from types import MappingProxyType
from typing import BinaryIO
import zipfile
import zlib

from desktop.runtime_paths import PORTABLE_MARKER_CONTENT, PORTABLE_MARKER_NAME
from .update_manifest import MAX_WINDOWS_BYTES, WINDOWS_APP_ID


_TABLE = "_internal/payload_hashes.txt"
_INSTALL_ONLY = "install_files.txt"
_PROGRAMS = {"Cangoo.exe", "cangoo_strength_worker.exe"}
_REQUIRED = _PROGRAMS | {"_internal/cangoo_portable.exe", "_internal/cangoo_update.exe"}
_MARKER = PORTABLE_MARKER_CONTENT.encode("ascii")
_WORKSPACE = ".cangoo-portable-update"
_MIB = 1024 * 1024
_MAX_FILES = 4096
_MAX_TABLE = 2 * _MIB
_MAX_FILE = 512 * _MIB
_MAX_TOTAL = 1024 * _MIB
_RESERVE = 64 * _MIB
_DIGEST = re.compile("[0-9a-f]{64}")
_COMPONENT = re.compile(r"[-a-zA-Z0-9._]{1,255}")
_DEVICE = re.compile(r"CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9]", re.ASCII | re.IGNORECASE)
_END = struct.Struct("<4s4H2IH")
_LOCAL = struct.Struct("<4s5H3I2H")
_EXECUTABLES = {".exe", ".dll", ".pyd", ".py", ".pyc", ".pyw", ".com", ".ocx", ".scr", ".cpl",
                ".bat", ".cmd", ".ps1", ".vbs", ".sys", ".drv"}
_RUNTIME_FILES = _EXECUTABLES | {".qml", ".js", ".html", ".htm", ".pak", ".rcc", ".zip"}
_Identity = tuple[int, int]


def _check(condition):
    if not condition:
        raise ValueError("便携程序或文件表不符合更新要求")


def _tick(guard):
    if guard is not None and guard() is False:
        from .update_download_network import DownloadError
        raise DownloadError("CANCELLED")


def _layout(names):
    """同时核对文件、各级目录的拼写和类型，拒绝大小写别名及文件/目录互换。"""
    seen = {}
    directories = 0
    for name in names:
        _check(isinstance(name, str) and 0 < len(name) < 1024 and ".." not in name and name.count("/") < 32)
        _check(name in _PROGRAMS or name.startswith("_internal/"))
        prefix = ""
        for part in name.split("/"):
            _check(_COMPONENT.fullmatch(part) and not part.endswith(".")
                   and not _DEVICE.fullmatch(part.partition(".")[0]))
            _check(part.lower() not in {"data", "settings.json", "security.st", "portable.mode"}
                   and not part.lower().startswith(".cangoo-"))
            prefix = f"{prefix}/{part}" if prefix else part
            item = (prefix, prefix == name)
            if not item[1] and prefix.lower() not in seen:
                directories += 1
                _check(directories <= _MAX_FILES)
            _check(seen.setdefault(prefix.lower(), item) == item)
    return seen


def parse_payload_hashes(data: bytes, expected_sha256: str, *, app_id: str = WINDOWS_APP_ID) -> dict[str, str]:
    """签名绑定原始字节。返回便携程序拥有的相对文件，不授予安装清单或模式标记的写权限。"""
    _check(type(data) is bytes and 0 < len(data) <= _MAX_TABLE
           and hashlib.sha256(data).hexdigest() == expected_sha256)
    _check(app_id == WINDOWS_APP_ID or isinstance(app_id, str)
           and re.fullmatch(r"Cangoo\.Inno\.Acceptance\.[0-9a-f]{8}", app_id))
    prefix = b"\xef\xbb\xbfCANGOO-HASHES-1 " + app_id.encode("ascii") + b"\n"
    _check(data.startswith(prefix) and data.endswith(b"\n") and data.count(b"\n") <= _MAX_FILES)
    files = {}
    previous = ""
    for line in data[len(prefix):-1].decode("ascii").split("\n"):
        digest, _, raw = line.partition("|")
        name = raw.replace("\\", "/")
        _check(_DIGEST.fullmatch(digest) and "/" not in raw and previous < name
               and name.lower() != _TABLE)
        previous = name
        files[name] = digest
    _check(_INSTALL_ONLY in files and _REQUIRED <= files.keys())
    del files[_INSTALL_ONLY]
    files[_TABLE] = expected_sha256
    _layout(files)
    return files


def _directory(stream: BinaryIO, size: int) -> dict[str, zipfile.ZipInfo]:
    """只接受打包器生成的单卷普通 ZIP。先限制中央目录，再让标准库分配和解析条目。"""
    _check(42 <= size <= MAX_WINDOWS_BYTES)
    stream.seek(size - 42)
    end = stream.read(42)
    _check(len(end) == 42 and end[:4] != b"PK\x06\x07")
    signature, disk, disk_start, part_count, count, length, offset, comment = _END.unpack(end[-22:])
    _check(signature == b"PK\x05\x06" and disk == disk_start == comment == 0
           and 0 < count == part_count <= _MAX_FILES and 0 < length <= count * (46 + 1030)
           and offset + length + 22 == size)
    with zipfile.ZipFile(stream, "r") as archive:
        infos = archive.infolist()
    _check(len(infos) == count)
    pos = total = directory_length = 0
    members = {}
    for item in infos:
        name = item.orig_filename
        _check(name == item.filename and name.isascii() and name.startswith("Cangoo/")
               and item.header_offset == pos and not item.extra and not item.comment
               and not item.volume and item.flag_bits in (0, 0x800)
               and item.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)
               and stat.S_IFMT(item.external_attr >> 16) in (0, stat.S_IFREG)
               and not (item.external_attr & 0x450))  # 目录、设备、重解析点
        key = name[7:]
        total += item.file_size
        _check(key not in members and item.file_size <= _MAX_FILE and total <= _MAX_TOTAL)
        directory_length += 46 + len(name)
        pos += _LOCAL.size + len(name) + item.compress_size
        members[key] = item
    _check(pos == offset and directory_length == length and _TABLE in members
           and PORTABLE_MARKER_NAME in members and members[_TABLE].file_size <= _MAX_TABLE
           and members[PORTABLE_MARKER_NAME].file_size == len(_MARKER))
    _layout(set(members) - {PORTABLE_MARKER_NAME})
    return members


def _chunks(stream: BinaryIO, item: zipfile.ZipInfo, guard):
    # 不依赖 ZipExtFile 根据声明长度截短的结果。逐块检查完整压缩流、实际展开量和 CRC。
    stream.seek(item.header_offset)
    header = _LOCAL.unpack(stream.read(_LOCAL.size))
    _check(header[0] == b"PK\x03\x04" and header[2:4] == (item.flag_bits, item.compress_type)
           and header[6:] == (item.CRC, item.compress_size, item.file_size, len(item.filename), 0)
           and stream.read(len(item.filename)) == item.filename.encode("ascii"))
    decoder = zlib.decompressobj(-15) if item.compress_type == zipfile.ZIP_DEFLATED else None
    actual = crc = 0
    left = item.compress_size
    pending = b""
    while pending or left:
        _tick(guard)
        if not pending:
            pending = stream.read(min(left, _MIB))
            _check(pending)
            left -= len(pending)
        if decoder:
            block = decoder.decompress(pending, _MIB)
            _check(not decoder.unused_data)
            pending = decoder.unconsumed_tail
        else:
            block, pending = pending, b""
        actual += len(block)
        _check(actual <= item.file_size)
        crc = zlib.crc32(block, crc)
        if block:
            yield block
    _check((decoder is None or decoder.eof) and actual == item.file_size and crc == item.CRC)


def _catalog(stream, size, app_id, expected, guard):
    members = _directory(stream, size)
    table = b"".join(_chunks(stream, members[_TABLE], guard))
    files = parse_payload_hashes(table, hashlib.sha256(table).hexdigest() if expected is None else expected,
                                 app_id=app_id)
    _check(members.keys() == files.keys() | {PORTABLE_MARKER_NAME})
    _check(b"".join(_chunks(stream, members[PORTABLE_MARKER_NAME], guard)) == _MARKER)
    return members, files, table


@contextmanager
def _zip_errors():
    try:
        yield
    except (zipfile.BadZipFile, EOFError, zlib.error, struct.error, NotImplementedError, OverflowError) as exc:
        raise ValueError("便携 ZIP 无法核验") from exc


def verify_archive(archive: Path, *, app_id: str = WINDOWS_APP_ID) -> str:
    """签发与回读共用的只读检查，不依赖 Qt 或 Windows 原生更新器。"""
    info = archive.lstat()
    _regular(info)
    with archive.open("rb") as stream, _zip_errors():
        _check(os.path.samestat(info, os.fstat(stream.fileno())))
        members, files, _ = _catalog(stream, info.st_size, app_id, None, None)
        for key, expected in files.items():
            digest = hashlib.sha256()
            for chunk in _chunks(stream, members[key], None):
                digest.update(chunk)
            _check(digest.hexdigest() == expected)
        current = archive.lstat()
        _check(os.path.samestat(info, current) and info.st_mtime_ns == current.st_mtime_ns
               and info.st_size == current.st_size)
    return files[_TABLE]


def _regular(info):
    _check(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_ino
           and not getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)


@dataclass
class _Stage:
    # 仅在这次准备过程中持有，不从磁盘读取待删除路径。
    root: Path
    parent: _Identity
    folders: dict[str, _Identity] = field(default_factory=dict)
    written: dict[str, tuple[_Identity, str]] = field(default_factory=dict)


@dataclass(frozen=True)
class Payload:
    files: Mapping[str, str]
    size: int
    identity: _Identity
    _stage: _Stage | None = field(default=None, repr=False, compare=False)


@contextmanager
def _runtime_errors():
    from .update_download_network import DownloadError
    try:
        yield
    except ValueError:
        raise DownloadError("INVALID") from None
    except OSError as exc:
        raise DownloadError("BUSY" if getattr(exc, "winerror", 0) in (32, 33) else "STORAGE") from None


def _identity(stream):
    info = os.fstat(stream.fileno())
    _regular(info)
    return info.st_dev, info.st_ino


def _hash(stream, size, guard):
    _check(os.fstat(stream.fileno()).st_size == size)
    stream.seek(0)
    digest = hashlib.sha256()
    while size:
        _tick(guard)
        block = stream.read(min(_MIB, size))
        _check(block)
        digest.update(block)
        size -= len(block)
    _check(not stream.read(1))
    return digest.hexdigest()


def _inventory(root, current, incoming, guard, *, exact=False):
    """检查两代路径的占用。只列出根目录和运行库，用户目录不进入，未知文件不读正文。"""
    from core.key_files import pinned_directory

    previous = _layout(current)
    following = previous if incoming is current else _layout(incoming)
    additions = {}
    for key in following.keys() - previous.keys():
        name, _ = following[key]
        folder, _, leaf = name.rpartition("/")
        if folder.lower() in previous:
            additions.setdefault(folder, []).append(leaf)
    for key in previous.keys() & following.keys():
        _check(previous[key] == following[key])

    pending = [("", 0)]
    missing = set(current) | {PORTABLE_MARKER_NAME}
    visited = 0
    while pending:
        prefix, depth = pending.pop()
        _check(depth <= 32)
        folder = root / prefix
        with pinned_directory(folder), os.scandir(folder) as listing:
            # 目录枚举仅列长名。再用系统实际查找排除短名或本地大小写映射到已有文件。
            for leaf in additions.get(prefix.rstrip("/"), ()):
                _tick(guard)
                try:
                    (folder / leaf).lstat()
                except FileNotFoundError:
                    continue
                raise ValueError("便携更新新增文件位置已经占用")
            for entry in listing:
                _tick(guard)
                visited += 1
                _check(visited <= 4 * _MAX_FILES)
                name = prefix + entry.name
                key = name.lower()
                if name == PORTABLE_MARKER_NAME:
                    missing.remove(name)
                    continue
                if key in previous:
                    precise, is_file = previous[key]
                    _check(name == precise)
                    if is_file:
                        missing.remove(name)
                    else:
                        pending.append((name + "/", depth + 1))
                    continue
                _check(not exact and key not in following and key != PORTABLE_MARKER_NAME)
                extension = Path(entry.name.rstrip(". ")).suffix.lower()
                _check(extension not in (_RUNTIME_FILES if depth else _EXECUTABLES))
                if depth:
                    info = entry.stat(follow_symlinks=False)
                    _check(not info.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT)
                    if stat.S_ISDIR(info.st_mode):
                        pending.append((name + "/", depth + 1))
    _check(not missing)


def _by_directory(names):
    # 文件表按相对名排列，同目录的连续文件共用固定目录句柄。
    return groupby(names, key=lambda name: name.rpartition("/")[0])


def _check_files(root, files, guard, stage=None):
    from core.key_files import file_stream, pinned_directory

    total = 0
    expected = {**files, PORTABLE_MARKER_NAME: hashlib.sha256(_MARKER).hexdigest()}
    for folder, names in _by_directory(expected):
        with pinned_directory(root / folder, private=stage is not None) as parent:
            if stage is not None:
                _check(parent == stage.folders[folder])
            for name in names:
                _tick(guard)
                with file_stream(root / name, share=1) as stream:
                    if stage is not None:
                        _check((_identity(stream), expected[name]) == stage.written[name])
                    size = os.fstat(stream.fileno()).st_size
                    total += size
                    _check(size <= _MAX_FILE and total <= _MAX_TOTAL and _hash(stream, size, guard) == expected[name])
    return total


def verify_payload(root: Path, expected_sha256: str, *, app_id: str = WINDOWS_APP_ID, guard=None) -> Payload:
    """核对当前便携标记、本版签名清单绑定的文件表及每个已登记文件。"""
    from core.key_files import file_stream, pinned_directory

    with _runtime_errors(), pinned_directory(root) as identity:
        with file_stream(root / PORTABLE_MARKER_NAME, share=1) as marker:
            _check(marker.read(len(_MARKER) + 1) == _MARKER)
        with (pinned_directory(root / "_internal"), file_stream(root / _TABLE, share=1) as stream):
            files = parse_payload_hashes(stream.read(_MAX_TABLE + 1), expected_sha256, app_id=app_id)
        _inventory(root, files, files, guard)
        return Payload(MappingProxyType(files), _check_files(root, files, guard), identity)


def ensure_compatible(root: Path, current: Payload, incoming: Mapping[str, str], *, guard=None) -> None:
    """新增项不能占用未知文件或目录。两代对同一路径的类型和大小写必须一致。"""
    from core.key_files import pinned_directory

    with _runtime_errors(), pinned_directory(root) as identity:
        _check(current.identity == identity and (_REQUIRED | {_TABLE}) <= incoming.keys()
               and len(incoming) < _MAX_FILES
               and all(isinstance(s, str) and _DIGEST.fullmatch(s) for s in incoming.values()))
        _inventory(root, current.files, incoming, guard)


def _remove_stage(stage: _Stage) -> bool:
    from core.key_files import discard, file_stream, pinned_directory, remove_empty_directory

    root = stage.root
    if not stage.folders:
        return not os.path.lexists(root)
    try:
        with pinned_directory(root.parent, private=True) as parent:
            _check(parent == stage.parent)
            with pinned_directory(root, private=True) as current:
                _check(current == stage.folders.get(""))
                for folder, names in _by_directory(list(stage.written)):
                    with pinned_directory(root / folder, private=True) as directory:
                        _check(directory == stage.folders[folder])
                        for name in names:
                            identity, digest = stage.written[name]
                            with file_stream(root / name, delete=True) as stream:
                                size = os.fstat(stream.fileno()).st_size
                                _check(_identity(stream) == identity and size <= _MAX_FILE
                                       and _hash(stream, size, None) == digest)
                                discard(stream)
                            del stage.written[name]
            for folder in reversed(list(stage.folders)):
                remove_empty_directory(root / folder, stage.folders[folder])
                del stage.folders[folder]
        return True
    except (OSError, ValueError):
        return False


def discard_payload(root: Path, payload: Payload) -> bool:
    """取消时只按本次解包凭据清理。未核实的目录、未知文件和被替换项留在原地。"""
    stage = payload._stage
    return bool(stage and stage.root == root and _remove_stage(stage))


def _space(path, required):
    if shutil.disk_usage(path).free < required + _RESERVE:
        raise OSError("更新暂存空间不足")


def _extract(stage, archive, members, files, old_size, guard, progress, handles, on_staged):
    from core.key_files import create_private_directory, file_stream, pinned_directory, retain_pending

    total = sum(member.file_size for member in members.values())
    _space(stage.root.parent, old_size + total)
    _tick(guard)
    dirs = [name for name, is_file in _layout(files).values() if not is_file]
    for folder in ["", *dirs]:
        _tick(guard)
        path = stage.root / folder
        with pinned_directory(path.parent, private=True) as parent:
            _check(parent == (stage.folders[folder.rpartition("/")[0]] if folder else stage.parent))
            create_private_directory(path)
            with pinned_directory(path, private=True) as identity:
                _check(identity[0] == stage.parent[0])
                stage.folders[folder] = identity

    done = 0
    pending = {}
    reported = monotonic()
    if progress:
        progress(done, total)
    for folder, names in _by_directory(members):
        with pinned_directory(stage.root / folder, private=True) as parent:
            _check(parent == stage.folders[folder])
            for name in names:
                _tick(guard)
                item, path = members[name], stage.root / name
                expected = files[name] if name != PORTABLE_MARKER_NAME else hashlib.sha256(_MARKER).hexdigest()
                with file_stream(path, new=True, delete=True, pending=True) as output:
                    # 中途退出也由系统收回未完成的文件。解包结束后统一核对文件身份和读回摘要。
                    identity = _identity(output)
                    digest = hashlib.sha256()
                    for block in _chunks(archive, item, guard):
                        _space(path.parent, old_size + total - done)
                        if output.write(block) != len(block):
                            raise OSError("便携程序写入不完整")
                        digest.update(block)
                        done += len(block)
                        if progress and done < total and monotonic() - reported >= 0.1:
                            progress(done, total)
                            reported = monotonic()
                    _check(digest.hexdigest() == expected)
                    output.flush()
                    os.fsync(output.fileno())
                    _check(os.fstat(output.fileno()).st_size == item.file_size)
                    _tick(guard)
                    pending[name] = (identity, expected, handles.enter_context(retain_pending(output)))
    _check(done == total)
    _space(stage.root.parent, old_size)
    if on_staged:
        on_staged({name: value[0][1] for name, value in pending.items()})
    # 进程在登记前终止时由系统直接收回整批未完成文件。登记后按同一文件句柄保留。
    for name, (identity, digest, keep) in pending.items():
        _tick(guard)
        keep()
        stage.written[name] = (identity, digest)
    return Payload(MappingProxyType(files), total, stage.folders[""], stage)


def prepare_payload(archive: Path, *, size: int, sha256: str, payload_sha256: str,
                    current_root: Path, current_payload_sha256: str, destination: Path,
                    app_id: str = WINDOWS_APP_ID, guard=None, progress=None, on_table=None, on_staged=None) -> Payload:
    """只接收可信业务层验过签的两代摘要。排他展开到同卷任务目录，活动程序始终只读。"""
    from core.key_files import file_stream, pinned_directory

    with _runtime_errors(), _zip_errors():
        _check(str(destination) == str(current_root / _WORKSPACE / "new")
               and type(size) is int and 0 < size <= MAX_WINDOWS_BYTES
               and all(isinstance(s, str) and _DIGEST.fullmatch(s)
                       for s in (sha256, payload_sha256, current_payload_sha256)))
        _tick(guard)
        with (pinned_directory(current_root) as active, pinned_directory(destination.parent, private=True) as parent,
              pinned_directory(archive.parent), file_stream(archive, share=1) as stream):
            _check(parent[0] == active[0] and _hash(stream, size, guard) == sha256)
            members, files, table = _catalog(stream, size, app_id, payload_sha256, guard)
            current = verify_payload(current_root, current_payload_sha256, app_id=app_id, guard=guard)
            ensure_compatible(current_root, current, files, guard=guard)
            _check(not os.path.lexists(destination))
            _tick(guard)
            if on_table is not None:
                on_table(table)
            stage = _Stage(destination, parent)
            try:
                with ExitStack() as handles:
                    payload = _extract(stage, stream, members, files, current.size, guard, progress, handles, on_staged)
                if progress:
                    progress(payload.size, payload.size)
                with pinned_directory(destination, private=True) as identity:
                    _check(identity == payload.identity)
                    _inventory(destination, files, files, guard, exact=True)
                    _check(_check_files(destination, files, guard, stage) == payload.size)
                _check(verify_payload(current_root, current_payload_sha256, app_id=app_id, guard=guard) == current)
                ensure_compatible(current_root, current, files, guard=guard)
                _tick(guard)
                return payload
            except BaseException:
                if stage.folders:
                    _remove_stage(stage)
                raise
