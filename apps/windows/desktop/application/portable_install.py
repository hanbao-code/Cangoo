"""便携更新的当前副本识别、准备与重开。网页不能传入程序路径或恢复依据。"""

from __future__ import annotations

from contextlib import ExitStack
import ctypes
from dataclasses import dataclass, field
import hashlib
import os
from pathlib import Path
import re
import sys
from uuid import uuid4

from core.key_files import (
    create_private_directory, discard, file_stream, keep_pending, pinned_directory, protect_record,
    remove_empty_directory, unprotect_record,
)
from desktop.runtime_paths import PORTABLE_MARKER_CONTENT, PORTABLE_MARKER_NAME, _known_folder
from . import portable_archive as archive
from .portable_volume import volume_identity
from .update_download_cache import locked_cache, read_receipt
from .update_download_network import DownloadError
from .update_install import Installation, _check_hash, _hold_file, _registration, _regular
from .update_key import UPDATE_PUBLIC_KEY
from .update_manifest import WINDOWS_APP_ID, verify_manifest, version_parts

_WORK = ".cangoo-portable-update"
_HELPER = "Cangoo-Recovery.exe"
_TOOL = "_internal/cangoo_portable.exe"
_TABLE = "_internal/payload_hashes.txt"
_MARKER = PORTABLE_MARKER_CONTENT.encode("ascii")
_PURPOSE = b"Cangoo Portable Update v1"
_HEADER = "CANGOO-PORTABLE-1"
_SEAL = "job.bin"
_SWITCH = "switch"
_STAGED = "staged"
_STAGE_PURPOSE = b"Cangoo Portable Staged v1"
_MAX_TABLE = 2 * 1024 * 1024
_CONTROLS = ("old.json", "old.sig", "old.table", "next.json", "next.sig", "next.table", _HELPER)
_DIGEST = re.compile("[0-9a-f]{64}")
_UNSAFE_TEXT = re.compile(r"[\x00-\x1f\x7f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]")


def _check(value, code="INVALID"):
    if not value:
        raise DownloadError(code)


def _id(stream):
    info = os.fstat(stream.fileno())
    return info.st_dev, info.st_ino


def _read(path, limit):
    with file_stream(path, share=1) as stream:
        data = stream.read(limit + 1)
        _check(0 < len(data) <= limit)
        return data


def _hash(data):
    return hashlib.sha256(data).hexdigest()


def _write(path, data):
    with file_stream(path, new=True, delete=True, pending=True) as stream:
        if stream.write(data) != len(data):
            raise OSError("更新证明未完整写入")
        stream.flush()
        os.fsync(stream.fileno())
        stream.seek(0)
        _check(stream.read(len(data) + 1) == data)
        keep_pending(stream)
        return _id(stream)


def _cache_parent(base):
    with pinned_directory(base):
        cangoo = base / "cangoo"
        cangoo.mkdir(exist_ok=True)
        with pinned_directory(cangoo):
            folder = cangoo / "PortableUpdates"
            try:
                create_private_directory(folder)
            except FileExistsError:
                pass
            with pinned_directory(folder, private=True):
                return folder


def _registered(directory, app_id):
    import winreg

    for name in ("install_files.txt", "unins000.exe", ".cangoo-recovery"):
        if os.path.lexists(directory / name):
            return True
    subkey = rf"Software\Microsoft\Windows\CurrentVersion\Uninstall\{app_id}_is1"
    for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        row = _registration(hive, subkey)
        if row:
            registered = row[0].resolve(strict=False)
            if (registered == directory or directory.is_relative_to(registered)
                    or registered.is_relative_to(directory)):
                return True
    return False


