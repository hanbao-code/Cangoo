"""便携更新只允许已核实的本机内置盘。库文件的选址与改密不使用此限制。"""

from __future__ import annotations

from contextlib import ExitStack, contextmanager
import ctypes
from ctypes import wintypes as wt
from pathlib import Path
import stat
import struct
from uuid import UUID

from core.key_files import pinned_directory


_kernel = ctypes.WinDLL("kernel32", use_last_error=True)
_setup = ctypes.WinDLL("setupapi", use_last_error=True, winmode=0x800)
_cfg = ctypes.WinDLL("cfgmgr32", use_last_error=True, winmode=0x800)
_kernel.CreateFileW.argtypes = (wt.LPCWSTR, wt.DWORD, wt.DWORD, wt.LPVOID, wt.DWORD, wt.DWORD, wt.HANDLE)
_kernel.CreateFileW.restype = wt.HANDLE
_kernel.CloseHandle.argtypes = (wt.HANDLE,)
_kernel.GetFinalPathNameByHandleW.argtypes = (wt.HANDLE, wt.LPWSTR, wt.DWORD, wt.DWORD)
_kernel.GetDriveTypeW.argtypes = (wt.LPCWSTR,)
_kernel.CompareStringOrdinal.argtypes = (wt.LPCWSTR, ctypes.c_int, wt.LPCWSTR, ctypes.c_int, wt.BOOL)
_kernel.DeviceIoControl.argtypes = (wt.HANDLE, wt.DWORD, wt.LPVOID, wt.DWORD, wt.LPVOID, wt.DWORD,
                                   wt.LPDWORD, wt.LPVOID)
_setup.SetupDiGetClassDevsW.argtypes = (wt.LPVOID, wt.LPCWSTR, wt.HWND, wt.DWORD)
_setup.SetupDiGetClassDevsW.restype = wt.HANDLE
_setup.SetupDiEnumDeviceInterfaces.argtypes = (wt.HANDLE, wt.LPVOID, wt.LPVOID, wt.DWORD, wt.LPVOID)
_setup.SetupDiGetDeviceInterfaceDetailW.argtypes = (wt.HANDLE, wt.LPVOID, wt.LPVOID, wt.DWORD, wt.LPDWORD, wt.LPVOID)
_setup.SetupDiDestroyDeviceInfoList.argtypes = (wt.HANDLE,)
_cfg.CM_Locate_DevNodeW.argtypes = (wt.LPDWORD, wt.LPWSTR, wt.DWORD)
_cfg.CM_Get_Parent.argtypes = (wt.LPDWORD, wt.DWORD, wt.DWORD)
_cfg.CM_Get_DevNode_Registry_PropertyW.argtypes = (wt.DWORD, wt.DWORD, wt.LPDWORD, wt.LPVOID, wt.LPDWORD, wt.DWORD)

_DISK_INTERFACE = UUID("53f56307-b6bf-11d0-94f2-00a0c91efb8b").bytes_le
_FIXED_BUSES = {3, 10, 11, 17, 19}  # ATA、SAS、SATA、NVMe、UFS
_STORAGE_NUMBER = 0x2D1080
_STORAGE_QUERY = 0x2D1400
_HOTPLUG_INFO = 0x2D0C14
_DISK_EXTENTS = 0x560000


class _Device(ctypes.Structure):
    # SP_DEVICE_INTERFACE_DATA 与 SP_DEVINFO_DATA 的第三字段分别是标志与设备节点号。
    _fields_ = [("size", wt.DWORD), ("guid", wt.BYTE * 16), ("node", wt.DWORD), ("reserved", wt.LPVOID)]


def _require(valid):
    if not valid:
        raise OSError("无法确认便携目录位于本机内置盘")


@contextmanager
def _open(name, *, directory=False):
    # 卷与磁盘只查询元数据，不申请原始读写权限。
    handle = _kernel.CreateFileW(name, 0x80 if directory else 0, 3 if directory else 7, None, 3,
                                 0x02200000 if directory else 0, None)
    _require(handle != wt.HANDLE(-1).value)
    try:
        yield handle
    finally:
        _kernel.CloseHandle(handle)


def _query(handle, command, capacity):
    request = bytes(12) if command == _STORAGE_QUERY else b""
    buffer, used = ctypes.create_string_buffer(capacity), wt.DWORD()
    if command == _HOTPLUG_INFO:
        wt.DWORD.from_buffer(buffer).value = capacity
    _require(_kernel.DeviceIoControl(handle, command, request or None, len(request), buffer, capacity,
                                     ctypes.byref(used), None))
    _require(used.value == capacity or command == _STORAGE_QUERY and 40 <= used.value <= capacity)
    return buffer.raw[:used.value]


def _fixed_bus(handle):
    storage = _query(handle, _STORAGE_QUERY, 4096)
    version, size, kind, removable, bus = struct.unpack_from("<IIBxB17xI", storage)
    _require(40 <= version <= size <= len(storage) and kind == 0 and not removable and bus in _FIXED_BUSES)
    size, removable, media_hot, device_hot, _ = struct.unpack("<IBBBB", _query(handle, _HOTPLUG_INFO, 8))
    _require(size == 8 and not (removable or media_hot or device_hot))
    return bus


