"""改密的文件证据与恢复。辅助记录只绑定本次对象，不保存密码或载荷。"""

from __future__ import annotations

from contextlib import closing, contextmanager
from dataclasses import asdict, dataclass, field
import hashlib
import json
import os
from pathlib import Path
import re
import stat
from typing import BinaryIO
from uuid import uuid4

from core.database_resources import (
    COPY_CHUNK_BYTES, DatabaseOperationCancelled, bounded_rows, check_cancelled, connect_database,
    database_operation, require_copy_space,
)
from core.key_files import (
    create_private_directory, discard, file_permissions, file_stream, pinned_directory, preserve_permissions,
    protect_record, remove_empty_directory, rename_new, replace_file, require_encryption, unprotect_record,
)


_DIRECTORY = re.compile(r"\.cangoo-key-[0-9a-f]{32}", re.IGNORECASE)
_STAGE = re.compile(r"\.cangoo-(?:stage|restore)-[0-9a-f]{32}\.tmp", re.IGNORECASE)
_MAX_RECORD = 64 * 1024
_MAX_FRAME = 8192
_READ = 1
_READ_DELETE = 5


class InvalidRecoveryPassword(ValueError):
    """只有已确认身份和字节的副本明确拒绝密码才报告此类错误。"""


def recovery_directory(path: Path) -> Path:
    # 固定入口不包含库名，原文件缺失时也可定位。盘符变化后仍核对实际卷和文件号。
    name = os.path.normcase(path.name).encode("utf-8", "surrogatepass")
    return path.parent / (".cangoo-key-" + hashlib.sha256(name).hexdigest()[:32])


def is_recovery_artifact(path: Path) -> bool:
    return bool(_STAGE.fullmatch(path.name) or any(_DIRECTORY.fullmatch(p) for p in path.parts))


def is_recovery_snapshot(path: Path) -> bool:
    return bool(_DIRECTORY.fullmatch(path.parent.name) and
                path.name.lower() in ("snapshot.bak", "original.bak"))


def _exists(path: Path) -> bool:
    try:
        path.lstat()
        return True
    except FileNotFoundError:
        return False


def recovery_pending(path: Path, *, include_empty=False) -> bool:
    """目录本身也是中断线索，残缺或不可读时不将目标当成空闲路径。"""
    try:
        folder = recovery_directory(path)
        if not _exists(folder):
            return False
        if include_empty or folder.lstat().st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT or not path.is_file():
            return True
        # 最后一次删除和目录回收之间退出，只剩空目录时不打扰现有库的正常使用。
        with os.scandir(folder) as entries:
            return next(entries, None) is not None
    except (OSError, ValueError):
        return True


def require_single_file(path: Path) -> None:
    """源库可能有尚未并入主文件的内容，不复制或手工移除数据库日志。"""
    if any(_exists(Path(str(path) + suffix)) for suffix in ("-journal", "-wal", "-shm")):
        raise OSError("数据库日志尚未收束")


@dataclass(frozen=True, repr=False)
class Proof:
    device: int
    number: int
    size: int
    digest: str

    @property
    def identity(self):
        return self.device, self.number


def _identity(stream: BinaryIO, *, pending_delete=False) -> tuple[int, int]:
    value = os.fstat(stream.fileno())
    # Windows 在本次排他新建的句柄上设置删除标志后，链接数暂时为零。
    if (not stat.S_ISREG(value.st_mode) or not value.st_ino
            or value.st_nlink != 1 and not (pending_delete and value.st_nlink == 0)):
        raise OSError("改密文件身份不明")
    return value.st_dev, value.st_ino


def _sync(stream: BinaryIO) -> None:
    stream.flush()
    os.fsync(stream.fileno())


