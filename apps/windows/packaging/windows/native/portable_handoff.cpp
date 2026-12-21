// SPDX-License-Identifier: MIT
// 便携版只在原位置更新。无参数启动本程序时，绝不能从磁盘重新取得更新同意。
#include "portable_transaction.h"
#include "portable_proof.h"
#include <shellapi.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <tlhelp32.h>
#include <wrl/client.h>
#include <array>
#include <sstream>

namespace portable {
bool CheckSource(const Path& executable, const Path& version) {
    Microsoft::WRL::ComPtr<IAttachmentExecute> service;
    const auto url = L"https://github.com/hanbao-code/Cangoo/releases/download/windows-v" + version +
                     L"/cangoo-" + version + L"-windows-x64-portable.zip";
    return SUCCEEDED(CoCreateInstance(CLSID_AttachmentServices, nullptr, CLSCTX_INPROC_SERVER,
                                      IID_PPV_ARGS(&service))) &&
           service->SetSource(url.c_str()) == S_OK && service->SetLocalPath(executable.c_str()) == S_OK &&
           service->Save() == S_OK;
}

namespace {
bool Same(const Path& left, const Path& right) {
    return CompareStringOrdinal(left.c_str(), -1, right.c_str(), -1, TRUE) == CSTR_EQUAL;
}

bool Interactive() {
    HDESK input = OpenInputDesktop(0, FALSE, DESKTOP_READOBJECTS | DESKTOP_SWITCHDESKTOP);
    if (!input) return false;
    wchar_t current[256]{}, desktop[256]{};
    DWORD bytes{};
    const auto here = GetThreadDesktop(GetCurrentThreadId());
    const bool same = here && GetUserObjectInformationW(here, UOI_NAME, current, sizeof(current), &bytes) &&
        GetUserObjectInformationW(input, UOI_NAME, desktop, sizeof(desktop), &bytes) && Same(current, desktop);
    CloseDesktop(input);
    return same;
}

Path ProgramRoot() {
    std::vector<wchar_t> name(32768);
    const auto length = GetModuleFileNameW(nullptr, name.data(), static_cast<DWORD>(name.size()));
    const Path suffix = L"\\.cangoo-portable-update\\Cangoo-Recovery.exe";
    Require(length < name.size() && length > suffix.size() + 3);
    const Path path(name.data(), length);
    Require(Same(path.substr(path.size() - suffix.size()), suffix));
    const auto root = path.substr(0, path.size() - suffix.size());
#ifdef CANGOO_INNO_TEST_ROOT
    const auto locations = Path(CANGOO_INNO_TEST_ROOT) + L"\\";
    Require(root.size() > locations.size() && Same(root.substr(0, locations.size()), locations));
#endif
    return root;
}

bool Parent(HANDLE handle, const Path& root) {
    const DWORD id = GetProcessId(handle);
    if (!id || WaitForSingleObject(handle, 0) != WAIT_TIMEOUT) return false;
    std::vector<wchar_t> image(32768);
    DWORD n = static_cast<DWORD>(image.size());
    if (!QueryFullProcessImageNameW(handle, 0, image.data(), &n) || !Same(image.data(), root + L"\\Cangoo.exe"))
        return false;
    Handle snapshot(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0));
    PROCESSENTRY32W entry{};
    entry.dwSize = sizeof(entry);
    if (snapshot.get() == INVALID_HANDLE_VALUE || !Process32FirstW(snapshot.get(), &entry)) return false;
    do {
        if (entry.th32ProcessID == GetCurrentProcessId()) return entry.th32ParentProcessID == id;
    } while (Process32NextW(snapshot.get(), &entry));
    return false;
}

struct Handoff {
    Handle parent, ready;
    Path operation;
    bool english = PRIMARYLANGID(GetUserDefaultUILanguage()) != LANG_CHINESE;
    bool accepted = false;

    void Receive(const Path& root) {
        const auto pipe = GetStdHandle(STD_INPUT_HANDLE);
        if (!pipe || pipe == INVALID_HANDLE_VALUE || GetFileType(pipe) != FILE_TYPE_PIPE) return;
        std::array<wchar_t, 128> buffer{};
        DWORD length = 0, count{};
        while (length < sizeof(buffer)) {
            if (!ReadFile(pipe, reinterpret_cast<BYTE*>(buffer.data()) + length,
                          static_cast<DWORD>(sizeof(buffer)) - length, &count, nullptr)) {
                Require(GetLastError() == ERROR_BROKEN_PIPE);
                break;
            }
            if (!count) break;
            length += count;
        }
        Require(length && length < sizeof(buffer) && length % sizeof(wchar_t) == 0);
        std::wistringstream input(Path(buffer.data(), length / sizeof(wchar_t)));
        Path caller, receiver, language;
        Require(std::getline(input, caller) && std::getline(input, receiver) &&
                std::getline(input, language) && std::getline(input, operation) && input.eof());
        Require((language == L"en" || language == L"zh") && operation.size() == 32 &&
                operation.find_first_not_of(L"0123456789abcdef") == Path::npos);
        english = language == L"en";
        const auto process = std::stoull(caller), event = std::stoull(receiver);
        Require(process && event && std::to_wstring(process) == caller && std::to_wstring(event) == receiver);
        parent.reset(reinterpret_cast<HANDLE>(process));
        ready.reset(reinterpret_cast<HANDLE>(event));
        Require(Parent(parent.get(), root));
    }

