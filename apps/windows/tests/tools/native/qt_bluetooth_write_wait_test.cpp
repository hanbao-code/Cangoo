// 从补丁源直接编译缓冲区创建与异步写入代码，不连接蓝牙设备。
#include <QtCore/QCoreApplication>
#include <QtCore/QWinEventNotifier>
#include <QtCore/QElapsedTimer>
#include <QtCore/QThread>
#include <QtCore/QTimer>
#include <functional>
#include <QtCore/qloggingcategory.h>
#include <QtCore/private/qfunctions_winrt_p.h>
#include <robuffer.h>
#include <windows.storage.streams.h>
#include <wrl.h>
#include <atomic>
#include <chrono>
#include <cstdio>
#include <memory>
#include <thread>

using namespace Microsoft::WRL;
using namespace Microsoft::WRL::Wrappers;
using namespace ABI::Windows::Foundation;
using namespace ABI::Windows::Storage::Streams;
using Operation = IAsyncOperationWithProgress<UINT32, UINT32>;
using Handler = IAsyncOperationWithProgressCompletedHandler<UINT32, UINT32>;
using Progress = IAsyncOperationProgressHandler<UINT32, UINT32>;

static void checked(bool value, int line)
{
    if (!value) {
        std::fprintf(stderr, "CHECK FAILED: %d\n", line);
        ExitProcess(1);
    }
}
#define check(value) checked(bool(value), __LINE__)

// 只截获被测函数创建的事件，核对创建失败与晚回调结束后的释放。
static bool failEvent = false;
static HANDLE createdEvent = nullptr;
static HANDLE createCheckedEvent(LPSECURITY_ATTRIBUTES attributes, BOOL manual, BOOL state, LPCWSTR name)
{
    if (failEvent) {
        SetLastError(ERROR_NOT_ENOUGH_MEMORY);
        return nullptr;
    }
    createdEvent = CreateEventW(attributes, manual, state, name);
    return createdEvent;
}
#undef CreateEvent
#define CreateEvent createCheckedEvent
#include PDM_WRITE_IO_STREAM_SOURCE
#undef CreateEvent

static void checkEventReleased()
{
    DWORD flags = 0;
    check(createdEvent && !GetHandleInformation(createdEvent, &flags));
    check(GetLastError() == ERROR_INVALID_HANDLE);
    createdEvent = nullptr;
}

class TestOperation final : public RuntimeClass<RuntimeClassFlags<WinRtClassicComMix>, Operation, IAsyncInfo, FtmBase>
{
public:
    InspectableClass(L"Cangoo.TestWriteOperation", BaseTrust);
public:
    AsyncStatus finalStatus = Completed;
    bool immediate = false;
    bool failRegistration = false;
    bool failResults = false;
    bool waitForApp = false;
    std::atomic<bool> released{false};
    UINT32 reported = 0;
    std::atomic<AsyncStatus> status{Started};
    std::atomic<unsigned> statusReads{0};
    std::atomic<unsigned> resultReads{0};
    std::atomic<unsigned> cancels{0};
    std::atomic<unsigned> closes{0};
    ComPtr<IBuffer> buffer;
    ComPtr<Handler> handler;
    std::thread worker;

