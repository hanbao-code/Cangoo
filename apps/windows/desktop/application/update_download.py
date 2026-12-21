"""Windows 安装包与便携 ZIP。仅接收已选择的版本号，绝不接收界面提供的网址和文件名。"""

from __future__ import annotations

from contextlib import contextmanager
from dataclasses import dataclass
import hashlib
from pathlib import Path
import shutil
import sys
from threading import Event
import time
from typing import Callable

from .update_download_cache import (
    SignedPackage, VerifiedDownload, cleanup_helpers, locked_cache, read_receipt, save_package, verify_cached,
)
from .update_download_network import DownloadError, GitHubDownload, network_cost
from .update_feed import MAX_RESPONSE_BYTES, parse_release_page, select_latest_release
from .update_manifest import (
    MANIFEST_NAME, MAX_MANIFEST_BYTES, MAX_WINDOWS_BYTES, PORTABLE_MANIFEST_NAME, PORTABLE_SIGNATURE_NAME,
    SIGNATURE_BYTES, SIGNATURE_NAME,
    UpdatePackage, manifest_fields, verify_manifest, version_parts,
)


@dataclass(frozen=True)
class _Target:
    package: UpdatePackage
    asset_id: int
    manifest: bytes
    signature: bytes

    def signed(self):
        return SignedPackage(self.package, self.manifest, self.signature)


def _require_asset(assets, name: str, limit: int):
    matches = [item for item in assets if isinstance(item.get("name"), str)
               and item["name"].casefold() == name.casefold()]
    if len(matches) != 1 or matches[0]["name"] != name or matches[0].get("state") != "uploaded":
        raise DownloadError("UNAVAILABLE")
    asset = matches[0]
    size, identifier = asset.get("size"), asset.get("id")
    if (type(size) is not int or not 0 < size <= limit
            or type(identifier) is not int or not 0 < identifier < 2**63
            or sum(item.get("id") == identifier for item in assets) != 1):
        raise DownloadError("INVALID")
    return asset


def _resolve(client: GitHubDownload, version: str, key: bytes, *, guard=None, on_size=None,
             automatic=False, portable=False) -> _Target:
    raw = client.get(f"tags/windows-v{version}", MAX_RESPONSE_BYTES - 2,
                     guard=guard if automatic else None)
    rows = parse_release_page(b"[" + raw + b"]")
    if (len(rows) != 1 or rows[0]["tag_name"] != f"windows-v{version}"
            or rows[0]["draft"] or rows[0]["prerelease"]):
        raise DownloadError("UNAVAILABLE")
    assets = rows[0].get("assets")
    if not isinstance(assets, list) or any(not isinstance(item, dict) for item in assets):
        raise DownloadError("INVALID")
    name = manifest_fields("windows", version, portable=portable)["name"]
    selected = _require_asset(assets, name, MAX_WINDOWS_BYTES)
    document = _require_asset(assets, PORTABLE_MANIFEST_NAME if portable else MANIFEST_NAME, MAX_MANIFEST_BYTES)
    proof = _require_asset(assets, PORTABLE_SIGNATURE_NAME if portable else SIGNATURE_NAME, SIGNATURE_BYTES)
    if proof["size"] != SIGNATURE_BYTES or select_latest_release(rows) is None:
        raise DownloadError("INVALID")
    if on_size:
        on_size(selected["size"])
    manifest = client.get(f"assets/{document['id']}", document["size"], guard=guard)
    signature = client.get(f"assets/{proof['id']}", SIGNATURE_BYTES, guard=guard)
    package = verify_manifest(manifest, signature, version=version, public_key=key, portable=portable,
                              system_version=sys.getwindowsversion().build)
    if (selected["size"] != package.size or selected.get("digest") not in (None, "sha256:" + package.sha256)
            or len(manifest) != document["size"]
            or document.get("digest") not in (None, "sha256:" + hashlib.sha256(manifest).hexdigest())
            or proof.get("digest") not in (None, "sha256:" + hashlib.sha256(signature).hexdigest())):
        raise DownloadError("INVALID")
    return _Target(package, selected["id"], manifest, signature)


def _receive(client, target, stream, guard, progress):
    package = target.package
    received = 0
    digest = hashlib.sha256()
    notified = time.monotonic()
    progress("DOWNLOADING", 0, package.size)

    def write(chunk: bytes):
        nonlocal received, notified
        if received + len(chunk) > package.size:
            raise DownloadError("INVALID")
        if stream.write(chunk) != len(chunk):
            raise DownloadError("STORAGE")
        digest.update(chunk)
        received += len(chunk)
        if time.monotonic() - notified >= 0.1 or received == package.size:
            notified = time.monotonic()
            progress("DOWNLOADING", received, package.size)

    client.get(f"assets/{target.asset_id}", package.size, consume=write, guard=guard)
    if received != package.size or digest.hexdigest() != package.sha256:
        raise DownloadError("INVALID")


