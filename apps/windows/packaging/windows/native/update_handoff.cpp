// SPDX-License-Identifier: MIT
// 仅接收原进程安全退出后通过匿名管道移交的一次更新，不读取配置、用户资料或网络。
#include <windows.h>
#include <bcrypt.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <wrl/client.h>

#include <array>
#include <memory>
#include <sstream>
#include <string>
#include <vector>

#ifndef CANGOO_UPDATE_APP_ID
#error CANGOO_UPDATE_APP_ID required
#endif

namespace {
using std::wstring;
struct Closer { void operator()(HANDLE h) const noexcept { CloseHandle(h); } };
using Handle = std::unique_ptr<void, Closer>;

struct Request {
    Handle parent, ready;
    bool english = false;
    wstring directory, scope, current, target, file, digest;
    unsigned long long size = 0, volume = 0, index = 0, created = 0;
};

bool ReadRequest(Request& request) {
    const HANDLE pipe = GetStdHandle(STD_INPUT_HANDLE);
    if (GetFileType(pipe) != FILE_TYPE_PIPE) return false;
    std::array<wchar_t, 8192> data{};
    DWORD count = 0;
    while (count < sizeof(data)) {
        DWORD got = 0;
        if (!ReadFile(pipe, reinterpret_cast<BYTE*>(data.data()) + count,
                      static_cast<DWORD>(sizeof(data)) - count, &got, nullptr)) {
            if (GetLastError() != ERROR_BROKEN_PIPE) return false;
            break;
        }
        if (!got) break;
        count += got;
    }
    if (count == sizeof(data) || count % sizeof(wchar_t)) return false;
    const wstring text(data.data(), count / sizeof(wchar_t));
    if (text.find(L'\0') != wstring::npos || text.find(L'\r') != wstring::npos) return false;
    std::wistringstream input(text);
    wstring process, ready, language, size, volume, index, created;
    if (!std::getline(input, process) || !std::getline(input, ready) || !std::getline(input, language) ||
        !std::getline(input, request.directory) || !std::getline(input, request.scope) ||
        !std::getline(input, request.current) || !std::getline(input, request.target) ||
        !std::getline(input, request.file) || !std::getline(input, size) ||
        !std::getline(input, volume) || !std::getline(input, index) || !std::getline(input, created) ||
        !std::getline(input, request.digest) || !input.eof()) return false;
    request.english = language == L"en";
    const auto handle = std::stoull(process);
    request.size = std::stoull(size);
    request.volume = std::stoull(volume);
    request.index = std::stoull(index);
    request.created = std::stoull(created);
    const auto version = [](const wstring& value) {
        return value.size() >= 5 && value.size() <= 17 && value.find_first_not_of(L"0123456789.") == wstring::npos;
    };
    constexpr auto hex = L"0123456789abcdef";
    const auto prefix = L"Cangoo-" + request.target + L"-Setup-";
    if ((!request.english && language != L"zh") || !handle || std::to_wstring(handle) != process ||
        !request.size || request.size > 512ULL * 1024 * 1024 || std::to_wstring(request.size) != size ||
        request.directory.size() < 4 || request.directory.find_first_of(L"\"|<>") != wstring::npos ||
        (request.scope != L"user" && request.scope != L"machine") ||
        !version(request.current) || !version(request.target) ||
        request.file.size() != prefix.size() + 32 + 4 || request.file.compare(0, prefix.size(), prefix) ||
        request.file.substr(prefix.size() + 32) != L".exe" ||
        request.file.substr(prefix.size(), 32).find_first_not_of(hex) != wstring::npos ||
        request.digest.size() != 64 || request.digest.find_first_not_of(hex) != wstring::npos) return false;
    request.parent.reset(reinterpret_cast<HANDLE>(handle));
    request.ready.reset(reinterpret_cast<HANDLE>(std::stoull(ready)));
    return GetProcessId(request.parent.get()) != 0;
}

bool OwnsImage(HANDLE process, const wstring& expected) {
    std::array<wchar_t, 8192> path{};
    DWORD n = static_cast<DWORD>(path.size());
    return QueryFullProcessImageNameW(process, 0, path.data(), &n) &&
        CompareStringOrdinal(path.data(), -1, expected.c_str(), -1, TRUE) == CSTR_EQUAL;
}

bool ConfirmParent(const Request& request) {
    return OwnsImage(request.parent.get(), request.directory + L"\\Cangoo.exe") &&
        SetEvent(request.ready.get());
}

wstring CacheDirectory() {
#ifdef CANGOO_CLEANUP_ACCEPTANCE
    return wstring(CANGOO_CLEANUP_TEST_ROOT) + L"\\local\\cangoo\\Updates";
#else
    PWSTR path = nullptr;
    const HRESULT result = SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &path);
    std::unique_ptr<wchar_t, decltype(&CoTaskMemFree)> owner(path, &CoTaskMemFree);
    return SUCCEEDED(result) && path ? wstring(path) + L"\\cangoo\\Updates" : wstring();
#endif
}