    HRESULT STDMETHODCALLTYPE put_Completed(Handler *value) override
    {
        if (failRegistration)
            return E_ACCESSDENIED;
        handler = value;
        ComPtr<IAgileObject> agile;
        check(SUCCEEDED(handler.As(&agile)));
        if (immediate) {
            status = finalStatus;
            return handler->Invoke(this, finalStatus);
        }
        ComPtr<IStream> marshaled;
        check(SUCCEEDED(CoMarshalInterThreadInterfaceInStream(__uuidof(Handler), value, &marshaled)));
        IStream *stream = marshaled.Detach();
        worker = std::thread([this, stream] {
            check(SUCCEEDED(RoInitialize(RO_INIT_MULTITHREADED)));
            ComPtr<Handler> remote;
            check(SUCCEEDED(CoGetInterfaceAndReleaseStream(stream, IID_PPV_ARGS(&remote))));
            if (waitForApp) {
                while (!released)
                    std::this_thread::sleep_for(std::chrono::milliseconds(1));
            } else {
                std::this_thread::sleep_for(std::chrono::milliseconds(40));
            }
            status = finalStatus;
            check(SUCCEEDED(remote->Invoke(this, finalStatus)));
            RoUninitialize();
        });
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE get_Completed(Handler **value) override { return handler.CopyTo(value); }
    HRESULT STDMETHODCALLTYPE put_Progress(Progress *) override { return S_OK; }
    HRESULT STDMETHODCALLTYPE get_Progress(Progress **value) override { *value = nullptr; return S_OK; }
    HRESULT STDMETHODCALLTYPE GetResults(UINT32 *value) override
    {
        ++resultReads;
        check(status == Completed);
        if (failResults)
            return E_FAIL;
        *value = reported;
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE get_Id(UINT32 *value) override { *value = 1; return S_OK; }
    HRESULT STDMETHODCALLTYPE get_Status(AsyncStatus *value) override
    {
        ++statusReads;
        *value = status;
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE get_ErrorCode(HRESULT *value) override
    {
        *value = status == Canceled ? E_ABORT : E_ACCESSDENIED;
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE Cancel() override { ++cancels; return S_OK; }
    HRESULT STDMETHODCALLTYPE Close() override { ++closes; return S_OK; }
};

class TestStream final : public RuntimeClass<RuntimeClassFlags<WinRt>, IOutputStream>
{
public:
    InspectableClass(L"Cangoo.TestWriteStream", BaseTrust);
public:
    ComPtr<TestOperation> op = Make<TestOperation>();
    bool failWrite = false;
    QByteArray submitted;
    int writes = 0;
    UINT32 firstWrite = 4;
    HRESULT STDMETHODCALLTYPE WriteAsync(IBuffer *buffer, Operation **value) override
    {
        if (failWrite)
            return E_FAIL;
        if (writes++)
            op = Make<TestOperation>();
        op->buffer = buffer;
        ComPtr<Windows::Storage::Streams::IBufferByteAccess> access;
        check(SUCCEEDED(op->buffer.As(&access)));
        byte *bytes = nullptr;
        check(SUCCEEDED(access->Buffer(&bytes)));
        UINT32 length = 0;
        check(SUCCEEDED(buffer->get_Length(&length)));
        submitted.append(reinterpret_cast<const char *>(bytes), length);
        op->reported = writes == 1 ? firstWrite : length;
        if (writes > 1)
            op->immediate = true;
        if (op->immediate)
            op->status = op->finalStatus;
        return op.CopyTo(value);
    }
    HRESULT STDMETHODCALLTYPE FlushAsync(IAsyncOperation<bool> **) override { return E_NOTIMPL; }
};

static void waitFor(const std::function<bool()> &done)
{
    QElapsedTimer elapsed;
    elapsed.start();
    while (!done()) {
        check(elapsed.elapsed() < 3000);
        QCoreApplication::processEvents();
        QThread::msleep(1);
    }
}

static void run(AsyncStatus result, bool immediate, UINT32 amount = 4, bool failResults = false)
{
    auto stream = Make<TestStream>();
    const auto first = stream->op;
    first->finalStatus = result;
    first->immediate = immediate;
    first->failResults = failResults;
    stream->firstWrite = amount;
    int callbacks = 0;
    qint64 written = -2;
    SocketWriter writer([&](qint64 bytes) {
        check(QThread::currentThread() == QCoreApplication::instance()->thread());
        ++callbacks;
        written = bytes;
    });
    check(writer.write(stream, "test", 4) == 4);
    check(writer.pending() == 4);
    check(writer.write(stream, "busy", 4) == 0);
    check(!callbacks && first->statusReads == 0);
    waitFor([&] { return callbacks != 0; });
    check(!writer.pending());
    if (first->worker.joinable())
        first->worker.join();
    check(first->statusReads == 1);
    check(first->resultReads == (result == Completed ? 1u : 0u));
    check(first->cancels == 0 && first->closes == 1);
    const bool success = result == Completed && !failResults && amount && amount <= 4;
    check(callbacks == 1 && written == (success ? 4 : -1));
    check(stream->submitted == (success && amount < 4 ? QByteArray("test") + QByteArray("test").mid(amount)
                                                       : QByteArray("test")));
}

static void rejected()
{
    auto stream = Make<TestStream>();
    SocketWriter writer([](qint64) { check(false); });
    check(writer.write(stream, "", 0) == -1);
    check(stream->writes == 0 && !writer.pending());
    failEvent = true;
    check(writer.write(stream, "test", 4) == -1);
    check(stream->writes == 0 && !writer.pending());
    failEvent = false;
    stream->failWrite = true;
    check(writer.write(stream, "test", 4) == -1);
    check(!writer.pending() && stream->op->cancels == 0);
    checkEventReleased();
    stream->failWrite = false;
    stream->op->failRegistration = true;
    check(writer.write(stream, "test", 4) == -1);
    check(!writer.pending() && stream->op->cancels == 1);
    checkEventReleased();
}

static void late(bool immediate, bool destroy)
{
    auto old = Make<TestStream>();
    old->op->immediate = immediate;
    int count = 0;
    auto writer = std::make_unique<SocketWriter>([&](qint64 n) {
        check(n == 4);
        ++count;
    });
    check(writer->write(old, "test", 4) == 4);
    if (destroy) {
        writer.reset();
    } else {
        writer->cancel();
        check(!writer->pending());
        auto next = Make<TestStream>();
        next->op->immediate = true;
        check(writer->write(next, "test", 4) == 4);
        waitFor([&] { return count == 1; });
    }
    if (old->op->worker.joinable())
        old->op->worker.join();
    QCoreApplication::processEvents();
    check(old->op->cancels == 1 && !old->op->statusReads && !old->op->resultReads);
    check(count == (destroy ? 0 : 1));
}

static void waitsForApp()
{
    // 回调只有主线程继续派发定时器后才能返回。若在写入内同步等待，外层超时会失败。
    auto stream = Make<TestStream>();
    stream->op->waitForApp = true;
    bool done = false;
    SocketWriter writer([&](qint64 n) {
        check(n == 4 && stream->op->released);
        done = true;
    });
    check(writer.write(stream, "test", 4) == 4);
    QTimer::singleShot(0, [&] {
        check(writer.pending() == 4 && !stream->op->statusReads && !done);
        stream->op->released = true;
    });
    waitFor([&] { return done; });
    stream->op->worker.join();
    stream.Reset();
    checkEventReleased();
}

static void reentrant()
{
    auto first = Make<TestStream>();
    auto second = Make<TestStream>();
    first->op->immediate = second->op->immediate = true;
    int count = 0;
    SocketWriter *active = nullptr;
    SocketWriter writer([&](qint64 size) {
        check(size == 4);
        if (++count == 1) {
            check(active->write(second, "test", 4) == 4);
            check(count == 1);
        }
    });
    active = &writer;
    check(writer.write(first, "test", 4) == 4);
    waitFor([&] { return count == 2; });
}

int main(int argc, char **argv)
{
    check(SUCCEEDED(RoInitialize(RO_INIT_SINGLETHREADED)));
    {
        QCoreApplication app(argc, argv);
        for (const auto state : {Completed, Error, Canceled}) {
            run(state, true);
            run(state, false);
        }
        run(Completed, true, 0);
        run(Completed, true, 5);
        run(Completed, true, 2);
        run(Completed, true, 4, true);
        rejected();
        waitsForApp();
        for (const bool immediate : {true, false}) {
            late(immediate, true);
            checkEventReleased();
            late(immediate, false);
        }
        reentrant();
    }
    RoUninitialize();
    std::puts("PASS: patched SocketWriter; STA/MTA; immediate/delayed; partial/invalid; "
              "event/write/registration/results failure; cancel/reuse/destruction; reentrant submission; "
              "Qt event loop and handle release");
}