def detect(directory: Path, version: str) -> Installation | None:
    """不在 GUI 线程扫文件表。每次重查介质、标记、程序身份和安装登记。"""
    if sys.platform != "win32" or getattr(sys, "frozen", False) is not True:
        return None
    identity = getattr(sys, "_cangoo_inno_identity", None)
    portable = getattr(sys, "_cangoo_portable_helper", "")
    if not identity or not _DIGEST.fullmatch(portable) or ctypes.windll.shell32.IsUserAnAdmin():
        return None
    app_id, compiled, _, isolated = identity
    version_parts(version)
    if (app_id != WINDOWS_APP_ID or version != compiled or not directory.is_absolute()
            or directory == directory.parent or _UNSAFE_TEXT.search(str(directory))
            or directory.resolve(strict=True) != directory or Path(sys.executable) != directory / "Cangoo.exe"):
        return None
    if isolated:
        root = Path(isolated)
        if (not re.fullmatch(r"Cangoo\.Inno\.Acceptance\.[0-9a-f]{8}", app_id)
                or not root.name.endswith("_" + app_id.split(".")[-1])
                or not directory.is_relative_to(root / "locations")):
            return None
        local = root / "data/local"
    elif getattr(sys, "_cangoo_official_updates", False) is True:
        local = _known_folder("f1b32785-6fba-4fcf-9d55-7b8e7f157091")
    else:
        return None
    with pinned_directory(directory) as pinned:
        volume, folder = volume_identity(directory)
        if pinned != (volume, folder):
            return None
        if _registered(directory, app_id):
            return None
        with file_stream(directory / PORTABLE_MARKER_NAME, share=1) as marker:
            if marker.read(len(_MARKER) + 1) != _MARKER:
                return None
            marker_id = _id(marker)
        with pinned_directory(directory / "_internal"):
            for name in ("Cangoo.exe", "cangoo_strength_worker.exe", _TOOL, _TABLE):
                _regular(directory / name)
        exe = (directory / "Cangoo.exe").stat()
        # 能读设置不说明程序目录可写。只查询目录访问权，不写探测文件。
        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        create = kernel.CreateFileW
        create.restype = ctypes.c_void_p
        create.argtypes = (ctypes.c_wchar_p, ctypes.c_uint32, ctypes.c_uint32, ctypes.c_void_p,
                           ctypes.c_uint32, ctypes.c_uint32, ctypes.c_void_p)
        handle = create(str(directory), 0x06, 7, None, 3, 0x02200000, None)
        if handle == ctypes.c_void_p(-1).value:
            return None
        kernel.CloseHandle(ctypes.c_void_p(handle))
        instance = (volume, folder, marker_id[1])
        tag = _hash((str(instance) + "\n" + os.path.normcase(str(directory))).encode("utf-8"))
        cache = _cache_parent(local) / tag
        return Installation("portable", directory, version, cache, (*instance, exe.st_ino))


def _current(installation):
    _check(installation.scope == "portable" and installation.cache_root is not None
           and detect(installation.directory, installation.version) == installation, "STORAGE")


def _validate_download(installation, download):
    _current(installation)
    cache = installation.cache_root
    _check(download.path.parent == cache and not download.expired()
           and read_receipt(cache, UPDATE_PUBLIC_KEY, portable=True) == download
           and download.current and download.target and download.target.package == download.package
           and download.current.package.version == installation.version
           and version_parts(download.package.version) > version_parts(installation.version))
    info = download.path.stat()
    _check((info.st_dev, info.st_ino, info.st_ctime_ns) == download.identity)


def _metadata(installation, work_id, operation, contents):
    # 只在本机当前用户下可读；没有目录、口令、命令行或可重放的授权。
    fields = [_HEADER, operation, *map(str, installation.identity[:3]), str(work_id[1])]
    fields.extend(_hash(contents[name]) for name in _CONTROLS)
    return protect_record(("\n".join(fields) + "\n").encode("ascii"), purpose=_PURPOSE)


def _decode(installation, work_id, data):
    fields = unprotect_record(data, purpose=_PURPOSE).decode("ascii").split("\n")
    _check(len(fields) == len(_CONTROLS) + 7 and fields[0] == _HEADER and fields[-1] == ""
           and re.fullmatch("[0-9a-f]{32}", fields[1])
           and fields[2:6] == [*map(str, installation.identity[:3]), str(work_id[1])]
           and all(_DIGEST.fullmatch(h) for h in fields[6:-1]))
    return fields[1], dict(zip(_CONTROLS, fields[6:-1], strict=True))


def _open_work(stack, root, *, create):
    stack.enter_context(pinned_directory(root))
    work = root / _WORK
    if create:
        try:
            create_private_directory(work)
        except FileExistsError:
            raise DownloadError("BUSY") from None
    identity = stack.enter_context(pinned_directory(work, private=True))
    stack.enter_context(file_stream(work / "active", new=True, delete=True, pending=True))
    return identity


