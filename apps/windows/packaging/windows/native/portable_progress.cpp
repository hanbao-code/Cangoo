// SPDX-License-Identifier: MIT
// 便携更新助手的独立窗口。不加载待替换的 Qt、Python 或其他程序资源。
#include "portable_progress.h"

#include <windows.h>
#include <dwmapi.h>
#include <shobjidl.h>
#include <shellapi.h>
#include <propkey.h>
#include <wtsapi32.h>
#include <wrl/client.h>
#include <algorithm>
#include <thread>

namespace portable {
namespace {
constexpr wchar_t windowClass[] = L"CangooPortableProgressV1";
constexpr UINT_PTR refreshTimer = 1;

bool SessionActive() noexcept {
    // 注册之前可能已经锁屏。系统返回的会话信息只取当前连接和锁定状态。
    LPWSTR raw = nullptr;
    DWORD size = 0;
    if (!WTSQuerySessionInformationW(WTS_CURRENT_SERVER_HANDLE, WTS_CURRENT_SESSION,
                                     WTSSessionInfoEx, &raw, &size)) return false;
    const auto info = reinterpret_cast<const WTSINFOEXW*>(raw);
    const bool active = info && size >= sizeof(*info) && info->Level == 1 &&
        info->Data.WTSInfoExLevel1.SessionState == WTSActive &&
        info->Data.WTSInfoExLevel1.SessionFlags == WTS_SESSIONSTATE_UNLOCK;
    WTSFreeMemory(raw);
    return active;
}

struct Palette {
    COLORREF background, title, hint, track, accent, button, pressed;
};

Palette Colors(HWND window) noexcept {
    HIGHCONTRASTW contrast{};
    contrast.cbSize = sizeof(contrast);
    const bool accessible = SystemParametersInfoW(SPI_GETHIGHCONTRAST, sizeof(contrast), &contrast, 0) &&
        (contrast.dwFlags & HCF_HIGHCONTRASTON);
    DWORD light = 1, size = sizeof(light);
    const BOOL dark = !accessible && RegGetValueW(HKEY_CURRENT_USER,
        L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize", L"AppsUseLightTheme",
        RRF_RT_REG_DWORD, nullptr, &light, &size) == ERROR_SUCCESS && !light;
    DwmSetWindowAttribute(window, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark, sizeof(dark));
    if (accessible) {
        return {GetSysColor(COLOR_WINDOW), GetSysColor(COLOR_WINDOWTEXT), GetSysColor(COLOR_WINDOWTEXT),
                GetSysColor(COLOR_BTNFACE), GetSysColor(COLOR_HIGHLIGHT), GetSysColor(COLOR_BTNFACE),
                GetSysColor(COLOR_3DSHADOW)};
    }
    if (dark) {
        return {RGB(37,38,64), RGB(226,228,240), RGB(181,183,204), RGB(64,66,95),
                RGB(135,137,255), RGB(50,52,82), RGB(65,67,99)};
    }
    return {RGB(255,255,255), RGB(45,38,64), RGB(107,100,128), RGB(234,229,245),
            RGB(139,92,246), RGB(241,237,248), RGB(222,216,235)};
}

void TaskbarIdentity(HWND window, bool clear) noexcept {
    // 助手会被回收，不应把临时路径固定到任务栏。
    Microsoft::WRL::ComPtr<IPropertyStore> store;
    if (FAILED(SHGetPropertyStoreForWindow(window, IID_PPV_ARGS(&store)))) return;
    PROPVARIANT value{};
    if (clear) {
        store->SetValue(PKEY_AppUserModel_ID, value);
        store->SetValue(PKEY_AppUserModel_PreventPinning, value);
        return;
    }
    value.vt = VT_BOOL;
    value.boolVal = VARIANT_TRUE;
    if (FAILED(store->SetValue(PKEY_AppUserModel_PreventPinning, value))) return;
    value.vt = VT_LPWSTR;
    value.pwszVal = const_cast<wchar_t*>(L"hanbao-code.Cangoo.Portable.Update");
    store->SetValue(PKEY_AppUserModel_ID, value);
}

void Rounded(HDC dc, RECT bounds, COLORREF color, int radius) noexcept {
    if (bounds.right <= bounds.left) return;
    const auto brush = SelectObject(dc, GetStockObject(DC_BRUSH));
    const auto pen = SelectObject(dc, GetStockObject(NULL_PEN));
    SetDCBrushColor(dc, color);
    RoundRect(dc, bounds.left, bounds.top, bounds.right + 1, bounds.bottom + 1, radius, radius);
    SelectObject(dc, pen);
    SelectObject(dc, brush);
}
}

void Progress::Report(Phase phase, std::size_t done, std::size_t total) noexcept {
    // 零表示未知总量。用同一原子值发布状态、阶段和千分比，避免错用上一阶段的进度。
    const auto value = static_cast<unsigned short>(!total ? 0 : done >= total ? 1001 :
        1 + std::min(999u, static_cast<unsigned>(1000.0 * static_cast<double>(done) / static_cast<double>(total))));
    if (phase == Phase::Recover) {
        frame_.store({State::Recovering, phase, value});
        return;
    }
    auto current = frame_.load();
    while (current.state == State::Running || current.state == State::Recovering) {
        if (frame_.compare_exchange_weak(current, {current.state, phase, value})) break;
    }
}

bool Progress::Finish(State target) noexcept {
    auto current = frame_.load();
    while (current.state == State::Running) {
        if (frame_.compare_exchange_weak(current, {target, current.phase, 0})) return true;
    }
    return false;
}

bool Progress::Cancelled() const noexcept { return frame_.load().state == State::Cancelled; }
void Progress::Cancel() noexcept { Finish(State::Cancelled); }

bool Progress::Commit() noexcept {
    // 最后一次核实覆盖会话已锁定、消息尚未送到窗口的情况。
    if (monitorSession_ && !SessionActive()) Cancel();
    return Finish(State::Committed);
}

void Progress::SetRecovering() noexcept { Report(Phase::Recover); }

struct ProgressWindow {
    using State = Progress::State;
    const bool english;
    Progress progress;
    const HINSTANCE module = GetModuleHandleW(nullptr);
    const DPI_AWARENESS_CONTEXT previousDpi = SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    const HRESULT com = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
    ATOM registered{};
    HWND window{}, title{}, percentage{}, hint{}, cancel{};
    HPOWERNOTIFY power{};
    bool session = false;
    HFONT heading{}, regular{};
    HBRUSH surface{};
    HICON brand{};
    Palette colors{};
    UINT dpi = 96;
    Progress::Frame frame;

