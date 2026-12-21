// SPDX-License-Identifier: MIT
#pragma once

#include <atomic>
#include <cstddef>
#include <functional>

namespace portable {

enum class Phase : unsigned char { Prepare, Backup, Replace, Verify, Recover };

// 每次更新独占一份状态。工作线程只报告阶段和实际进度，不持有窗口或用户资料。
class Progress final {
public:
    void Report(Phase phase, std::size_t done = 0, std::size_t total = 0) noexcept;
    bool Cancelled() const noexcept;
    void Cancel() noexcept;
    // 唯一提交点。若此前已取消，调用方须在安全点停止或恢复。
    bool Commit() noexcept;
    void SetRecovering() noexcept;

private:
    friend struct ProgressWindow;
    enum class State : unsigned char { Running, Cancelled, Committed, Recovering };
    struct Frame {
        State state = State::Running;
        Phase phase = Phase::Prepare;
        unsigned short value = 0;
    };
    static_assert(sizeof(Frame) == 4);
    std::atomic<Frame> frame_{Frame{}};
    bool Finish(State target) noexcept;
    bool monitorSession_ = false;
};

// 在调用线程运行原生消息循环，job 在独立工作线程执行。返回前已收回线程和窗口。
bool RunProgress(bool english, std::function<bool(Progress&)> job, bool recovering = false);

}