    bool Wait(Progress& ui) {
        const auto start = GetTickCount64();
        ULONGLONG active{}, end{};
        if (!QueryUnbiasedInterruptTime(&active) || !Interactive() || ui.Cancelled() || !SetEvent(ready.get()))
            return false;
        accepted = true;
        DWORD exit{};
        return WaitForSingleObject(parent.get(), 30000) == WAIT_OBJECT_0 &&
               GetExitCodeProcess(parent.get(), &exit) && exit == 0 && !ui.Cancelled() &&
               QueryUnbiasedInterruptTime(&end) && GetTickCount64() - start <= (end - active) / 10000 + 1000 &&
               Interactive();
    }
};

bool Restart(const Path& root, const Outcome& result) {
    Directories dirs;
    dirs.Pin(root);
    const auto executable = root + L"\\Cangoo.exe";
    auto file = Open(executable);
    Require(Number(file.get()) == result.launcher && HashFile(file.get()) == result.launcherHash);
    SHELLEXECUTEINFOW info{};
    info.cbSize = sizeof(info);
    info.fMask = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC;
    info.lpVerb = L"open";
    info.lpFile = executable.c_str();
    info.lpDirectory = root.c_str();
    info.nShow = SW_SHOWNORMAL;
    if (!ShellExecuteExW(&info)) return false;
    Handle process(info.hProcess);
    return process && WaitForSingleObject(process.get(), 1000) == WAIT_TIMEOUT;
}

void Explain(Status status, bool english) {
    const wchar_t* message{};
    switch (status) {
    case Status::Updated:
    case Status::Recovered:
        message = english ? L"The program files were verified. Open Cangoo.exe manually in the portable folder."
                          : L"程序文件已核实。未能自动重开，请在原便携目录运行 Cangoo.exe。";
        break;
    case Status::Busy:
        message = english ? L"Close other windows using this portable copy, then try again."
                          : L"请关闭正在使用这份便携版的其他窗口后重试。";
        break;
    case Status::Space:
        message = english ? L"Not enough space for the backup. Free space and reopen Cangoo to retry."
                          : L"没有足够空间备份旧程序。请腾出空间后重新打开小仓重试。";
        break;
    case Status::Policy:
        message = english ? L"Windows could not approve the downloaded files. Check Windows security notifications."
                          : L"下载文件未通过 Windows 安全检查，请查看系统安全提示。";
        break;
    case Status::Cancelled:
        message = english ? L"Update cancelled. Reopen Cangoo to try again."
                          : L"更新已取消。需要时请重新打开小仓重试。";
        break;
    case Status::Incomplete:
        message = english ? L"Keep this folder. Close other copies and run Cangoo-Recovery.exe here again. "
                             L"If recovery fails, protect your data and unpack the official ZIP into a new folder."
                          : L"请保留原目录。关闭其他副本后，再运行此处的 Cangoo-Recovery.exe。"
                             L"若仍无法恢复，请先保护好资料，再把官方 ZIP 解压到新目录。";
        break;
    default:
        message = english ? L"Could not verify the portable files. Keep the original folder. "
                             L"Back up your data and extract a trusted ZIP into a new folder."
                          : L"未能核实便携程序。请保留原目录，先备份资料，再将可信 ZIP 解压到新目录。";
    }
    MessageBoxW(nullptr, message, L"Cangoo", status == Status::Cancelled ? MB_ICONINFORMATION : MB_ICONWARNING);
}

int Main() {
    const auto root = ProgramRoot();
    Handoff request;
    request.Receive(root);
    const bool recover = request.operation.empty();
    Outcome result;
    const bool complete = RunProgress(request.english, [&](Progress& progress) {
        if (!recover && !request.Wait(progress)) {
            result.status = Status::Cancelled;
            return false;
        }
        const auto com = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        if (FAILED(com)) return false;
        result = Transact(root, request.operation, progress);
        CoUninitialize();
        return result.status == Status::Updated || result.status == Status::Recovered;
    }, recover);
    if (complete) {
        if (result.status == Status::Recovered && !recover)
            MessageBoxW(nullptr, request.english ? L"Update did not finish. The previous version was restored."
                        : L"更新没有完成，已恢复原版本。", L"Cangoo", MB_ICONINFORMATION);
        try { if (Restart(root, result)) return 0; }
        catch (...) {}
    }
    if (request.accepted || recover) Explain(result.status, request.english);
    return 1;
}
}  // namespace
}  // namespace portable

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR arguments, int) {
    if (*arguments || !SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32) || IsUserAnAdmin()) return 1;
    if (FAILED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE))) return 1;
    int status = 1;
    try { status = portable::Main(); } catch (...) {}
    CoUninitialize();
    return status;
}
