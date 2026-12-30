// SPDX-License-Identifier: MIT
// Inno 维护的原生入口。安装路径与资料清理仍由共用原生实现判断。
#include "inno_support.h"
#include "install_location.h"
#include "user_data_cleanup.h"
#include "user_identity.h"
#include <sddl.h>
#include <shobjidl.h>
#include <shellapi.h>
#include <propkey.h>
#include <wrl/client.h>
#include <memory>
#include <string>

#if defined(CANGOO_INNO_TEST_ROOT) && !defined(CANGOO_CLEANUP_ACCEPTANCE)
#error Inno acceptance requires isolated cleanup as well.
#endif
#if defined(CANGOO_INNO_TEST_LEGACY_MSI_UPGRADE_CODE) && !defined(CANGOO_INNO_TEST_ROOT)
#error An isolated legacy MSI identity requires an acceptance build.
#endif

namespace {
struct HandleCloser {
    void operator()(HANDLE handle) const noexcept { CloseHandle(handle); }
};
struct BoundaryCloser {
    void operator()(HANDLE boundary) const noexcept { DeleteBoundaryDescriptor(boundary); }
};
using Handle = std::unique_ptr<void, HandleCloser>;

Handle CurrentToken() {
    HANDLE token = nullptr;
    if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token)) return {};
    return Handle(token);
}
}

// 私有命名空间本身就是独占凭据。边界要求创建者拥有该用户 SID 或已启用的管理员组，
// 仅知道名称不能替另一账号占位。进程退出也会释放，不能拿上一次的错误码判断本次是否成功。
DWORD WINAPI CangooInnoClaim(LPCWSTR name, BOOL machine, HANDLE* claim) {
    if (!claim || *claim || !name || !*name) return ERROR_INVALID_PARAMETER;
    const auto token = CurrentToken();
    if (!token) return ERROR_ACCESS_DENIED;
    alignas(TOKEN_USER) BYTE data[sizeof(TOKEN_USER) + SECURITY_MAX_SID_SIZE]{};
    DWORD bytes = sizeof(data);
    PSID sid = data;
    if (machine) {
        BOOL member = FALSE;
        if (!CreateWellKnownSid(WinBuiltinAdministratorsSid, nullptr, sid, &bytes) ||
            !CheckTokenMembership(nullptr, sid, &member) || !member) return ERROR_ACCESS_DENIED;
    } else {
        if (!GetTokenInformation(token.get(), TokenUser, data, sizeof(data), &bytes)) return ERROR_ACCESS_DENIED;
        sid = reinterpret_cast<TOKEN_USER*>(data)->User.Sid;
    }
    if (!IsValidSid(sid)) return ERROR_INVALID_SID;
    HANDLE boundary = CreateBoundaryDescriptorW(name, 0);
    if (!boundary) return ERROR_INVALID_PARAMETER;
    // 添加 SID 可以重新分配描述符，必须释放更新后的地址。
    const BOOL added = AddSIDToBoundaryDescriptor(&boundary, sid);
    std::unique_ptr<void, BoundaryCloser> owner(boundary);
    if (!added) return ERROR_ACCESS_DENIED;
    // 边界约束创建者，访问表另行约束打开者，不继承启动进程可能较宽的默认权限。
    alignas(ACL) BYTE storage[sizeof(ACL) + sizeof(ACCESS_ALLOWED_ACE) + SECURITY_MAX_SID_SIZE]{};
    const auto acl = reinterpret_cast<PACL>(storage);
    SECURITY_DESCRIPTOR descriptor{};
    if (!InitializeAcl(acl, sizeof(storage), ACL_REVISION) ||
        !AddAccessAllowedAce(acl, ACL_REVISION, GENERIC_ALL, sid) ||
        !InitializeSecurityDescriptor(&descriptor, SECURITY_DESCRIPTOR_REVISION) ||
        !SetSecurityDescriptorDacl(&descriptor, TRUE, acl, FALSE)) return ERROR_ACCESS_DENIED;
    SECURITY_ATTRIBUTES access{sizeof(SECURITY_ATTRIBUTES), &descriptor, FALSE};
    *claim = CreatePrivateNamespaceW(&access, boundary, name);
    if (*claim) return ERROR_SUCCESS;
    return GetLastError() == ERROR_ALREADY_EXISTS ? ERROR_ALREADY_EXISTS : ERROR_ACCESS_DENIED;
}