def _property(node, key):
    kind, value, size = wt.DWORD(), wt.DWORD(), wt.DWORD(4)
    _require(_cfg.CM_Get_DevNode_Registry_PropertyW(node, key, ctypes.byref(kind), ctypes.byref(value),
                                                   ctypes.byref(size), 0) == 0)
    _require(kind.value == 4 and size.value == 4)
    return value.value


def _require_fixed_chain(node):
    # 移动硬盘可能报告固定磁盘，外接 NVMe 也可能只在上游节点暴露可移除属性。
    root, parent = wt.DWORD(), wt.DWORD()
    _require(_cfg.CM_Locate_DevNodeW(ctypes.byref(root), None, 0) == 0 and node != root.value)
    for _ in range(64):
        # CM_DRP_REMOVAL_POLICY / HW_DEFAULT 均须为 EXPECT_NO_REMOVAL。
        _require(_property(node, 0x20) == 1 and _property(node, 0x21) == 1)
        # 拒绝可弹出、可移除、扩展坞和允许意外移除的设备。
        _require(not _property(node, 0x10) & 0x8E)
        _require(_cfg.CM_Get_Parent(ctypes.byref(parent), node, 0) == 0)
        node = parent.value
        if node == root.value:
            return
    raise OSError("设备父级异常")


def _disk_number(handle):
    kind, number, partition = struct.unpack("<III", _query(handle, _STORAGE_NUMBER, 12))
    _require(kind == 7 and number != 0xFFFFFFFF)
    return number, partition


def _require_match(number, bus):
    group = _setup.SetupDiGetClassDevsW(_DISK_INTERFACE, None, None, 0x12)  # 在场的磁盘接口
    _require(group != wt.HANDLE(-1).value)
    try:
        for index in range(256):
            interface, device = _Device(ctypes.sizeof(_Device)), _Device(ctypes.sizeof(_Device))
            _require(_setup.SetupDiEnumDeviceInterfaces(group, None, _DISK_INTERFACE, index, ctypes.byref(interface)))
            details, used = ctypes.create_string_buffer(8192), wt.DWORD()
            # x64 下 SP_DEVICE_INTERFACE_DETAIL_DATA_W 的结构大小为 8，路径紧跟首个 DWORD。
            wt.DWORD.from_buffer(details).value = 8
            _require(_setup.SetupDiGetDeviceInterfaceDetailW(group, ctypes.byref(interface), details,
                                                             len(details), ctypes.byref(used), ctypes.byref(device)))
            _require(8 <= used.value <= len(details) and used.value % 2 == 0)
            name = ctypes.wstring_at(ctypes.addressof(details) + 4, (used.value - 4) // 2)
            _require(name.startswith("\\\\?\\") and name.endswith("\0") and "\0" not in name[:-1])
            with ExitStack() as stack:
                try:
                    disk = stack.enter_context(_open(name[:-1]))
                    actual, partition = _disk_number(disk)
                except OSError:
                    # 同机其他磁盘可能没有介质。仍须找到与目标卷区段完全相符的物理设备。
                    continue
                if actual != number:
                    continue
                _require(partition == 0 and _fixed_bus(disk) == bus)
                _require_fixed_chain(device.node)
                return
    finally:
        _setup.SetupDiDestroyDeviceInfoList(group)
    raise OSError("未找到对应磁盘")


def _require_internal(volume):
    # 只接受一个非空物理区段，拒绝跨盘、虚拟盘和卷与设备映射不一致的情况。
    count, number, start, length = struct.unpack("<I4xI4xqq", _query(volume, _DISK_EXTENTS, 32))
    device, partition = _disk_number(volume)
    _require(count == 1 and number == device and start >= 0 and length > 0 and 0 < partition < 0xFFFFFFFF)
    _require_match(number, _fixed_bus(volume))
    _require(_disk_number(volume) == (number, partition))


def volume_identity(directory: Path) -> tuple[int, int]:
    """每次重查实际挂载卷。结果是目录的卷序号和文件号，不保留更新许可。"""
    _require(isinstance(directory, Path) and directory.is_absolute() and len(directory.drive) == 2
             and _kernel.GetDriveTypeW(directory.anchor) == 3)
    # 复用逐级目录锁及实际卷的 NTFS、持续 ACL、只读标志检查。
    with pinned_directory(directory) as identity, _open(str(directory), directory=True) as handle:
        name = ctypes.create_unicode_buffer(32768)
        count = _kernel.GetFinalPathNameByHandleW(handle, name, len(name), 0)
        _require(0 < count < len(name) and
                 _kernel.CompareStringOrdinal(name, -1, "\\\\?\\" + str(directory), -1, True) == 2)
        count = _kernel.GetFinalPathNameByHandleW(handle, name, len(name), 1)
        root, sep, _ = name.value.partition("}\\")
        _require(0 < count < len(name) and root.startswith("\\\\?\\Volume{") and sep and
                 _kernel.GetDriveTypeW(root + sep) == 3)
        with _open(root + "}") as volume:
            _require_internal(volume)
        current = directory.lstat()
        _require(not current.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT and
                 (current.st_dev, current.st_ino) == identity)
        return identity