def _read(stream: BinaryIO, should_cancel=None, output=None, *, pending_delete=False) -> Proof:
    identity = _identity(stream, pending_delete=pending_delete)
    size = remaining = os.fstat(stream.fileno()).st_size
    digest = hashlib.sha256()
    stream.seek(0)
    while True:
        check_cancelled(should_cancel)
        block = stream.read(min(COPY_CHUNK_BYTES, remaining + 1))
        if not block:
            break
        remaining -= len(block)
        if remaining < 0 or output is not None and output.write(block) != len(block):
            raise OSError("改密文件长度变化或写入不完整")
        digest.update(block)
    if (remaining or os.fstat(stream.fileno()).st_size != size
            or _identity(stream, pending_delete=pending_delete) != identity):
        raise OSError("改密文件在读取期间变化")
    return Proof(*identity, size, digest.hexdigest())


def _require_same(stream, proof: Proof, should_cancel=None) -> None:
    if _identity(stream) != proof.identity or _read(stream, should_cancel) != proof:
        raise OSError("改密文件已变化")


def _copy(source, proof: Proof, output, should_cancel=None) -> Proof:
    require_encryption(source, output)
    if _read(source, should_cancel, output) != proof:
        raise OSError("复制时源库已变化")
    _sync(output)
    copied = _read(output, should_cancel, pending_delete=True)
    if copied.size != proof.size or copied.digest != proof.digest:
        raise OSError("改密副本回读不一致")
    return copied


@contextmanager
def _new_file(path: Path):
    # 在不可用的中间态由系统负责收回。只有同步、回读和记录成功才解除删除标志。
    with file_stream(path, new=True, delete=True) as stream:
        discard(stream)
        yield stream
        discard(stream, False)
        _identity(stream)


def _canonical(value) -> bytes:
    return json.dumps(value, separators=(",", ":"), sort_keys=True).encode("ascii")


def transaction_digest(con, budget) -> str:
    """回滚可能重新加密数据库页。按固定顺序核对原始列值，含密文、类型和自增序列。"""
    digest = hashlib.sha256()
    for name in ("user_version", "application_id", "schema_version", "page_size", "page_count"):
        digest.update(_canonical(con.execute("PRAGMA " + name).fetchone()))
    for table, order in (("sqlite_master", "rowid"), ("sqlite_sequence", "rowid"),
                         ("_meta", "key"), ("TTable", "ID"), ("NotesTable", "ID")):
        digest.update(b"T" + table.encode("ascii"))
        with closing(bounded_rows(con, table, "*", budget=budget, suffix="ORDER BY " + order)) as rows:
            for row in rows:
                digest.update(b"R")
                for value in row:
                    if type(value) is bytes:
                        kind, raw = b"B", value
                    elif type(value) is str:
                        kind, raw = b"S", value.encode("utf-8")
                    else:
                        kind, raw = b"J", _canonical(value)
                    digest.update(kind + len(raw).to_bytes(8, "big"))
                    digest.update(raw)
    return digest.hexdigest()


def _proof(value) -> Proof | None:
    if value is None:
        return None
    if (type(value) is not dict or set(value) != {"device", "number", "size", "digest"}
            or any(type(value[k]) is not int or not 0 < value[k] < 2**64 for k in ("device", "number"))
            or type(value["size"]) is not int or not 0 <= value["size"] < 2**63
            or not re.fullmatch("[0-9a-f]{64}", value["digest"])):
        raise ValueError
    return Proof(**value)


@dataclass(repr=False)
class _Record:
    operation: str
    salt_digest: str
    original: Proof
    snapshot: Proof | None = None
    working: Proof | None = None
    before_rows: str | None = None
    written_rows: str | None = None
    field_journal: Proof | None = None
    fields: Proof | None = None
    key_journal: Proof | None = None
    ready: Proof | None = None
    restored: Proof | None = None


@dataclass(frozen=True, repr=False)
class RecoveryState:
    kind: str
    can_open: bool = False
    can_restore: bool = False
    can_clean: bool = False
    operation: str = ""


@dataclass(repr=False)
class RecoveryGrant:
    """只在原生端短暂持有，绑定已经全库认证的文件，既不携带密码也不授权连接。"""

    target: Path
    operation: str
    source: Path
    proof: Proof
    restore: bool
    used: bool = field(default=False, init=False)


