"""向 Windows 附件服务提交已经验签的便携包。系统拒绝或文件变化时中止。"""

import ctypes
from ctypes import wintypes as wt
from pathlib import Path
from uuid import UUID

from .update_manifest import UpdatePackage, manifest_fields


def check_download_origin(path: Path, package: UpdatePackage) -> None:
    name = manifest_fields("windows", package.version, portable=True)["name"]
    if package.name != name or not path.is_absolute() or path.suffix.lower() != ".zip":
        raise ValueError("便携包来源不明")
    source = "https://github.com/hanbao-code/Cangoo/releases/download/windows-v" + package.version + "/" + name
    ole = ctypes.WinDLL("ole32", winmode=0x800)
    ole.CoInitializeEx.argtypes = [wt.LPVOID, wt.DWORD]
    ole.CoUninitialize.argtypes, ole.CoUninitialize.restype = [], None
    ole.CoCreateInstance.argtypes = [wt.LPVOID, wt.LPVOID, wt.DWORD, wt.LPVOID, ctypes.POINTER(wt.LPVOID)]
    clsid = UUID("4125dd96-e03a-4103-8f70-e0597d803b9c").bytes_le
    interface = UUID("73db1241-1e85-4581-8e4f-a81e1d0f8c57").bytes_le
    instance = wt.LPVOID()
    hr = ole.CoInitializeEx(None, 2)
    if hr < 0:
        raise OSError("无法初始化系统附件检查")
    try:
        if ole.CoCreateInstance(clsid, None, 1, interface, ctypes.byref(instance)) != 0 or not instance:
            raise OSError("无法启动系统附件检查")
        methods = ctypes.cast(instance, ctypes.POINTER(ctypes.POINTER(wt.LPVOID))).contents
        command = ctypes.WINFUNCTYPE(wt.LONG, wt.LPVOID)
        setting = ctypes.WINFUNCTYPE(wt.LONG, wt.LPVOID, wt.LPCWSTR)
        try:
            # IAttachmentExecute 的 SetSource、SetLocalPath、Save。后续按原回执再次核对文件身份和字节。
            if (setting(methods[7])(instance, source) != 0 or setting(methods[5])(instance, str(path)) != 0
                    or command(methods[11])(instance) != 0):
                raise OSError("Windows 拒绝或未能核实下载文件")
        finally:
            command(methods[2])(instance)
    finally:
        ole.CoUninitialize()
