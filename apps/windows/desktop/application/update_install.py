"""正式安装版与便携版分别核对身份，只有安全退出完成后才能交接。"""

from __future__ import annotations

from contextlib import ExitStack
import ctypes
from dataclasses import dataclass
import hashlib
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
from typing import TYPE_CHECKING

from desktop.host.diagnostics import PRODUCT_RENDERING
from desktop.runtime_paths import (
    DeploymentMode, ProductRuntimePaths, RuntimePaths, _known_folder, _windows_directory,
    database_candidate_syntax_is_safe,
)

from .update_key import UPDATE_PUBLIC_KEY
from .update_manifest import WINDOWS_APP_ID, version_parts

if TYPE_CHECKING:
    from .update_download import VerifiedDownload
    from .portable_install import PreparedPortable


@dataclass(frozen=True)
class Installation:
    scope: str
    directory: Path
    version: str
    cache_root: Path | None = None
    identity: tuple[int, ...] = ()


@dataclass(frozen=True)
class InstallRequest:
    installation: Installation
    download: VerifiedDownload
    language: str = "zh"
    prepared: PreparedPortable | None = None


def _regular(path: Path, *, directory: bool = False) -> None:
    info = path.lstat()
    if (info.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT
            or (not stat.S_ISDIR(info.st_mode) if directory else
                not stat.S_ISREG(info.st_mode) or info.st_nlink != 1)):
        raise ValueError("更新路径不安全")


def _registration(root, subkey: str) -> tuple[Path, str] | None:
    import winreg

    try:
        opened = winreg.OpenKey(root, subkey, 0, winreg.KEY_READ | winreg.KEY_WOW64_64KEY)
    except FileNotFoundError:
        return None
    with opened:
        path, path_kind = winreg.QueryValueEx(opened, "InstallLocation")
        version, version_kind = winreg.QueryValueEx(opened, "DisplayVersion")
        if path_kind != winreg.REG_SZ or version_kind != winreg.REG_SZ or not path:
            raise ValueError("安装信息不完整")
        return Path(path), version


def _legacy_present() -> bool:
    """任何旧 MSI 登记或查询不确定时都留给原安装维护流程。"""
    query = ctypes.WinDLL("msi.dll", winmode=0x800).MsiEnumRelatedProductsW
    query.argtypes = (ctypes.c_wchar_p, ctypes.c_uint32, ctypes.c_uint32, ctypes.c_wchar_p)
    query.restype = ctypes.c_uint32
    return query("{91633B47-721D-5FB4-85E9-3B45F90CB0D3}", 0, 0, ctypes.create_unicode_buffer(39)) != 259


def _registered_installation(directory: Path, version: str) -> Installation | None:
    import winreg

    if sys.platform != "win32" or getattr(sys, "frozen", False) is not True:
        return None
    identity = getattr(sys, "_cangoo_inno_identity", None)
    if identity is None:
        return None
    app_id, compiled_version, helper_hash, isolated = identity
    version_parts(version)
    if (compiled_version != version or not re.fullmatch("[0-9a-f]{64}", helper_hash)
            or Path(sys.executable) != directory / "Cangoo.exe"
            or not directory.is_absolute() or not database_candidate_syntax_is_safe(directory)
            or os.path.lexists(directory / "portable.mode")
            or ctypes.windll.shell32.IsUserAnAdmin()):
        return None
    if isolated:
        if (not re.fullmatch(r"Cangoo\.Inno\.Acceptance\.[0-9a-f]{8}", app_id)
                or not Path(isolated).name.endswith("_" + app_id.split(".")[-1])):
            return None
    elif app_id != WINDOWS_APP_ID or _legacy_present():
        return None
    subkey = rf"Software\Microsoft\Windows\CurrentVersion\Uninstall\{app_id}_is1"
    user = _registration(winreg.HKEY_CURRENT_USER, subkey)
    machine = _registration(winreg.HKEY_LOCAL_MACHINE, subkey)
    if bool(user) == bool(machine) or (user or machine) != (directory, version):
        return None
    if machine:
        leaf = "CangooInnoAcceptance_" + app_id.split(".")[-1] if isolated else "Cangoo"
        if directory != _known_folder("6d809377-6af0-444b-8957-a3773f02200e") / leaf:
            return None
    elif isolated and not directory.is_relative_to(Path(isolated) / "locations"):
        return None
    for parent in (directory / "_internal", directory, *directory.parents):
        _regular(parent, directory=True)
    for name in ("Cangoo.exe", "unins000.exe", "install_files.txt", "_internal/cangoo_update.exe"):
        _regular(directory / name)
    with (directory / "install_files.txt").open(encoding="utf-8-sig") as manifest:
        if manifest.readline(128).rstrip("\n") != "CANGOO-FILES-1 " + app_id:
            return None
    return Installation("machine" if machine else "user", directory, version)