// 过渡期间占住旧版的写入名称。新版个人安装之间只共享事件句柄，不等待也不发信号。
// 旧版只能创建互斥体，同名不同类型时会停止。整机首装则须与两种范围的首装互斥。
HANDLE WINAPI CangooInnoLegacyFence(LPCWSTR name, BOOL machine) {
    if (!name || !*name) return nullptr;
    if (machine) {
        const HANDLE guard = CreateMutexW(nullptr, FALSE, name);
        if (guard && GetLastError() == ERROR_ALREADY_EXISTS) {
            CloseHandle(guard);
            return nullptr;
        }
        return guard;
    }
    PSECURITY_DESCRIPTOR raw = nullptr;
    if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(
            L"D:P(A;;0x00100000;;;AU)(A;;GA;;;SY)", SDDL_REVISION_1, &raw, nullptr)) return nullptr;
    SECURITY_ATTRIBUTES access{sizeof(SECURITY_ATTRIBUTES), raw, FALSE};
    const HANDLE guard = CreateEventExW(&access, name, 0, SYNCHRONIZE);
    LocalFree(raw);
    return guard;
}

// 不存在、无权限、已存在三者必须可区分。同一目录和版本被卸载重装也会改变登记时间。
LONGLONG WINAPI CangooInnoRegistration(BOOL machine, LPCWSTR subkey) {
    if (!subkey || !*subkey) return -1;
    HKEY key = nullptr;
    const LONG result = RegOpenKeyExW(machine ? HKEY_LOCAL_MACHINE : HKEY_CURRENT_USER, subkey, 0,
                                      KEY_QUERY_VALUE | KEY_WOW64_64KEY, &key);
    if (result == ERROR_FILE_NOT_FOUND) return 0;
    if (result != ERROR_SUCCESS) return -1;
    FILETIME stamp{};
    const LONG status = RegQueryInfoKeyW(key, nullptr, nullptr, nullptr, nullptr, nullptr,
                                         nullptr, nullptr, nullptr, nullptr, nullptr, &stamp);
    RegCloseKey(key);
    if (status != ERROR_SUCCESS || (stamp.dwHighDateTime & 0x80000000u) ||
        (!stamp.dwHighDateTime && !stamp.dwLowDateTime)) return -1;
    return (static_cast<LONGLONG>(stamp.dwHighDateTime) << 32) | stamp.dwLowDateTime;
}

