// SPDX-License-Identifier: MIT
// 许可见本目录 LICENSE。
#include "portable_volume.h"

#include <windows.h>
#include <cfgmgr32.h>
#include <setupapi.h>
#include <winioctl.h>

#include <algorithm>
#include <array>
#include <cstring>
#include <cwchar>
#include <memory>
#include <vector>

#pragma comment(lib, "setupapi.lib")
#pragma comment(lib, "cfgmgr32.lib")
#pragma comment(lib, "uuid.lib")

namespace portable {
namespace {

struct Closer {
    void operator()(HANDLE handle) const noexcept { CloseHandle(handle); }
};
using Handle = std::unique_ptr<void, Closer>;

struct ListCloser {
    void operator()(HDEVINFO group) const noexcept { SetupDiDestroyDeviceInfoList(group); }
};
using DeviceList = std::unique_ptr<void, ListCloser>;

// 卷与物理设备仅以零访问权打开，禁止对磁盘做原始读写。
Handle Device(const wchar_t* path) {
    const auto handle = CreateFileW(path, 0, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                                    nullptr, OPEN_EXISTING, 0, nullptr);
    return Handle(handle == INVALID_HANDLE_VALUE ? nullptr : handle);
}

template<typename T>
bool Query(HANDLE device, DWORD code, T& result) {
    DWORD used = 0;
    return DeviceIoControl(device, code, nullptr, 0, &result, sizeof(result), &used, nullptr) &&
           used == sizeof(result);
}

bool FixedBus(HANDLE handle, STORAGE_BUS_TYPE& bus) {
    STORAGE_PROPERTY_QUERY request{};
    request.PropertyId = StorageDeviceProperty;
    request.QueryType = PropertyStandardQuery;
    std::array<BYTE, 4096> buffer{};
    DWORD used = 0;
    if (!DeviceIoControl(handle, IOCTL_STORAGE_QUERY_PROPERTY, &request, sizeof(request), buffer.data(),
                         static_cast<DWORD>(buffer.size()), &used, nullptr) ||
        used < sizeof(STORAGE_DEVICE_DESCRIPTOR) || used > buffer.size()) return false;
    STORAGE_DEVICE_DESCRIPTOR descriptor{};
    std::memcpy(&descriptor, buffer.data(), sizeof(descriptor));
    if (descriptor.Version < sizeof(descriptor) || descriptor.Size < descriptor.Version || descriptor.Size > used ||
        descriptor.DeviceType != 0 || descriptor.RemovableMedia) return false;
    bus = descriptor.BusType;
    if (bus != BusTypeAta && bus != BusTypeSas && bus != BusTypeSata && bus != BusTypeNvme && bus != BusTypeUfs)
        return false;

    STORAGE_HOTPLUG_INFO hot{};
    hot.Size = sizeof(hot);
    return Query(handle, IOCTL_STORAGE_GET_HOTPLUG_INFO, hot) && hot.Size == sizeof(hot) &&
           !hot.MediaRemovable && !hot.MediaHotplug && !hot.DeviceHotplug;
}

bool Property(DEVINST node, ULONG key, DWORD& value) {
    ULONG kind = 0, bytes = sizeof(value);
    return CM_Get_DevNode_Registry_PropertyW(node, key, &kind, &value, &bytes, 0) == CR_SUCCESS &&
           kind == REG_DWORD && bytes == sizeof(value);
}

bool FixedChain(DEVINST node) {
    // 设备自身可能报告为固定 NVMe，但其上游控制器或扩展坞可拔出。
    DEVINST root = 0;
    if (CM_Locate_DevNodeW(&root, nullptr, CM_LOCATE_DEVNODE_NORMAL) != CR_SUCCESS || node == root) return false;
    for (unsigned level = 0; level < 64; ++level) {
        DWORD policy = 0, hardware = 0, capabilities = 0;
        if (!Property(node, CM_DRP_REMOVAL_POLICY, policy) || policy != CM_REMOVAL_POLICY_EXPECT_NO_REMOVAL ||
            !Property(node, CM_DRP_REMOVAL_POLICY_HW_DEFAULT, hardware) || hardware != CM_REMOVAL_POLICY_EXPECT_NO_REMOVAL ||
            !Property(node, CM_DRP_CAPABILITIES, capabilities) ||
            (capabilities & (CM_DEVCAP_EJECTSUPPORTED | CM_DEVCAP_REMOVABLE |
                             CM_DEVCAP_DOCKDEVICE | CM_DEVCAP_SURPRISEREMOVALOK))) return false;
        DEVINST parent = 0;
        if (CM_Get_Parent(&parent, node, 0) != CR_SUCCESS) return false;
        if (parent == root) return true;
        node = parent;
    }
    return false;
}

bool MatchesDisk(DWORD number, STORAGE_BUS_TYPE bus) {
    const auto group = SetupDiGetClassDevsW(&GUID_DEVINTERFACE_DISK, nullptr, nullptr,
                                             DIGCF_PRESENT | DIGCF_DEVICEINTERFACE);
    if (group == INVALID_HANDLE_VALUE) return false;
    DeviceList devices(group);
    for (DWORD index = 0; index < 256; ++index) {
        SP_DEVICE_INTERFACE_DATA interfaceData{};
        SP_DEVINFO_DATA device{};
        device.cbSize = sizeof(device);
        interfaceData.cbSize = sizeof(interfaceData);
        if (!SetupDiEnumDeviceInterfaces(group, nullptr, &GUID_DEVINTERFACE_DISK, index, &interfaceData)) return false;
        alignas(SP_DEVICE_INTERFACE_DETAIL_DATA_W) BYTE buffer[8192]{};
        auto* detail = reinterpret_cast<SP_DEVICE_INTERFACE_DETAIL_DATA_W*>(buffer);
        detail->cbSize = sizeof(*detail);
        DWORD used = 0;
        if (!SetupDiGetDeviceInterfaceDetailW(group, &interfaceData, detail, sizeof(buffer), &used, &device) ||
            used < sizeof(*detail) || used > sizeof(buffer) || used % sizeof(wchar_t)) return false;
        const auto count = (used - offsetof(SP_DEVICE_INTERFACE_DETAIL_DATA_W, DevicePath)) / sizeof(wchar_t);
        std::wstring name(detail->DevicePath, count);
        if (name.rfind(L"\\\\?\\", 0) != 0 || name.find(L'\0') != count - 1) return false;
        const auto handle = Device(name.c_str());
        STORAGE_DEVICE_NUMBER physical{};
        if (!handle || !Query(handle.get(), IOCTL_STORAGE_GET_DEVICE_NUMBER, physical) ||
            physical.DeviceType != FILE_DEVICE_DISK || physical.DeviceNumber != number) continue;
        STORAGE_BUS_TYPE actual{};
        return physical.PartitionNumber == 0 && FixedBus(handle.get(), actual) &&
               actual == bus && FixedChain(device.DevInst);
    }
    return false;
}

bool InternalVolume(HANDLE handle) {
    // 只接受一个物理区段。拒绝跨盘以及查询期间映射发生变化的卷。
    VOLUME_DISK_EXTENTS extents{};
    STORAGE_DEVICE_NUMBER device{}, checked{};
    STORAGE_BUS_TYPE bus{};
    return Query(handle, IOCTL_VOLUME_GET_VOLUME_DISK_EXTENTS, extents) &&
           extents.NumberOfDiskExtents == 1 && extents.Extents[0].StartingOffset.QuadPart >= 0 &&
           extents.Extents[0].ExtentLength.QuadPart > 0 &&
           Query(handle, IOCTL_STORAGE_GET_DEVICE_NUMBER, device) && device.DeviceType == FILE_DEVICE_DISK &&
           device.DeviceNumber != MAXDWORD && device.DeviceNumber == extents.Extents[0].DiskNumber &&
           device.PartitionNumber > 0 && device.PartitionNumber != MAXDWORD &&
           FixedBus(handle, bus) && MatchesDisk(device.DeviceNumber, bus) &&
           Query(handle, IOCTL_STORAGE_GET_DEVICE_NUMBER, checked) && checked.DeviceType == FILE_DEVICE_DISK &&
           checked.DeviceNumber == device.DeviceNumber && checked.PartitionNumber == device.PartitionNumber;
}

bool CheckMountedVolume(HANDLE directory, const std::wstring& path, DWORD serial) {
    wchar_t filesystem[261]{};
    DWORD flags = 0, checked = 0;
    if (!GetVolumeInformationByHandleW(directory, nullptr, 0, &checked, nullptr, &flags, filesystem, 261) ||
        checked != serial || _wcsicmp(filesystem, L"NTFS") != 0 ||
        !(flags & FILE_PERSISTENT_ACLS) || (flags & FILE_READ_ONLY_VOLUME)) return false;
    // 目录已被固定，仍核对系统返回的实际路径与卷名，不能用来路不明的盘符别名替代。
    std::vector<wchar_t> name(32768);
    const auto length = static_cast<DWORD>(name.size());
    const DWORD count = GetFinalPathNameByHandleW(directory, name.data(), length, VOLUME_NAME_DOS);
    if (!count || count >= length || CompareStringOrdinal(name.data(), -1, (L"\\\\?\\" + path).c_str(),
                                                          -1, TRUE) != CSTR_EQUAL) return false;
    const DWORD size = GetFinalPathNameByHandleW(directory, name.data(), length, VOLUME_NAME_GUID);
    if (!size || size >= length) return false;
    std::wstring mount(name.data(), size);
    const auto end = mount.find(L"}\\");
    if (mount.rfind(L"\\\\?\\Volume{", 0) != 0 || end == std::wstring::npos) return false;
    mount.resize(end + 2);
    if (GetDriveTypeW(mount.c_str()) != DRIVE_FIXED) return false;
    mount.pop_back();
    const auto volume = Device(mount.c_str());
    return volume && InternalVolume(volume.get());
}

bool ValidPart(const std::wstring& part) {
    if (part.empty() || part.back() == L'.' || part.back() == L' ') return false;
    auto stem = part.substr(0, part.find(L'.'));
    while (!stem.empty() && stem.back() == L' ') stem.pop_back();
    for (auto& ch : stem) {
        if (ch >= L'a' && ch <= L'z') ch = static_cast<wchar_t>(ch - L'a' + L'A');
    }
    if (stem == L"CON" || stem == L"PRN" || stem == L"AUX" || stem == L"NUL" ||
        stem == L"CONIN$" || stem == L"CONOUT$") return false;
    return !(stem.size() == 4 && (stem.substr(0, 3) == L"COM" || stem.substr(0, 3) == L"LPT") &&
             std::wcschr(L"123456789\u00b9\u00b2\u00b3", stem[3]));
}

}  // namespace

bool LocalDirectory(const std::wstring& path, unsigned long long& serial, unsigned long long& index) noexcept {
    serial = index = 0;
    try {
        if (path.size() < 3 || path.size() >= 32768 || path[1] != L':' || path[2] != L'\\' ||
            !((path[0] >= L'A' && path[0] <= L'Z') || (path[0] >= L'a' && path[0] <= L'z')) ||
            path.find_first_of(L":/<>\"|?*", 2) != std::wstring::npos ||
            std::any_of(path.begin(), path.end(), [](wchar_t ch) { return ch < 32; }) ||
            GetDriveTypeW(path.substr(0, 3).c_str()) != DRIVE_FIXED) return false;
        std::vector<Handle> held;
        BY_HANDLE_FILE_INFORMATION info{};
        for (size_t end = 3;;) {
            const auto handle = CreateFileW(path.substr(0, end).c_str(), FILE_LIST_DIRECTORY | FILE_READ_ATTRIBUTES,
                                             FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING,
                                             FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
            if (handle == INVALID_HANDLE_VALUE) return false;
            Handle owned(handle);
            if (GetFileType(handle) != FILE_TYPE_DISK || !GetFileInformationByHandle(handle, &info) ||
                !(info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) ||
                (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) ||
                !info.dwVolumeSerialNumber || !(info.nFileIndexHigh || info.nFileIndexLow)) return false;
            held.push_back(std::move(owned));
            if (end == path.size()) break;
            const auto start = end == 3 ? 3 : end + 1;
            if (start >= path.size() || path[start] == L'\\') return false;
            end = path.find(L'\\', start);
            if (end == std::wstring::npos) end = path.size();
            if (!ValidPart(path.substr(start, end - start))) return false;
        }
        if (!CheckMountedVolume(held.back().get(), path, info.dwVolumeSerialNumber)) return false;
        const auto check = CreateFileW(path.c_str(), FILE_READ_ATTRIBUTES, FILE_SHARE_READ | FILE_SHARE_WRITE,
                                      nullptr, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
                                      nullptr);
        if (check == INVALID_HANDLE_VALUE) return false;
        Handle current(check);
        BY_HANDLE_FILE_INFORMATION now{};
        if (!GetFileInformationByHandle(check, &now) || (now.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) ||
            now.dwVolumeSerialNumber != info.dwVolumeSerialNumber ||
            now.nFileIndexHigh != info.nFileIndexHigh || now.nFileIndexLow != info.nFileIndexLow) return false;
        serial = info.dwVolumeSerialNumber;
        index = (static_cast<ULONGLONG>(info.nFileIndexHigh) << 32) | info.nFileIndexLow;
        return true;
    } catch (...) {
        return false;
    }
}

}  // namespace portable