    explicit ProgressWindow(bool en) : english(en) {}
    ~ProgressWindow() {
        if (window && IsWindow(window)) {
            if (SUCCEEDED(com)) TaskbarIdentity(window, true);
            DestroyWindow(window);
        }
        if (heading) DeleteObject(heading);
        if (regular) DeleteObject(regular);
        if (surface) DeleteObject(surface);
        if (registered) UnregisterClassW(windowClass, module);
        if (SUCCEEDED(com)) CoUninitialize();
        if (previousDpi) SetThreadDpiAwarenessContext(previousDpi);
    }

    int Scale(int pixels) const noexcept { return MulDiv(pixels, static_cast<int>(dpi), 96); }

    HICON Icon(int size) const noexcept {
        return static_cast<HICON>(LoadImageW(module, MAKEINTRESOURCEW(1), IMAGE_ICON, size, size, LR_SHARED));
    }

    void Theme() noexcept {
        colors = Colors(window);
        if (surface) DeleteObject(surface);
        surface = CreateSolidBrush(colors.background);
        RedrawWindow(window, nullptr, nullptr, RDW_INVALIDATE | RDW_ALLCHILDREN);
    }

    LPCWSTR Label() const noexcept {
        if (frame.state == State::Committed) return english ? L"Finishing the update" : L"正在完成更新";
        if (frame.state == State::Cancelled) return english ? L"Cancelling the update" : L"正在取消更新";
        if (frame.state == State::Recovering) return english ? L"Restoring the previous version" : L"正在恢复原版本";
        switch (frame.phase) {
        case Phase::Backup: return english ? L"Backing up program files" : L"正在备份程序文件";
        case Phase::Replace: return english ? L"Replacing program files" : L"正在替换程序文件";
        case Phase::Verify: return english ? L"Verifying program files" : L"正在核对程序文件";
        default: return english ? L"Preparing the update" : L"正在准备更新";
        }
    }