def _remove_checked(path, digest, expected=None):
    """路径相同不足以删除。保持排他句柄至标记删除，目录由调用方固定。"""
    if not os.path.lexists(path):
        return
    with file_stream(path, delete=True) as stream:
        info = os.fstat(stream.fileno())
        _check((expected is None or _id(stream) == expected) and info.st_size <= 512 * 1024 * 1024)
        sha = hashlib.sha256()
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            sha.update(block)
        _check(sha.hexdigest() == digest)
        discard(stream)


@dataclass
class PreparedPortable:
    installation: Installation
    operation: str
    identity: tuple[int, int]
    lock: ExitStack = field(repr=False)
    proofs: dict = field(default_factory=dict, repr=False)
    payload: archive.Payload | None = field(default=None, repr=False)
    closed: bool = False

    @property
    def work(self):
        return self.installation.directory / _WORK

    def write(self, name, data):
        self.proofs[name] = (_hash(data), _write(self.work / name, data))

    def discard(self):
        if self.closed:
            return
        self.closed = True
        try:
            if self.payload is not None and not archive.discard_payload(self.work / "new", self.payload):
                return
            for name, (digest, identity) in reversed(self.proofs.items()):
                _remove_checked(self.work / name, digest, identity)
        except (OSError, DownloadError, ValueError):
            # 有未知或占用的文件时保留现场，由下次启动重新核验。
            return
        finally:
            self.lock.close()
            try:
                remove_empty_directory(self.work, self.identity)
            except OSError:
                pass


def prepare(installation, download, *, cancel, progress):
    """在下载线程准备两代离线依据和同卷候选。取消或普通退出不保留同意。"""
    from .portable_origin import check_download_origin

    root = installation.directory
    stack = ExitStack()
    task = None

    def guard():
        if cancel.is_set():
            raise DownloadError("CANCELLED")

    try:
        guard()
        _current(installation)
        with locked_cache(installation.cache_root, create=False, portable=True) as active:
            _check(active, "BUSY")
            _validate_download(installation, download)
            old, new = download.current, download.target
            check_download_origin(download.path, new.package)
            _validate_download(installation, download)
            guard()
            identity = _open_work(stack, root, create=True)
            task = PreparedPortable(installation, uuid4().hex, identity, stack)
            with pinned_directory(root / "_internal"):
                helper = _read(root / _TOOL, 4 * 1024 * 1024)
                previous = _read(root / _TABLE, _MAX_TABLE)
            old_files = archive.parse_payload_hashes(previous, old.package.payload_sha256)
            _check(_hash(helper) == old_files[_TOOL] == sys._cangoo_portable_helper)

            def record(table):
                guard()
                contents = {"old.json": old.manifest, "old.sig": old.signature, "old.table": previous,
                            "next.json": new.manifest, "next.sig": new.signature, "next.table": table,
                            _HELPER: helper}
                task.write(_SEAL, _metadata(installation, identity, task.operation, contents))
                for name, data in contents.items():
                    task.write(name, data)

            def staged(numbers):
                guard()
                lines = ["CANGOO-STAGED-1", task.operation]
                lines.extend(str(numbers[name]) for name in _sorted(numbers))
                task.write(_STAGED, protect_record(("\n".join(lines) + "\n").encode("ascii"), purpose=_STAGE_PURPOSE))

            task.payload = archive.prepare_payload(
                download.path, size=new.package.size, sha256=new.package.sha256,
                payload_sha256=new.package.payload_sha256, current_root=root,
                current_payload_sha256=old.package.payload_sha256, destination=task.work / "new",
                guard=guard, progress=progress, on_table=record, on_staged=staged,
            )
            guard()
            _check(len(task.proofs) == 2 + len(_CONTROLS))
            _current(installation)
            return task
    except BaseException as error:
        if task:
            task.discard()
        else:
            stack.close()
        if isinstance(error, OSError):
            raise DownloadError("STORAGE") from None
        if isinstance(error, ValueError):
            raise DownloadError("INVALID") from None
        raise