def is_portable(paths: RuntimePaths) -> bool:
    return isinstance(paths, ProductRuntimePaths) and paths.mode is DeploymentMode.PORTABLE


def detect_installation(paths: RuntimePaths, current_version: str) -> Installation | None:
    if not isinstance(paths, ProductRuntimePaths) or sys.platform != "win32":
        return None
    try:
        if is_portable(paths):
            from .portable_install import detect
            return detect(paths.executable_dir, current_version)
        if paths.mode is not DeploymentMode.INSTALLED:
            return None
        return _registered_installation(paths.executable_dir, current_version)
    except (OSError, ValueError, TypeError, RuntimeError):
        return None


def prepare_portable(installation, download, *, cancel, progress):
    from .portable_install import prepare
    return prepare(installation, download, cancel=cancel, progress=progress)


def discard_preparation(prepared):
    if prepared is not None:
        prepared.discard()


def portable_updated(installation):
    from .portable_install import reconcile
    return reconcile(installation)


def _hold_file(stack: ExitStack, path: Path) -> None:
    """缓存的父链和写锁由 locked_cache 固定，执行文件只允许共享读取。"""
    kernel = ctypes.WinDLL("kernel32")
    create = kernel.CreateFileW
    create.argtypes = (ctypes.c_wchar_p, ctypes.c_uint32, ctypes.c_uint32, ctypes.c_void_p,
                       ctypes.c_uint32, ctypes.c_uint32, ctypes.c_void_p)
    create.restype = ctypes.c_void_p
    handle = create(str(path), 0x80000000, 1, None, 3, 0x00200000, None)
    if handle == ctypes.c_void_p(-1).value:
        raise OSError("无法固定更新路径")
    stack.callback(kernel.CloseHandle, ctypes.c_void_p(handle))
    _regular(path)


def _check_hash(path: Path, size: int, expected: str) -> None:
    if path.stat().st_size != size:
        raise ValueError("更新文件大小错误")
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    if digest.hexdigest() != expected:
        raise ValueError("更新文件摘要错误")


def _stage_helper(stack: ExitStack, directory: Path, cache: Path, expected: str) -> Path:
    from .update_download_cache import stage_helper

    source = directory / "_internal/cangoo_update.exe"
    _hold_file(stack, source)
    size = source.stat().st_size
    if not 0 < size < 4 * 1024 * 1024:
        raise ValueError("更新助手大小错误")
    _check_hash(source, size, expected)
    helper = stage_helper(cache, source.read_bytes(), expected)
    _hold_file(stack, helper)
    _check_hash(helper, size, expected)
    return helper


def _helper_environment() -> dict[str, str]:
    """独立启动更新助手。只撤下本进程初始化 Qt 时写入的绘制设置。"""
    environment = os.environ.copy()
    for name, value in PRODUCT_RENDERING:
        if name in environment:
            if environment[name] != value:
                raise ValueError("应用绘制环境已变化")
            del environment[name]
    # 新版在同一路径启动，要求冻结器把它当作全新的应用，不能沿用上一代进程状态。
    environment["PYINSTALLER_RESET_ENVIRONMENT"] = "1"
    return environment