    void Refresh(bool force = false) noexcept {
        const auto previous = frame;
        frame = progress.frame_.load();
        if (force || previous.state != frame.state) {
            const bool canCancel = frame.state == State::Running;
            EnableWindow(cancel, canCancel);
            EnableMenuItem(GetSystemMenu(window, FALSE), SC_CLOSE, MF_BYCOMMAND | (canCancel ? MF_ENABLED : MF_GRAYED));
        }
        if (force || previous.state != frame.state || previous.phase != frame.phase) SetWindowTextW(title, Label());
        if (force || previous.value != frame.value) {
            wchar_t percent[8]{};
            if (frame.value) swprintf_s(percent, L"%d%%", (frame.value - 1) / 10);
            SetWindowTextW(percentage, percent);
            RECT bar{Scale(24), Scale(78), Scale(458), Scale(86)};
            InvalidateRect(window, &bar, FALSE);
        }
    }

    void Position(const RECT* suggested) noexcept {
        // 先按目标屏幕算客户区，再更新图标及控件。跨屏移动不抢回焦点。
        RECT bounds{0,0,Scale(482),Scale(169)};
        AdjustWindowRectExForDpi(&bounds, static_cast<DWORD>(GetWindowLongPtrW(window, GWL_STYLE)), FALSE,
                                 WS_EX_APPWINDOW, dpi);
        const int width = bounds.right - bounds.left, height = bounds.bottom - bounds.top;
        MONITORINFO monitor{};
        monitor.cbSize = sizeof(monitor);
        GetMonitorInfoW(MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST), &monitor);
        const auto area = monitor.rcWork;
        const int x = suggested ? suggested->left : area.left + (area.right - area.left - width) / 2;
        const int y = suggested ? suggested->top : area.top + (area.bottom - area.top - height) / 2;
        SetWindowPos(window, nullptr, x, y, width, height, SWP_NOZORDER | SWP_NOACTIVATE);
        const auto smallIcon = Icon(GetSystemMetricsForDpi(SM_CXSMICON, dpi));
        const auto largeIcon = Icon(GetSystemMetricsForDpi(SM_CXICON, dpi));
        SendMessageW(window, WM_SETICON, ICON_SMALL, reinterpret_cast<LPARAM>(smallIcon));
        SendMessageW(window, WM_SETICON, ICON_BIG, reinterpret_cast<LPARAM>(largeIcon));
        brand = Icon(Scale(38));
        const auto font = [&](int pixels, int weight) {
            return CreateFontW(-Scale(pixels), 0, 0, 0, weight, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
                OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH,
                english ? L"Segoe UI" : L"Microsoft YaHei UI");
        };
        const auto nextHeading = font(18, FW_SEMIBOLD);
        const auto nextRegular = font(14, FW_NORMAL);
        const auto place = [&](HWND control, HFONT face, int left, int top, int w, int h) {
            SendMessageW(control, WM_SETFONT, reinterpret_cast<WPARAM>(face), FALSE);
            MoveWindow(control, Scale(left), Scale(top), Scale(w), Scale(h), TRUE);
        };
        place(title, nextHeading, 76, 23, 318, 38);
        place(percentage, nextRegular, 398, 23, 60, 38);
        place(hint, nextRegular, 24, 119, 319, 34);
        place(cancel, nextRegular, 348, 118, 110, 36);
        if (heading) DeleteObject(heading);
        if (regular) DeleteObject(regular);
        heading = nextHeading;
        regular = nextRegular;
        RedrawWindow(window, nullptr, nullptr, RDW_INVALIDATE | RDW_ALLCHILDREN);
    }

    void Paint(HDC dc) const noexcept {
        RECT area{};
        GetClientRect(window, &area);
        FillRect(dc, &area, surface);
        DrawIconEx(dc, Scale(24), Scale(23), brand, Scale(38), Scale(38), 0, nullptr, DI_NORMAL);
        RECT bar{Scale(24), Scale(78), Scale(458), Scale(86)};
        Rounded(dc, bar, colors.track, Scale(8));
        if (frame.value > 1) {
            bar.right = bar.left + MulDiv(bar.right - bar.left, frame.value - 1, 1000);
            Rounded(dc, bar, colors.accent, Scale(8));
        }
        RECT rule{0, Scale(102), area.right, Scale(102) + 1};
        SetDCBrushColor(dc, colors.track);
        FillRect(dc, &rule, static_cast<HBRUSH>(GetStockObject(DC_BRUSH)));
    }