def _proofs(controls):
    packages = []
    for tag in ("old", "next"):
        manifest, signature, table = (controls[tag + ext] for ext in (".json", ".sig", ".table"))
        # 版本号仅供严格验签的期望值，身份、包型、格式、表及系统版本另行核实。
        match = re.search(rb'"version":"([0-9.]{5,17})"', manifest)
        _check(match)
        package = verify_manifest(manifest, signature, version=match[1].decode("ascii"), public_key=UPDATE_PUBLIC_KEY,
                                  portable=True, system_version=sys.getwindowsversion().build)
        files = archive.parse_payload_hashes(table, package.payload_sha256)
        packages.append((package, files))
    (old, current), (new, incoming) = packages
    _check(version_parts(old.version) < version_parts(new.version)
           and _hash(controls[_HELPER]) == current[_TOOL])
    return old, current, new, incoming


def _sorted(files):
    return sorted(files, key=lambda path: path.replace("/", "\\"))


def _stage_numbers(data, operation, files):
    rows = unprotect_record(data, purpose=_STAGE_PURPOSE).decode("ascii").split("\n")
    _check(rows[:2] == ["CANGOO-STAGED-1", operation] and not rows[-1] and len(rows) == len(files) + 3)
    _check(all(re.fullmatch("[1-9][0-9]{0,19}", s) for s in rows[2:-1]))
    return dict(zip(_sorted(files), map(int, rows[2:-1]), strict=True))


def _switch(data, operation, old, new):
    text = unprotect_record(data, purpose=b"Cangoo Portable Switch v1").decode("ascii")
    rows = text.split("\n")
    _check(rows[:2] == ["CANGOO-SWITCH-1", operation] and not rows[-1]
           and len(rows) == 3 + 2 * len(old) + len(new))
    numbers = iter(rows[2:-1])
    result = []
    for files in (old, new, old):
        group = {}
        for name in _sorted(files):
            item = next(numbers)
            _check(re.fullmatch("[1-9][0-9]{0,19}", item))
            group[name] = int(item)
        result.append(group)
    return result


def _retire_tree(root, files, numbers):
    """仅在私有任务内按两代清单精确回收文件，永不递归删除程序目录或 data。"""
    if not os.path.lexists(root):
        return
    with pinned_directory(root, private=True) as identity:
        directories = {""}
        for name, digest in files.items():
            path = root / name
            directories.update(str(parent.relative_to(root)) for parent in path.parents if parent.is_relative_to(root))
            try:
                with pinned_directory(path.parent, private=True):
                    if os.path.lexists(path):
                        _check(name in numbers)
                        _remove_checked(path, digest, (identity[0], numbers[name]))
            except FileNotFoundError:
                continue
        for relative in sorted(directories - {"", "."}, key=lambda s: s.count("\\"), reverse=True):
            child = root / relative
            if not os.path.lexists(child):
                continue
            with pinned_directory(child, private=True) as child_id:
                pass
            remove_empty_directory(child, child_id)
    remove_empty_directory(root, identity)


def _read_controls(work, expected):
    limits = {".json": 16384, ".sig": 512, ".table": _MAX_TABLE, ".exe": 4 * 1024 * 1024}
    controls = {}
    for name in _CONTROLS:
        if os.path.lexists(work / name):
            contents = _read(work / name, limits[Path(name).suffix])
            _check(_hash(contents) == expected[name])
            controls[name] = contents
    return controls


def _clear_controls(work, expected, seal):
    for name, digest in expected.items():
        _remove_checked(work / name, digest)
    _remove_checked(work / _SEAL, _hash(seal))