class ChangeFiles:
    """一个原生操作持有一个排他记录句柄，数据库与目录保持绑定。"""

    def __init__(self, path: Path, directory: Path, parent_id, directory_id, journal):
        self.path = path
        self.directory = directory
        self.parent_id = parent_id
        self.directory_id = directory_id
        self.journal = journal
        self.snapshot = directory / "snapshot.bak"
        self.original = directory / "original.bak"
        self.working = directory / "working.tmp"
        self.rollback = directory / "working.tmp-journal"
        self.rejected = directory / "rejected.tmp"
        self.record: _Record
        self.cleaned = False

    @property
    def staged(self):
        return self.path.parent / f".cangoo-stage-{self.record.operation}.tmp"

    @property
    def restoring(self):
        return self.path.parent / f".cangoo-restore-{self.record.operation}.tmp"

    def _binding(self):
        return [1, self.directory.name, list(self.parent_id), list(self.directory_id),
                list(_identity(self.journal))]

    def save(self) -> None:
        # 同一句柄追加并回读每个证明。无需解锁后按文件名覆盖记录，也不保存绝对路径。
        data = _canonical([self._binding(), asdict(self.record)])
        sealed = protect_record(data)
        frame = len(sealed).to_bytes(4, "big") + sealed
        offset = self.journal.seek(0, os.SEEK_END)
        if len(sealed) > _MAX_FRAME or offset + len(frame) > _MAX_RECORD:
            raise OSError("改密记录超出上限")
        if self.journal.write(frame) != len(frame):
            raise OSError("改密记录写入不完整")
        _sync(self.journal)
        self.journal.seek(offset)
        if self.journal.read(len(frame)) != frame or unprotect_record(sealed) != data:
            raise OSError("改密记录回读失败")

    def load(self) -> None:
        raw = self.journal.read(_MAX_RECORD + 1)
        try:
            if not raw or len(raw) > _MAX_RECORD:
                raise ValueError
            previous = None
            while raw:
                size = int.from_bytes(raw[:4], "big")
                if not 0 < size <= _MAX_FRAME or len(raw) < 4 + size:
                    raise ValueError
                data = unprotect_record(raw[4:4 + size])
                raw = raw[4 + size:]
                binding, values = json.loads(data)
                if (binding != self._binding() or type(values) is not dict
                        or not re.fullmatch("[0-9a-f]{32}", values["operation"])
                        or not re.fullmatch("[0-9a-f]{64}", values["salt_digest"])):
                    raise ValueError
                for name in ("before_rows", "written_rows"):
                    if values[name] is not None and not re.fullmatch("[0-9a-f]{64}", values[name]):
                        raise ValueError
                record = _Record(values["operation"], values["salt_digest"],
                                 before_rows=values["before_rows"], written_rows=values["written_rows"],
                                 **{name: _proof(values[name]) for name in
                                    ("original", "snapshot", "working", "field_journal", "fields",
                                     "key_journal", "ready", "restored")})
                if (record.original is None or data != _canonical([self._binding(), asdict(record)])
                        or previous and any(value is not None and values[key] != value
                                            for key, value in previous.items())):
                    raise ValueError
                previous = values
                self.record = record
        except (TypeError, ValueError, KeyError, RecursionError) as exc:
            raise OSError("改密记录无法核实") from exc

    def copy_snapshot(self, source, should_cancel) -> None:
        with _new_file(self.snapshot) as output:
            self.record.snapshot = _copy(source, self.record.original, output, should_cancel)
            self.save()

    @staticmethod
    def check_file(stream, proof: Proof, should_cancel=None) -> None:
        _require_same(stream, proof, should_cancel)

    def copy_candidate(self, should_cancel) -> None:
        require_copy_space(self.directory, self.record.original.size, copies=2)
        with file_stream(self.snapshot, share=_READ) as source, _new_file(self.working) as output:
            self.record.working = _copy(source, self.record.snapshot, output, should_cancel)
            self.save()

    def reserve_journal(self, *, for_key: bool) -> None:
        """在引擎写日志前排他建立空文件，记录其身份，重启后不接管其他日志。"""
        require_single_file(self.working)
        with _new_file(self.rollback) as stream:
            proof = _read(stream, pending_delete=True)
            if for_key:
                self.record.key_journal = proof
            else:
                self.record.field_journal = proof
            self.save()

    def record_candidate(self, should_cancel, *, converted: bool) -> None:
        require_single_file(self.working)
        with file_stream(self.working, writable=True, share=3) as stream:
            _sync(stream)
            proof = _read(stream, should_cancel)
            if proof.identity != self.record.working.identity:
                raise OSError("候选文件已被替换")
            if converted:
                self.record.ready = proof
            else:
                self.record.fields = proof
            self.save()

    def stage_candidate(self, should_cancel) -> None:
        # 先按句柄移到正式库所在目录，再替换，避免继承临时目录的访问权限。
        with file_stream(self.working, delete=True) as stream:
            _require_same(stream, self.record.ready, should_cancel)
            rename_new(stream, self.staged)

    def _matches(self, path: Path, proof, should_cancel=None) -> bool:
        if proof is None:
            return False
        try:
            require_single_file(path)
            with file_stream(path, share=_READ) as stream:
                _require_same(stream, proof, should_cancel)
            return True
        except OSError:
            return False

    def valid_backup(self, should_cancel=None):
        if self._matches(self.snapshot, self.record.snapshot, should_cancel):
            return self.snapshot, self.record.snapshot
        if self._matches(self.original, self.record.original, should_cancel):
            return self.original, self.record.original
        return None

    def current_kind(self, current: Proof) -> str:
        if current in (self.record.original, self.record.restored):
            return "OLD"
        if current == self.record.ready:
            return "NEW"
        # 应用正常编辑不会截短数据库。明显不完整的文件不能据此扣除用户的密码尝试。
        if current.size % 512 == 0 and any(
            p and current.identity == p.identity and current.size >= p.size
            for p in (self.record.original, self.record.ready, self.record.restored)
        ):
            return "CHANGED"
        return "UNKNOWN"

    def _owned_files(self):
        # 只接受本次已经持久化的确切字节，不能按文件号删除后来编辑过的工作副本。
        record = self.record
        return (
            (self.working, record.ready or record.fields or record.working),
            (self.staged, record.ready), (self.restoring, record.restored),
            (self.rejected, record.ready), (self.original, record.original),
            (self.snapshot, record.snapshot),
        )

    def _has_known_journal(self):
        if not _exists(self.rollback):
            return False
        record = self.record
        proof = record.key_journal if record.fields else record.field_journal
        if not proof or record.ready or not _exists(self.working):
            raise OSError("候选日志不属于本次写入")
        with file_stream(self.rollback) as stream:
            if _identity(stream) != proof.identity:
                raise OSError("候选日志已换成其他文件")
        return True

    def _unfinished_write(self, path: Path) -> bool:
        record = self.record
        return (path == self.working and record.ready is None and record.working is not None
                and (record.field_journal is not None or record.key_journal is not None))

    def _finish_working_transaction(self, password: str) -> Proof | None:
        """只收束本次候选事务。已发布文件、暂存名、原件、快照都不能走此分支。"""
        if not self._unfinished_write(self.working) or not _exists(self.working):
            return None
        expected = self.record.fields or self.record.working
        with file_stream(self.working, share=3) as pinned:
            if _identity(pinned) != expected.identity:
                raise OSError("候选已被替换")
            if self._has_known_journal():
                with closing(connect_database(self.working.as_uri() + "?mode=rw", key=password, uri=True)) as con:
                    if con.execute("PRAGMA journal_mode").fetchone()[0].lower() != "delete":
                        raise OSError("候选日志模式不符")
                    # 由 SQLite 先恢复热日志。未写回过数据库页的冷日志也通过一次回滚收束。
                    con.execute("BEGIN IMMEDIATE")
                    con.execute("PRAGMA user_version=1")
                    con.rollback()
            require_single_file(self.working)
            with file_stream(self.working, share=_READ) as guard:
                actual = _read(guard)
                if actual == expected:
                    return actual
                if actual.identity != expected.identity or actual.size != expected.size:
                    raise OSError("回滚后候选文件身份或长度不符")
                with (closing(connect_database(self.working.as_uri() + "?mode=ro", key=password, uri=True)) as con,
                      database_operation(con) as budget):
                    page_size = con.execute("PRAGMA page_size").fetchone()[0]
                    pages = con.execute("PRAGMA page_count").fetchone()[0]
                    if (not 512 <= page_size <= 65536 or page_size & (page_size - 1)
                            or pages < 1 or page_size * pages != actual.size):
                        raise OSError("回滚后候选页布局不符")
                    budget.require(pages // 8 + 1 + page_size)
                    if con.execute("PRAGMA integrity_check(1)").fetchone() != ("ok",):
                        raise OSError("回滚后候选完整性异常")
                    known = {self.record.written_rows}
                    if self.record.fields is None:
                        known.add(self.record.before_rows)
                    if transaction_digest(con, budget) not in known:
                        raise OSError("回滚后的候选包含未核实的更改")
                return actual

    def materials_known(self, should_cancel=None, *, allow_journal=False) -> bool:
        try:
            known = {p.name for p, _ in self._owned_files() if p.parent == self.directory}
            known.add("state")
            journal = allow_journal and self._has_known_journal()
            if journal:
                known.add(self.rollback.name)
            with os.scandir(self.directory) as entries:
                if any(item.name not in known for item in entries):
                    return False
            for path, proof in self._owned_files():
                if journal and path == self.working:
                    if any(_exists(Path(str(path) + tail)) for tail in ("-wal", "-shm")):
                        return False
                else:
                    require_single_file(path)
                if _exists(path):
                    if proof is None:
                        return False
                    with file_stream(path, share=_READ) as stream:
                        if allow_journal and self._unfinished_write(path):
                            # 未完成的事务可能已经把部分页写回。此处只准进入认证后的收束，
                            # 是否可删除还要核对回滚后的完整内容和最后一次排他打开的字节。
                            if _identity(stream) != proof.identity:
                                return False
                        else:
                            _require_same(stream, proof, should_cancel)
            return True
        except OSError:
            return False

    def clean(self, password: str | None = None) -> bool:
        """保留原件和记录到最后，任一对象不明、被占用或删除失败就留待重试。"""
        try:
            if not self.materials_known(allow_journal=password is not None):
                return False
            finished = self._finish_working_transaction(password) if password is not None else None
            for path, proof in self._owned_files():
                if not _exists(path):
                    continue
                if proof is None:
                    return False
                if path == self.working and finished is not None:
                    proof = finished
                require_single_file(path)
                with file_stream(path, delete=True) as stream:
                    _require_same(stream, proof)
                    discard(stream)
            with os.scandir(self.directory) as entries:
                if any(item.name != "state" for item in entries):
                    return False
            discard(self.journal)
            self.cleaned = True
            return True
        except Exception:
            # 清理失败包括 SQLite 无法收束工作日志，均不改变已经核实的正式库。
            return False

    def publish(self, guard, *, restore=False) -> str:
        """替换可能只完成一半。只以实际留下的对象和字节判断，不按返回码回滚。"""
        source = self.record.ready if restore else self.record.original
        target = self.record.restored if restore else self.record.ready
        staged = self.restoring if restore else self.staged
        displaced = self.rejected if restore else self.original
        for path in (self.path, staged, displaced):
            require_single_file(path)
        _require_same(guard, source)
        if not self._matches(self.path, source):
            raise OSError("切换前文件已变化")
        permissions = None
        try:
            permissions = file_permissions(guard)
            with file_stream(staged, publish=True) as pending:
                _require_same(pending, target)
                require_encryption(guard, pending)
                preserve_permissions(guard, pending)
            replace_file(self.path, staged, displaced)
        except OSError:
            pass
        if permissions is not None and not _exists(staged) and self._matches(displaced, source):
            require_single_file(self.path)
            with file_stream(self.path, share=_READ) as current:
                _require_same(current, target)
                return "PUBLISHED" if file_permissions(current) == permissions else "UNCERTAIN"
        if (not _exists(displaced) and self._matches(self.path, source)
                and self._matches(staged, target)):
            return "UNCHANGED"
        return "UNCERTAIN"

    def restore(self) -> bool:
        """仅限进程内、切换后首轮认证失败且候选仍逐字节相同的情形。"""
        with file_stream(self.path, share=_READ_DELETE) as guard:
            _require_same(guard, self.record.ready)
            if not self._matches(self.original, self.record.original):
                return False
            require_copy_space(self.directory, self.record.original.size, copies=1)
            require_single_file(self.snapshot)
            with file_stream(self.snapshot, share=_READ) as source, _new_file(self.restoring) as output:
                self.record.restored = _copy(source, self.record.snapshot, output)
                self.save()
            return self.publish(guard, restore=True) == "PUBLISHED"


@contextmanager
def _workspace(path: Path, *, create=False, cleanup=False):
    if is_recovery_artifact(path):
        raise OSError("改密材料不能用作正式库")
    folder = recovery_directory(path)
    work = None
    with pinned_directory(path.parent) as parent_id:
        created = False
        if create:
            try:
                create_private_directory(folder)
                created = True
            except FileExistsError:
                if recovery_pending(path):
                    raise
        folder_id = None
        try:
            with pinned_directory(folder, private=True) as folder_id:
                if create and not created:
                    with os.scandir(folder) as entries:
                        if next(entries, None) is not None:
                            raise FileExistsError("改密工作目录已有文件")
                with file_stream(folder / "state", new=create, delete=create or cleanup) as journal:
                    work = ChangeFiles(path, folder, parent_id, folder_id, journal)
                    if not create:
                        work.load()
                    yield work
        finally:
            if work is not None and work.cleaned or created and folder_id and work is None:
                try:
                    remove_empty_directory(folder, folder_id)
                except OSError:
                    if work is not None:
                        work.cleaned = False


@contextmanager
def begin_change(path: Path, source, salt: bytes, should_cancel=None):
    """持有源库禁写句柄后建档，同一目标在上次中断处理前不能叠加改密。"""
    require_single_file(path)
    require_copy_space(path.parent, os.fstat(source.fileno()).st_size, copies=3)
    original = _read(source, should_cancel)
    with _workspace(path, create=True) as work:
        work.record = _Record(uuid4().hex, hashlib.sha256(salt).hexdigest(), original)
        try:
            work.save()
        except Exception:
            # 第一份记录未完成时尚未生成任何副本。
            discard(work.journal)
            work.cleaned = True
            raise
        yield work


def inspect_recovery(path: Path, *, should_cancel=None) -> RecoveryState:
    """只检查这一目标，不尝试口令，不写入或自动选择恢复代次。"""
    try:
        with _workspace(path) as work:
            backup = bool(work.valid_backup(should_cancel))
            op = work.record.operation
            if not _exists(path):
                return RecoveryState("MISSING", can_restore=backup, operation=op)
            try:
                require_single_file(path)
                with file_stream(path, share=_READ) as current:
                    kind = work.current_kind(_read(current, should_cancel))
                clean = kind != "UNKNOWN" and work.materials_known(should_cancel, allow_journal=True)
                return RecoveryState(kind, kind != "UNKNOWN", backup, clean, op)
            except OSError:
                return RecoveryState("UNKNOWN", can_restore=backup, operation=op)
    except OSError as exc:
        if getattr(exc, "winerror", 0) in (32, 33):
            return RecoveryState("BUSY")
        return RecoveryState("UNKNOWN", can_open=path.is_file())


def authenticate_recovery(path: Path, password: str, *, restore: bool,
                          operation: str | None = None, should_cancel=None) -> RecoveryGrant:
    """先按原库路径核对锁定状态的责任在宿主。这里只允许只读全库认证。"""
    from core.database import DatabaseService

    if (type(password) is not str or "\0" in password or len(password) > 1024
            or len(password.encode("utf-8")) > 4096):
        raise ValueError("主密码无效")
    check_cancelled(should_cancel)
    with _workspace(path) as work:
        if operation is not None and operation != work.record.operation:
            raise OSError("待处理的改密已经变化")
        if restore:
            backup = work.valid_backup(should_cancel)
            if not backup:
                raise OSError("改密前副本无法核实")
            source, expected = backup
        else:
            source, expected = path, None
        require_single_file(source)
        with file_stream(source, share=_READ) as guard:
            proof = _read(guard, should_cancel)
            if (restore and proof != expected or not restore and work.current_kind(proof) == "UNKNOWN"):
                raise OSError("待认证文件已变化")
            try:
                con = connect_database(source.as_uri() + "?mode=ro", key=password, uri=True)
            except Exception as exc:
                if DatabaseService._classify_connection_error(exc) == "invalid_password":
                    raise InvalidRecoveryPassword from None
                raise
            try:
                if con.execute("PRAGMA journal_mode").fetchone()[0].lower() == "wal":
                    raise OSError("不能把 WAL 库当作单个文件恢复")
                _, migration = DatabaseService._inspect_product_schema(
                    con, password, should_cancel=should_cancel, full_check=True)
                salt = DatabaseService._read_product_salt(con)
                if migration or hashlib.sha256(salt).hexdigest() != work.record.salt_digest:
                    raise OSError("改密验证对象不一致")
            finally:
                con.close()
            check_cancelled(should_cancel)
            require_single_file(source)
            _require_same(guard, proof, should_cancel)
        return RecoveryGrant(path, work.record.operation, source, proof, restore)


def _claim(grant: RecoveryGrant, restore: bool) -> None:
    if grant.used or grant.restore != restore:
        raise OSError("本次副本操作已失效")
    grant.used = True


def _authorize(should_cancel, authorize):
    check_cancelled(should_cancel)
    if authorize is not None and authorize() is not True:
        raise DatabaseOperationCancelled("恢复操作已取消")


def save_recovery(grant: RecoveryGrant, destination: Path, *, should_cancel=None, authorize=None) -> None:
    """由原生保存框选择空闲路径。全库认证后只复制相同字节，不覆盖也不更新最近库。"""
    _claim(grant, True)
    if (not destination.is_absolute() or destination.suffix.lower() != ".db"
            or is_recovery_artifact(destination) or destination == grant.target):
        raise OSError("恢复位置不可用")
    with _workspace(grant.target) as work, pinned_directory(destination.parent):
        if (work.record.operation != grant.operation or
                work.valid_backup(should_cancel) != (grant.source, grant.proof)):
            raise OSError("改密前副本已变化")
        require_single_file(destination)
        if recovery_pending(destination) or _exists(destination):
            raise FileExistsError("恢复位置已被占用")
        require_copy_space(destination.parent, grant.proof.size, copies=1)
        check_cancelled(should_cancel)
        with file_stream(grant.source, share=_READ) as source, _new_file(destination) as output:
            _copy(source, grant.proof, output, should_cancel)
            require_single_file(destination)
            if recovery_pending(destination):
                raise FileExistsError("恢复位置出现待处理的改密")
            # 复制期间一直排他且标记随关闭删除。只有再次通过原库锁期和生命周期检查才发布。
            _authorize(should_cancel, authorize)


def retry_cleanup(grant: RecoveryGrant, *, password=None, should_cancel=None, authorize=None) -> bool:
    """旧记录只用来定位，从不把快照写回正式库。已编辑的正式库需重新认证。"""
    _claim(grant, False)
    with _workspace(grant.target, cleanup=True) as work, file_stream(grant.target, share=_READ) as current:
        if (work.record.operation != grant.operation or grant.source != grant.target
                or work.current_kind(grant.proof) == "UNKNOWN"):
            raise OSError("清理对象已变化")
        require_single_file(grant.target)
        _require_same(current, grant.proof, should_cancel)
        _authorize(should_cancel, authorize)
        work.clean(password)
    return work.cleaned