// 0 只记录或复核目录身份，1 准备写入，2 允许卸载引擎移除空目录。
// 向导停留期间允许其他任务正常结束。写入前按卷、文件编号和原句柄识别同名替换。
DWORD WINAPI CangooInnoFolderHandle(LPCWSTR path, DWORD mode, HANDLE original, HANDLE* folder) {
    if (!path || !*path || !folder || *folder || mode > 2) return ERROR_INVALID_PARAMETER;
    const DWORD access = FILE_READ_ATTRIBUTES | (mode ? FILE_ADD_FILE : 0);
    // 给目录内的文件或恢复子目录改名也需要父目录共享写入。仅在卸载删除阶段排斥写入。
    const DWORD share = FILE_SHARE_READ | (mode == 1 ? 0 : FILE_SHARE_DELETE) | (mode == 2 ? 0 : FILE_SHARE_WRITE);
    HANDLE raw = CreateFileW(path, access, share, nullptr, OPEN_EXISTING,
        FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
    if (raw == INVALID_HANDLE_VALUE) return GetLastError();
    Handle handle(raw);
    BY_HANDLE_FILE_INFORMATION now{};
    if (!GetFileInformationByHandle(raw, &now) || GetFileType(raw) != FILE_TYPE_DISK ||
        !(now.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) || (now.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT))
        return ERROR_FILE_INVALID;
    if (original) {
        BY_HANDLE_FILE_INFORMATION before{};
        if (!GetFileInformationByHandle(original, &before) ||
            before.dwVolumeSerialNumber != now.dwVolumeSerialNumber ||
            before.nFileIndexHigh != now.nFileIndexHigh || before.nFileIndexLow != now.nFileIndexLow ||
            (!now.nFileIndexHigh && !now.nFileIndexLow)) return ERROR_FILE_INVALID;
    }
    *folder = handle.release();
    return ERROR_SUCCESS;
}

DWORD WINAPI CangooInnoMarker(LPCWSTR path, HANDLE* marker) {
    if (!path || !*path || !marker || *marker) return ERROR_INVALID_PARAMETER;
    // 只能新建自己的空文件。正常关闭或进程终止均由系统清除，不能覆盖目录中已有的文件。
    HANDLE file = CreateFileW(path, DELETE, 0, nullptr, CREATE_NEW, FILE_FLAG_DELETE_ON_CLOSE |
        FILE_FLAG_OPEN_REPARSE_POINT | FILE_ATTRIBUTE_TEMPORARY | FILE_ATTRIBUTE_HIDDEN, nullptr);
    if (file != INVALID_HANDLE_VALUE) {
        *marker = file;
        return ERROR_SUCCESS;
    }
    const DWORD error = GetLastError();
    if (error != ERROR_FILE_EXISTS && error != ERROR_ALREADY_EXISTS) return error;
    // 仅探测占用，不读内容。原来就有的同名文件不能当作另一项正在运行的维护。
    file = CreateFileW(path, FILE_READ_DATA, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr,
                       OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
    if (file == INVALID_HANDLE_VALUE) return GetLastError();
    CloseHandle(file);
    return ERROR_FILE_EXISTS;
}

// 0 允许，1 需要普通启动，2 无法核实身份。无分离令牌的电脑仍按实际权限执行。
int WINAPI CangooInnoPersonalMode(LPCWSTR installed) {
    try {
        const auto token = CurrentToken();
        bool elevated = false;
        if (!token || !cangoo::identity::IsElevated(token.get(), elevated)) return 2;
        if (!elevated) return 0;
        TOKEN_ELEVATION_TYPE type{};
        DWORD bytes = 0;
        if (!cangoo::identity::TokenMatchesSession(token.get()) ||
            !GetTokenInformation(token.get(), TokenElevationType, &type, sizeof(type), &bytes) ||
            bytes != sizeof(type)) return 2;
        if (type == TokenElevationTypeDefault) return 0;
        if (type != TokenElevationTypeFull) return 2;
        return cangoo::cleanup::OrdinaryWriteDenied(installed) ? 0 : 1;
    } catch (...) { return 2; }
}

int WINAPI CangooInnoValidateFolder(const wchar_t* path, const wchar_t* installed, BOOL machine) {
    using namespace cangoo::install;
    if (!path) return static_cast<int>(FolderStatus::invalid_path);
    // Pascal 的空字符串可经 ABI 传为 null，表示尚无已登记目录。
    if (!installed) installed = L"";
    try {
#ifdef CANGOO_INNO_TEST_ROOT
        if (!machine) {
            const std::wstring prefix = std::wstring(CANGOO_INNO_TEST_ROOT) + L"\\";
            if (wcslen(path) <= prefix.size() ||
                CompareStringOrdinal(path, static_cast<int>(prefix.size()), prefix.c_str(),
                                     static_cast<int>(prefix.size()), TRUE) != CSTR_EQUAL)
                return static_cast<int>(FolderStatus::unsafe_path);
        }
#endif
        return static_cast<int>(machine ? ValidateMachineInstallFolder(path, installed) :
                                          ValidateUserInstallFolder(path, installed));
    } catch (...) { return static_cast<int>(FolderStatus::failed); }
}

int WINAPI CangooInnoLegacyMsiState() {
    constexpr auto production = L"{91633B47-721D-5FB4-85E9-3B45F90CB0D3}";
#ifdef CANGOO_INNO_TEST_ROOT
#ifdef CANGOO_INNO_TEST_LEGACY_MSI_UPGRADE_CODE
    constexpr auto isolated = CANGOO_INNO_TEST_LEGACY_MSI_UPGRADE_CODE;
    // 迁移验收复用真实查询，只允许独立身份，不能触及正式安装。
    if (wcslen(isolated) != 38 || CompareStringOrdinal(isolated, -1, production, -1, TRUE) == CSTR_EQUAL)
        return static_cast<int>(cangoo::install::InstalledState::failed);
    return static_cast<int>(cangoo::install::ReadInstalledLocation(isolated).state);
#else
    (void)production;
    return 0;
#endif
#else
    return static_cast<int>(cangoo::install::ReadInstalledLocation(production).state);
#endif
}

BOOL WINAPI CangooInnoUpdateTaskbar(HWND window, const wchar_t* app_id) {
    // 只修改调用线程自己的向导窗。安装进度来自临时进程，不允许固定或重放安装指令。
    if (GetWindowThreadProcessId(window, nullptr) != GetCurrentThreadId()) return FALSE;
    Microsoft::WRL::ComPtr<IPropertyStore> properties;
    if (FAILED(SHGetPropertyStoreForWindow(window, IID_PPV_ARGS(&properties)))) return FALSE;
    PROPVARIANT empty{};
    if (!app_id || !*app_id) {
        const auto clear = properties->SetValue(PKEY_AppUserModel_ID, empty);
        return SUCCEEDED(properties->SetValue(PKEY_AppUserModel_PreventPinning, empty)) && SUCCEEDED(clear);
    }
    // 写入 ID 时 Shell 即刷新任务栏，因此防固定标志必须先写。
    PROPVARIANT value{};
    value.vt = VT_BOOL;
    value.boolVal = VARIANT_TRUE;
    if (FAILED(properties->SetValue(PKEY_AppUserModel_PreventPinning, value))) return FALSE;
    value.vt = VT_LPWSTR;
    value.pwszVal = const_cast<wchar_t*>(app_id);
    if (SUCCEEDED(properties->SetValue(PKEY_AppUserModel_ID, value))) return TRUE;
    properties->SetValue(PKEY_AppUserModel_PreventPinning, empty);
    return FALSE;
}

namespace {
bool RouteWindowMessage(HWND wizard, HWND cancel, UINT first, UINT last) {
    MSG message{};
    if (!PeekMessageW(&message, wizard, first, last, PM_NOREMOVE) || !message.hwnd ||
        message.message < first || message.message > last) return false;
    const HWND target = message.hwnd;
    if (GetWindowThreadProcessId(target, nullptr) != GetCurrentThreadId()) return false;
    // 单纯经过边框或取消按钮不执行操作，不能让它挡住之后的标题栏或正文点击。
    if (message.message == WM_SYSCOMMAND) {
        const WPARAM action = message.wParam & 0xfff0;
        if (target != wizard || (action != SC_MINIMIZE && action != SC_RESTORE && action != SC_MOVE))
            return false;
    } else if (first == WM_NCMOUSEMOVE && message.message != WM_NCMOUSEMOVE) {
        if (target != wizard || (message.wParam != HTCAPTION && message.wParam != HTMINBUTTON))
            return false;
    } else if (first == WM_MOUSEMOVE && message.message != WM_MOUSEMOVE &&
               (target == cancel || IsChild(cancel, target))) {
        return false;
    }
    const UINT kind = message.message;
    if (!PeekMessageW(&message, target, kind, kind, PM_REMOVE)) return false;
    if (message.message == WM_QUIT) {
        PostQuitMessage(static_cast<int>(message.wParam));
        return false;
    }
    DispatchMessageW(&message);
    return true;
}
}

void WINAPI CangooInnoServiceUpdate(HWND window, HWND cancel) {
    if (GetWindowThreadProcessId(window, nullptr) != GetCurrentThreadId() || !IsChild(window, cancel)) return;
    MSG message{};
    PeekMessageW(&message, nullptr, 0, 0, PM_NOREMOVE);
    // 仅处理当前进度窗的移动、激活、最小化还原和绘制；取消、关闭和按键仍交给原引擎。
    for (unsigned i = 0; i < 12; ++i) {
        if (!RouteWindowMessage(window, cancel, WM_SYSCOMMAND, WM_SYSCOMMAND) &&
            !RouteWindowMessage(window, cancel, WM_NCMOUSEMOVE, WM_NCLBUTTONDBLCLK) &&
            !RouteWindowMessage(window, cancel, WM_MOUSEMOVE, WM_LBUTTONDBLCLK) &&
            !RouteWindowMessage(window, cancel, WM_PAINT, WM_PAINT)) break;
    }
}

BOOL WINAPI CangooInnoCleanupIdentity() { return cangoo::cleanup::CurrentIdentityMatches(); }

int WINAPI CangooInnoCleanup(DWORD* count, DWORD* deleted, DWORD* retained, DWORD* error) {
    if (!count || !deleted || !retained || !error) return static_cast<int>(cangoo::cleanup::Status::failed);
    const auto result = cangoo::cleanup::DeleteCurrentUserData();
    *count = result.deleted_count;
    *deleted = result.deleted_mask;
    *retained = result.retained_mask;
    *error = result.error;
    return static_cast<int>(result.status);
}