class UpdateDownloader:
    """同步入口只供后台工作线程调用。文件锁覆盖判定、网络和提交，退出后自动释放。"""

    def __init__(self, root: Path, public_key: bytes, current_version: str, *, installation=None, validate=None):
        self._root = root
        self._key = public_key
        self._version = current_version
        self._current = version_parts(current_version)
        self.installation = installation
        self.portable = installation is not None and installation.scope == "portable"
        self._validate = validate
        if self.portable and (installation.cache_root != root or installation.version != current_version
                              or not installation.identity or not callable(validate)):
            raise ValueError("便携更新缺少当前程序身份")

    def check_instance(self):
        if self.portable and not self._validate():
            raise DownloadError("UNAVAILABLE")

    def _resolve_current(self, client, *, guard=None) -> SignedPackage | None:
        # 不依赖本机缓存中的签名判断当前版本。只取旧版清单及证明，不重复下载旧 ZIP。
        if self.portable:
            return _resolve(client, self._version, self._key, portable=True, automatic=True, guard=guard).signed()
        return None

    @contextmanager
    def _locked(self, *, create=False, cleanup=False):
        try:
            self.check_instance()
            with locked_cache(self._root, create=create, portable=self.portable) as active:
                if active and cleanup and not self.portable:
                    cleanup_helpers(self._root)
                yield read_receipt(self._root, self._key, portable=self.portable) if active else None
        except (ValueError, TypeError, RecursionError):
            raise DownloadError("INVALID") from None
        except OSError:
            raise DownloadError("STORAGE") from None

    def inspect(self, version: str, *, cancel: Event | None = None) -> VerifiedDownload | None:
        with self._locked(cleanup=True) as saved:
            if saved is None:
                return None
            if saved.expired() or version_parts(saved.package.version) <= self._current:
                verify_cached(saved, cancel=cancel, remove=True)
                return None
            if self.portable and saved.current.package.version != self._version:
                return None
            if saved.package.version == version and verify_cached(saved, cancel=cancel):
                self.check_instance()
                return saved
            return None

    def remove(self, version: str) -> None:
        with self._locked() as saved:
            if saved is not None and saved.package.version == version:
                verify_cached(saved, remove=True)

    def download(self, version: str, *, allow_metered: bool, allow_once: bool, cancel: Event,
                 progress: Callable[[str, int, int], None], automatic: bool = False,
                 expected_size: int = 0, metered_revoked: Event | None = None) -> VerifiedDownload:
        if cancel.is_set():
            raise DownloadError("CANCELLED")
        with self._locked(create=True) as saved, network_cost() as get_cost:
            parts = version_parts(version)
            if (parts <= self._current or (saved is not None and parts < version_parts(saved.package.version))
                    or type(expected_size) is not int or not 0 <= expected_size <= MAX_WINDOWS_BYTES
                    or any(type(flag) is not bool for flag in (allow_metered, allow_once, automatic))
                    or (allow_once and automatic)):
                raise DownloadError("INVALID")

            next_identity_check = time.monotonic() + 1

            def guard():
                nonlocal next_identity_check
                if self.portable and time.monotonic() >= next_identity_check:
                    self.check_instance()
                    next_identity_check = time.monotonic() + 1
                if not allow_once:
                    # 只接受无附加标志的非计费网络，或用户明确允许的计费网络。
                    cost = get_cost()
                    permitted = allow_metered and not (metered_revoked and metered_revoked.is_set())
                    if cost != 1 and not (permitted and cost in (2, 4)):
                        raise DownloadError("METERED")

            def on_size(size):
                progress("PREPARING", 0, size)
                # 用户单次授权只覆盖已展示的流量，尺寸改变后重新提示。
                if allow_once and expected_size != size:
                    raise DownloadError("METERED")
                if expected_size and expected_size != size:
                    raise DownloadError("INVALID")

            if automatic:
                guard()
            progress("PREPARING", 0, expected_size)
            client = GitHubDownload(cancel)
            target = _resolve(client, version, self._key, guard=guard, on_size=on_size, automatic=automatic,
                              portable=self.portable)
            current = self._resolve_current(client, guard=guard)
            package = target.package
            if self.portable and saved is not None:
                if ((saved.current.package.version == self._version and saved.current != current)
                        or (saved.package.version == self._version and saved.target != current)):
                    raise DownloadError("INVALID")
            if saved and saved.package.version == version:
                if saved.package != package:
                    raise DownloadError("INVALID")
                if not saved.expired() and saved.current == current:
                    try:
                        if verify_cached(saved, cancel=cancel):
                            self.check_instance()
                            return saved
                    except DownloadError as error:
                        if error.code != "INVALID":
                            raise
                        # 原文件已变动时只重下到新位置，保留无法再确认的旧文件。
            def check_space(remaining):
                if shutil.disk_usage(self._root).free < remaining + 1024 * 1024:
                    raise DownloadError("STORAGE")

            def receiving(phase, received, total):
                # ZIP 与同卷展开区可能位于不同磁盘，按实际写入量单独复核缓存空间。
                if self.portable and received:
                    check_space(total - received)
                progress(phase, received, total)

            def receive(stream):
                _receive(client, target, stream, guard, receiving)
                self.check_instance()

            check_space(package.size)
            self.check_instance()
            download = save_package(
                self._root, package, target.manifest, target.signature, cancel=cancel, progress=progress,
                key=self._key, previous=saved, receive=receive, current=current,
            )
            if saved:
                try:
                    verify_cached(saved, remove=True)
                except (OSError, DownloadError):
                    # 新包已经验证并提交。其他实例占用或归属不明的旧文件不能强删。
                    pass
            return download

    def recheck(self, download: VerifiedDownload, *, cancel: Event) -> VerifiedDownload:
        """安装前必须重新确认该版仍公开、签名和本地文件仍符合本次同意。"""
        with self._locked() as saved:
            if cancel.is_set():
                raise DownloadError("CANCELLED")
            if saved is None or saved != download or saved.expired():
                raise DownloadError("EXPIRED")
            version = saved.package.version
            if version_parts(version) <= self._current:
                raise DownloadError("INVALID")
            client = GitHubDownload(cancel)
            target = _resolve(client, version, self._key, portable=self.portable)
            if (target.package != saved.package or self.portable and
                    (target.signed() != saved.target or self._resolve_current(client) != saved.current)):
                raise DownloadError("INVALID")
            if not verify_cached(saved, cancel=cancel) or saved.expired():
                raise DownloadError("EXPIRED")
            self.check_instance()
            return saved


__all__ = ["DownloadError", "UpdateDownloader", "VerifiedDownload"]