    void Button(const DRAWITEMSTRUCT& item) const noexcept {
        auto area = item.rcItem;
        const auto dc = item.hDC;
        FillRect(dc, &area, surface);
        Rounded(dc, area, item.itemState & ODS_SELECTED ? colors.pressed : colors.button, Scale(14));
        SetBkMode(dc, TRANSPARENT);
        SetTextColor(dc, item.itemState & ODS_DISABLED ? colors.hint : colors.title);
        const auto old = SelectObject(dc, regular);
        DrawTextW(dc, english ? L"Cancel update" : L"取消更新", -1, &area,
                  DT_CENTER | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX);
        SelectObject(dc, old);
        if (item.itemState & ODS_FOCUS) {
            InflateRect(&area, -Scale(4), -Scale(4));
            DrawFocusRect(dc, &area);
        }
    }

    static LRESULT CALLBACK Procedure(HWND hwnd, UINT message, WPARAM word, LPARAM value) noexcept {
        if (message == WM_NCCREATE) {
            const auto init = reinterpret_cast<CREATESTRUCTW*>(value);
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(init->lpCreateParams));
        }
        const auto self = reinterpret_cast<ProgressWindow*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
        if (!self || !self->window) return DefWindowProcW(hwnd, message, word, value);
        switch (message) {
        case WM_TIMER:
            if (word == refreshTimer) self->Refresh();
            return 0;
        case WM_COMMAND:
            if (LOWORD(word) != IDCANCEL || HIWORD(word) != BN_CLICKED) break;
            [[fallthrough]];
        case WM_CLOSE:
            self->progress.Cancel();
            self->Refresh();
            return 0;
        case WM_WTSSESSION_CHANGE:
            if (word == WTS_SESSION_LOCK || word == WTS_SESSION_LOGOFF ||
                word == WTS_CONSOLE_DISCONNECT || word == WTS_REMOTE_DISCONNECT)
                self->progress.Cancel();
            return 0;
        case WM_POWERBROADCAST:
            if (word == PBT_APMSUSPEND || word == PBT_APMRESUMESUSPEND ||
                word == PBT_APMRESUMEAUTOMATIC || word == PBT_APMRESUMECRITICAL)
                self->progress.Cancel();
            return TRUE;
        case WM_QUERYENDSESSION:
            self->progress.Cancel();
            return TRUE;
        case WM_DESTROY:
            self->progress.Cancel();
            if (self->power) UnregisterSuspendResumeNotification(self->power);
            if (self->session) WTSUnRegisterSessionNotification(hwnd);
            self->window = nullptr;
            break;
        case WM_DPICHANGED:
            self->dpi = HIWORD(word);
            self->Position(reinterpret_cast<RECT*>(value));
            return 0;
        case WM_SETTINGCHANGE:
        case WM_THEMECHANGED:
        case WM_SYSCOLORCHANGE:
            self->Theme();
            break;
        case WM_ERASEBKGND:
            return TRUE;
        case WM_PAINT: {
            PAINTSTRUCT paint{};
            HDC dc = BeginPaint(hwnd, &paint);
            self->Paint(dc);
            EndPaint(hwnd, &paint);
            return 0;
        }
        case WM_PRINTCLIENT:
            self->Paint(reinterpret_cast<HDC>(word));
            return 0;
        case WM_CTLCOLORSTATIC: {
            const auto dc = reinterpret_cast<HDC>(word);
            SetTextColor(dc, reinterpret_cast<HWND>(value) == self->title ? self->colors.title : self->colors.hint);
            SetBkColor(dc, self->colors.background);
            return reinterpret_cast<LRESULT>(self->surface);
        }
        case WM_DRAWITEM:
            if (word != IDCANCEL) break;
            self->Button(*reinterpret_cast<DRAWITEMSTRUCT*>(value));
            return TRUE;
        }
        return DefWindowProcW(hwnd, message, word, value);
    }

    bool Create(bool recovering) noexcept {
        WNDCLASSEXW wc{};
        wc.cbSize = sizeof(wc);
        wc.hInstance = module;
        wc.lpszClassName = windowClass;
        wc.lpfnWndProc = Procedure;
        wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
        wc.hIcon = Icon(GetSystemMetrics(SM_CXICON));
        wc.hIconSm = Icon(GetSystemMetrics(SM_CXSMICON));
        if (!wc.hIcon || !wc.hIconSm || !(registered = RegisterClassExW(&wc))) return false;
        if (recovering) progress.SetRecovering();
        POINT point{};
        GetCursorPos(&point);
        window = CreateWindowExW(WS_EX_APPWINDOW, windowClass, english ? L"Cangoo Portable Update" : L"小仓便携版更新",
            WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX | WS_CLIPCHILDREN, point.x, point.y, 1, 1,
            nullptr, nullptr, module, this);
        if (!window) return false;
        if (!recovering) {
            session = WTSRegisterSessionNotification(window, NOTIFY_FOR_THIS_SESSION) != FALSE;
            power = RegisterSuspendResumeNotification(window, DEVICE_NOTIFY_WINDOW_HANDLE);
            if (!session || !power || !SessionActive()) return false;
            progress.monitorSession_ = true;
        }
        const auto label = [&](int id, DWORD style, LPCWSTR text = L"") {
            return CreateWindowExW(0, L"STATIC", text, WS_CHILD | WS_VISIBLE | SS_CENTERIMAGE | SS_NOPREFIX | style,
                0, 0, 1, 1, window, reinterpret_cast<HMENU>(static_cast<INT_PTR>(id)), module, nullptr);
        };
        title = label(101, SS_LEFTNOWORDWRAP);
        percentage = label(102, SS_RIGHT);
        hint = label(103, SS_LEFTNOWORDWRAP, english ? L"Keep the drive connected and the folder in place."
                                                    : L"请勿移动程序文件夹或断开设备。");
        cancel = CreateWindowExW(0, L"BUTTON", english ? L"Cancel update" : L"取消更新",
            WS_CHILD | WS_VISIBLE | BS_OWNERDRAW | WS_TABSTOP, 0, 0, 1, 1, window,
            reinterpret_cast<HMENU>(IDCANCEL), module, nullptr);
        if (!title || !percentage || !hint || !cancel || !SetTimer(window, refreshTimer, 40, nullptr)) return false;
        dpi = GetDpiForWindow(window);
        Theme();
        Position(nullptr);
        if (!surface || !heading || !regular || !brand) return false;
        Refresh(true);
        if (SUCCEEDED(com)) TaskbarIdentity(window, false);
        ShowWindow(window, SW_SHOWNORMAL);
        UpdateWindow(window);
        // 只在初次显示时使用上个进程交给助手的前台资格。切走后不置顶、不抢回。
        if (GetForegroundWindow() != window) SetForegroundWindow(window);
        return true;
    }

    bool Process(std::function<bool(Progress&)>& job) {
        bool success = false;
        std::thread worker([&] {
            try { success = job(progress); }
            catch (...) { success = false; }
        });
        const HANDLE thread = worker.native_handle();
        // 不在窗口线程做文件校验或等待磁盘。每轮限定消息数，工作线程完成后及时退出。
        for (;;) {
            const auto wake = MsgWaitForMultipleObjectsEx(1, &thread, INFINITE, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
            if (wake == WAIT_OBJECT_0) break;
            if (wake != WAIT_OBJECT_0 + 1) {
                progress.Cancel();
                break;
            }
            MSG msg{};
            for (int i = 0; i < 32 && PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE); ++i) {
                if (msg.message == WM_QUIT) {
                    progress.Cancel();
                    continue;
                }
                if (msg.message == WM_KEYDOWN && (msg.hwnd == window || msg.hwnd == cancel)) {
                    if (msg.wParam == VK_ESCAPE || (msg.wParam == VK_RETURN && msg.hwnd == cancel)) {
                        progress.Cancel();
                        Refresh();
                        continue;
                    }
                    if (msg.wParam == VK_TAB && IsWindowEnabled(cancel)) {
                        SetFocus(cancel);
                        continue;
                    }
                }
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
        worker.join();
        return success && !progress.Cancelled();
    }
};

bool RunProgress(bool english, std::function<bool(Progress&)> job, bool recovering) {
    if (!job) return false;
    ProgressWindow ui(english);
    try {
        return ui.Create(recovering) && ui.Process(job);
    } catch (...) {
        return false;
    }
}
}