Handle Pin(const wstring& path, bool folder, bool reading) {
    HANDLE raw = CreateFileW(path.c_str(), reading ? GENERIC_READ : FILE_READ_ATTRIBUTES,
                             reading ? FILE_SHARE_READ : FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr,
                             OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT |
                             (folder ? FILE_FLAG_BACKUP_SEMANTICS : 0), nullptr);
    if (raw == INVALID_HANDLE_VALUE) return {};
    Handle handle(raw);
    BY_HANDLE_FILE_INFORMATION info{};
    if (!GetFileInformationByHandle(raw, &info) || GetFileType(raw) != FILE_TYPE_DISK ||
        (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) ||
        (bool(info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != folder) ||
        (!folder && info.nNumberOfLinks != 1)) return {};
    return handle;
}

bool MarkInternetFile(const wstring& path, const wstring& version) {
    Microsoft::WRL::ComPtr<IAttachmentExecute> attachment;
    const auto url = L"https://github.com/hanbao-code/Cangoo/releases/download/windows-v" + version +
                     L"/cangoo-" + version + L"-windows-x64-setup.exe";
    return SUCCEEDED(CoCreateInstance(CLSID_AttachmentServices, nullptr, CLSCTX_INPROC_SERVER,
                                      IID_PPV_ARGS(&attachment))) &&
        SUCCEEDED(attachment->SetSource(url.c_str())) &&
        SUCCEEDED(attachment->SetLocalPath(path.c_str())) && attachment->Save() == S_OK;
}

bool SameFile(HANDLE file, const Request& request) {
    BY_HANDLE_FILE_INFORMATION info{};
    if (!GetFileInformationByHandle(file, &info)) return false;
    const auto index = (ULONGLONG(info.nFileIndexHigh) << 32) | info.nFileIndexLow;
    const auto time = (ULONGLONG(info.ftCreationTime.dwHighDateTime) << 32) | info.ftCreationTime.dwLowDateTime;
    return info.dwVolumeSerialNumber == request.volume && index == request.index &&
        (time - 116444736000000000ULL) * 100 == request.created;
}

bool VerifiedFile(HANDLE file, const Request& request) {
    LARGE_INTEGER size{};
    if (!SameFile(file, request) || !GetFileSizeEx(file, &size) ||
        size.QuadPart != static_cast<LONGLONG>(request.size)) return false;
    BCRYPT_HASH_HANDLE hash{};
    if (BCryptCreateHash(BCRYPT_SHA256_ALG_HANDLE, &hash, nullptr, 0, nullptr, 0, 0) < 0) return false;
    std::unique_ptr<void, decltype(&BCryptDestroyHash)> owner(hash, &BCryptDestroyHash);
    std::array<BYTE, 64 * 1024> block{};
    unsigned long long total = 0;
    while (total < request.size) {
        DWORD got = 0;
        if (!ReadFile(file, block.data(), static_cast<DWORD>(block.size()), &got, nullptr) || !got ||
            BCryptHashData(hash, block.data(), got, 0) < 0) return false;
        total += got;
    }
    BYTE digest[32]{};
    if (total != request.size || BCryptFinishHash(hash, digest, sizeof(digest), 0) < 0) return false;
    constexpr auto hex = L"0123456789abcdef";
    for (size_t i = 0; i < sizeof(digest); ++i) {
        if (request.digest[2 * i] != hex[digest[i] >> 4] ||
            request.digest[2 * i + 1] != hex[digest[i] & 15]) return false;
    }
    return true;
}

DWORD Launch(const Request& request, const wstring& setup) {
    const wstring parameters = wstring(L"/SILENT /NORESTART /RESTARTEXITCODE=3010 /LANG=") +
        (request.english ? L"en" : L"zh") +
        (request.scope == L"user" ? L" /CURRENTUSER" : L" /ALLUSERS") +
        L" /CANGOOUPDATE=\"" CANGOO_UPDATE_APP_ID L"|" + request.scope + L"|" + request.current +
        L"|" + request.target + L"|" + request.directory + L"\"";
    SHELLEXECUTEINFOW info{};
    info.cbSize = sizeof(info);
    info.fMask = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC;
    info.lpVerb = L"open";
    info.lpFile = setup.c_str();
    info.lpParameters = parameters.c_str();
    info.nShow = SW_SHOWNORMAL;
    if (!ShellExecuteExW(&info)) return GetLastError() == ERROR_CANCELLED ? ERROR_CANCELLED : ERROR_INSTALL_FAILURE;
    if (!info.hProcess) return ERROR_INSTALL_FAILURE;
    Handle child(info.hProcess);
    // Shell 可能返回代理进程。只对刚核验的安装包进程传递前台资格，失败不抢焦点。
    const DWORD loader = GetProcessId(child.get());
    if (loader && loader != ASFW_ANY && OwnsImage(child.get(), setup))
        AllowSetForegroundWindow(loader);
    DWORD status = 0;
    if (WaitForSingleObject(child.get(), INFINITE) != WAIT_OBJECT_0 ||
        !GetExitCodeProcess(child.get(), &status)) return ERROR_INSTALL_FAILURE;
    return status;
}

bool InteractiveDesktop() {
    // 能打开当前输入桌面，并不代表助手就在该桌面。切换账号或切入安全桌面时停止。
    HDESK input = OpenInputDesktop(0, FALSE, DESKTOP_READOBJECTS | DESKTOP_SWITCHDESKTOP);
    if (!input) return false;
    wchar_t active[256]{}, current[256]{};
    DWORD bytes = 0;
    const auto own = GetThreadDesktop(GetCurrentThreadId());
    const bool valid = own && GetUserObjectInformationW(input, UOI_NAME, active, sizeof(active), &bytes) &&
        GetUserObjectInformationW(own, UOI_NAME, current, sizeof(current), &bytes) &&
        CompareStringOrdinal(active, -1, current, -1, TRUE) == CSTR_EQUAL;
    CloseDesktop(input);
    return valid;
}

DWORD Run(const Request& request) {
    const ULONGLONG started = GetTickCount64();
    ULONGLONG active = 0;
    DWORD status = 0;
    if (!QueryUnbiasedInterruptTime(&active) || WaitForSingleObject(request.parent.get(), 30000) != WAIT_OBJECT_0 ||
        !GetExitCodeProcess(request.parent.get(), &status) || status != 0) return ERROR_PROCESS_ABORTED;
    if (!InteractiveDesktop()) return ERROR_CANCELLED;
    const wstring cache = CacheDirectory();
    if (cache.size() < 4 || cache.substr(1, 2) != L":\\" ||
        GetDriveTypeW(cache.substr(0, 3).c_str()) != DRIVE_FIXED) return ERROR_INSTALL_FAILURE;
    std::vector<Handle> chain;
    for (size_t end = cache.find(L'\\', 3); ; end = cache.find(L'\\', end + 1)) {
        chain.push_back(Pin(cache.substr(0, end), true, false));
        if (!chain.back()) return ERROR_INSTALL_FAILURE;
        if (end == wstring::npos) break;
    }
    const auto setup = cache + L"\\" + request.file;
    // 系统允许写入区域标记，随后固定只读句柄，使用同一文件核验并保持到安装器退出。
    auto original = Pin(setup, false, false);
    if (!original || !SameFile(original.get(), request)) return ERROR_INVALID_DATA;
    if (!MarkInternetFile(setup, request.target)) return ERROR_ACCESS_DISABLED_BY_POLICY;
    auto file = Pin(setup, false, true);
    if (!file || !VerifiedFile(file.get(), request)) return ERROR_INVALID_DATA;
    ULONGLONG now = 0;
    if (!QueryUnbiasedInterruptTime(&now) || GetTickCount64() - started > (now - active) / 10000 + 1000 ||
        GetTickCount64() - started > 60000) return ERROR_CANCELLED;
    if (!InteractiveDesktop()) return ERROR_CANCELLED;
    return Launch(request, setup);
}
}

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR arguments, int) {
    if (*arguments || !SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32) || IsUserAnAdmin()) return 1;
    Request request;
    try {
        if (!ReadRequest(request)) return 1;
    } catch (...) { return 1; }
    if (FAILED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE))) return 1;
    // 握手前失败时由原程序统一报告，避免重复提示。
    if (!ConfirmParent(request)) {
        CoUninitialize();
        return 1;
    }
    DWORD result = ERROR_INSTALL_FAILURE;
    try { result = Run(request); }
    catch (...) { result = ERROR_INSTALL_FAILURE; }
    CoUninitialize();
    if (result == 0) return 0;
    const bool cancelled = result == ERROR_CANCELLED || result == 2 || result == 5;
    LPCWSTR text = nullptr;
    if (cancelled)
        text = request.english ? L"Update cancelled. Reopen Cangoo to try again." : L"已取消更新。需要时请重新打开小仓重试。";
    else if (result == ERROR_INVALID_DATA)
        text = request.english ? L"The downloaded file could not be verified. Reopen Cangoo and download the update again." :
                                 L"未能核实安装包，更新未开始。请重新打开小仓下载更新。";
    else if (result == ERROR_ACCESS_DISABLED_BY_POLICY)
        text = request.english ? L"Windows could not approve this file. Check Windows security notifications." :
                                 L"安装包未通过 Windows 安全检查，更新未开始。请查看系统安全提示。";
    else if (result == ERROR_PROCESS_ABORTED)
        text = request.english ? L"Cangoo did not exit normally. No update was started." :
                                 L"小仓未正常退出，更新未开始。";
    else if (result == ERROR_SUCCESS_REBOOT_REQUIRED || result == 8)
        text = request.english ? L"Restart Windows, then check the installed version in Cangoo." :
                                 L"请重启 Windows，随后打开小仓核对版本。";
    else
        text = request.english ? L"Update incomplete. Reopen Cangoo to retry. If it cannot start, run the official installer to recover." :
                                 L"更新未完成。请重新打开小仓重试。如无法启动，请运行官方安装包进行恢复。";
    MessageBoxW(nullptr, text, L"Cangoo", cancelled ? MB_ICONINFORMATION : MB_ICONWARNING);
    return 1;
}