def _finish(installation, work, identity):
    # 即使更新已提交也必须在实际新版、实际目录及两代签名均核实后才能清理备份。
    if not os.path.lexists(work / _SEAL):
        _check(all(p.name == "active" for p in work.iterdir()), "STORAGE")
        return False
    data = _read(work / _SEAL, 8192)
    operation, expected = _decode(installation, identity, data)
    controls = _read_controls(work, expected)
    if len(controls) != len(expected):
        # 还未写完证明，或只剩元数据清理。没有程序树时才能收回残余证明。
        _check(all(p.name in {*expected, _SEAL, _SWITCH, "active"} for p in work.iterdir()), "STORAGE")
        if os.path.lexists(work / _SWITCH):
            journal = _read(work / _SWITCH, 1024 * 1024)
            plain = unprotect_record(journal, purpose=b"Cangoo Portable Switch v1")
            _check(plain.startswith(("CANGOO-SWITCH-1\n" + operation + "\n").encode("ascii")))
            _remove_checked(work / _SWITCH, _hash(journal))
        _clear_controls(work, expected, data)
        return False
    old, existing, new, incoming = _proofs(controls)
    staged_files = {**incoming, PORTABLE_MARKER_NAME: _hash(_MARKER)}
    staged = _read(work / _STAGED, 1024 * 1024) if os.path.lexists(work / _STAGED) else None
    staged_ids = _stage_numbers(staged, operation, staged_files) if staged else {}
    switched = os.path.lexists(work / _SWITCH)
    if switched:
        journal = _read(work / _SWITCH, 1024 * 1024)
        retired_ids, new_ids, backup_ids = _switch(journal, operation, existing, incoming)
        if staged:
            _check(all(staged_ids[name] == value for name, value in new_ids.items()))
    else:
        retired_ids, new_ids, backup_ids = {}, {}, {}
    completed = switched and installation.version == new.version
    running = new if installation.version == new.version else old
    _check(running.version == installation.version, "RECOVERY")
    if running is new and not switched:
        _check(all(p.name in {*expected, _SEAL, "active"} for p in work.iterdir()), "STORAGE")
    try:
        active = archive.verify_payload(installation.directory, running.payload_sha256)
        _check(active.identity == installation.identity[:2])
        _check(active.files[_TOOL] == sys._cangoo_portable_helper)
        _current(installation)
        if switched:
            for name in active.files:
                allowed = {new_ids[name]} if completed else {retired_ids[name], backup_ids[name]}
                path = installation.directory / name
                with pinned_directory(path.parent), file_stream(path, share=1) as stream:
                    _check(_id(stream)[1] in allowed)
        _retire_tree(work / "new", staged_files, staged_ids)
        _retire_tree(work / "rejected", incoming, new_ids)
        _retire_tree(work / "retired", existing, retired_ids)
        _retire_tree(work / "backup", existing, backup_ids)
        if staged:
            _remove_checked(work / _STAGED, _hash(staged))
        if switched:
            _remove_checked(work / "old.json", expected["old.json"])
            _remove_checked(work / _SWITCH, _hash(journal))
        _clear_controls(work, expected, data)
    except (OSError, DownloadError, ValueError) as exc:
        raise DownloadError("RECOVERY") from exc
    return completed


def reconcile(installation):
    root = installation.directory
    work = root / _WORK
    if not os.path.lexists(work):
        return False
    try:
        _current(installation)
        with ExitStack() as stack:
            identity = _open_work(stack, root, create=False)
            updated = _finish(installation, work, identity)
        remove_empty_directory(work, identity)
        return updated
    except OSError as exc:
        if getattr(exc, "winerror", None) in (5, 32, 33, 80, 183):
            raise DownloadError("BUSY") from None
        raise DownloadError("STORAGE") from None
    except (ValueError, KeyError, TypeError, IndexError) as exc:
        raise DownloadError("INVALID") from exc


def handoff(request, start):
    """只交接本进程仍持有的准备结果。原生助手接收后仍须等待本进程安全终止。"""
    prepared = request.prepared
    installation, download = request.installation, request.download
    _check(isinstance(prepared, PreparedPortable) and not prepared.closed and prepared.payload
           and prepared.installation == installation and request.language in ("zh", "en"))
    work = prepared.work
    with locked_cache(installation.cache_root, create=False, portable=True) as active, ExitStack() as stack:
        _check(active, "BUSY")
        _validate_download(installation, download)
        for tag, signed in (("old", download.current), ("next", download.target)):
            _check(prepared.proofs[tag + ".json"][0] == _hash(signed.manifest)
                   and prepared.proofs[tag + ".sig"][0] == _hash(signed.signature))
        _check(stack.enter_context(pinned_directory(work, private=True)) == prepared.identity)
        _hold_file(stack, download.path)
        _check_hash(download.path, download.package.size, download.package.sha256)
        for name, (digest, identity) in prepared.proofs.items():
            path = work / name
            _hold_file(stack, path)
            stat = path.stat()
            _check((stat.st_dev, stat.st_ino) == identity)
            _check_hash(path, stat.st_size, digest)
        _check(set(prepared.proofs) == {*_CONTROLS, _SEAL, _STAGED} and not os.path.lexists(work / _SWITCH))
        _check(prepared.proofs[_HELPER][0] == sys._cangoo_portable_helper)
        _current(installation)
        start(stack, work / _HELPER, request)
        prepared.closed = True
        prepared.lock.close()
    return True