def _start_helper(stack: ExitStack, helper: Path, request: InstallRequest) -> None:
    kernel = ctypes.WinDLL("kernel32")
    kernel.OpenProcess.argtypes = (ctypes.c_uint32, ctypes.c_int, ctypes.c_uint32)
    kernel.OpenProcess.restype = ctypes.c_void_p
    # 仅赋予该助手等待和查询本进程的资格，不能靠 PID 猜测父进程是否已安全退出。
    parent = kernel.OpenProcess(0x00101000, True, os.getpid())
    if not parent:
        raise OSError("无法建立更新交接")
    stack.callback(kernel.CloseHandle, ctypes.c_void_p(parent))
    kernel.CreateEventW.restype = ctypes.c_void_p
    ready = kernel.CreateEventW(None, False, False, None)
    if not ready:
        raise OSError("无法建立更新接收事件")
    stack.callback(kernel.CloseHandle, ctypes.c_void_p(ready))
    os.set_handle_inheritable(ready, True)
    startup = subprocess.STARTUPINFO()
    startup.lpAttributeList = {"handle_list": [parent, ready]}
    old = request.installation
    package = request.download.package
    if old.scope == "portable":
        data = "\n".join((str(parent), str(ready), request.language, request.prepared.operation))
    else:
        data = "\n".join((str(parent), str(ready), request.language, str(old.directory), old.scope, old.version,
                          package.version, request.download.path.name, str(package.size),
                          *(str(value) for value in request.download.identity), package.sha256))
    system = _windows_directory() / "System32"
    # 冻结程序的 DLL 搜索目录只适用于自身，不能由安装器继承。
    if not kernel.SetDllDirectoryW(None):
        raise OSError("无法准备更新助手")
    try:
        process = subprocess.Popen(
            [str(helper)], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            cwd=system, startupinfo=startup, close_fds=True, env=_helper_environment(),
        )
    finally:
        kernel.SetDllDirectoryW(ctypes.c_wchar_p(sys._MEIPASS))
    with process.stdin:
        # 只把当前仍有的前台资格交给刚启动的助手。用户已经切走时由系统拒绝。
        if 0 < process.pid < 0xFFFFFFFF:
            ctypes.windll.user32.AllowSetForegroundWindow(process.pid)
        process.stdin.write(data.encode("utf-16le"))
    # 父进程结束后不能可靠查询其映像名，必须等助手核实身份并明确接收。
    if kernel.WaitForSingleObject(ctypes.c_void_p(ready), 10000) != 0:
        raise OSError("更新助手未接收请求")


def launch_install(request: InstallRequest) -> bool:
    """仅在正式入口确认安全退出之后调用，返回值只代表成功移交。"""
    from .update_download_cache import DownloadError, locked_cache, read_receipt

    try:
        old = request.installation
        if old.scope == "portable":
            from .portable_install import handoff
            return handoff(request, _start_helper)
        if request.prepared is not None:
            raise ValueError("安装版不能接收便携更新任务")
        if _registered_installation(old.directory, old.version) != old or request.language not in ("zh", "en"):
            raise ValueError("原安装状态已变化")
        _, _, helper_hash, isolated = sys._cangoo_inno_identity
        base = (Path(isolated) / "data/local" if isolated else
                _known_folder("f1b32785-6fba-4fcf-9d55-7b8e7f157091"))
        cache = base / "cangoo/Updates"
        path = request.download.path
        package = request.download.package
        if path.parent != cache or version_parts(package.version) <= version_parts(old.version):
            raise ValueError("更新来源不匹配")
        with locked_cache(cache, create=False) as active, ExitStack() as stack:
            if not active or read_receipt(cache, UPDATE_PUBLIC_KEY) != request.download or request.download.expired():
                raise ValueError("更新证明已变化")
            _hold_file(stack, path)
            info = path.stat()
            if (info.st_dev, info.st_ino, info.st_ctime_ns) != request.download.identity:
                raise ValueError("更新文件已变化")
            _check_hash(path, package.size, package.sha256)
            helper = _stage_helper(stack, old.directory, cache, helper_hash)
            _start_helper(stack, helper, request)
        return True
    except (DownloadError, OSError, ValueError, RuntimeError, AttributeError, TypeError):
        discard_preparation(request.prepared)
        message = ("Could not start the update. Reopen Cangoo and check for updates." if request.language == "en"
                   else "未能启动升级。请重新打开小仓检查更新。")
        ctypes.windll.user32.MessageBoxW(None, message, "Cangoo", 0x10)
        return False
