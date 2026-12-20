// SPDX-License-Identifier: MIT
// Inno 仅做 ABI 适配，目录与删除权限仍由共用原生实现判断。
#include "inno_support.h"
#include "install_location.h"
#include "user_data_cleanup.h"
#include <shobjidl.h>
#include <shellapi.h>
#include <propkey.h>
#include <wrl/client.h>
#include <string>

#if defined(CANGOO_INNO_TEST_ROOT) && !defined(CANGOO_CLEANUP_ACCEPTANCE)
#error Inno acceptance requires isolated cleanup as well.
#endif
#if defined(CANGOO_INNO_TEST_LEGACY_MSI_UPGRADE_CODE) && !defined(CANGOO_INNO_TEST_ROOT)
#error An isolated legacy MSI identity requires an acceptance build.
#endif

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
