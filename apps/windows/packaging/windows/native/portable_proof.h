// SPDX-License-Identifier: MIT
// 许可见本目录 LICENSE。
#pragma once

#include <map>
#include <string>

namespace portable {

struct Release {
    std::wstring version, payloadHash, packageHash;
    unsigned long long size = 0;
    // 仅含便携版受管文件，保留实际大小写和 Windows 相对路径分隔符。
    std::map<std::wstring, std::wstring> files;
};

// 验证签名、清单与文件表。调用方仍需逐项核对磁盘文件、安装身份和版本方向。
bool VerifyRelease(const std::string& manifestBytes, const std::string& signatureBytes,
                   const std::string& tableBytes, Release& out) noexcept;

// 返回小写十六进制。系统摘要服务失败时抛出异常，不以空摘要表示成功。
std::wstring HashBytes(const std::string& bytes);

// 仅比较三段十进制版本。格式无效时抛出 std::invalid_argument。
int CompareVersions(const std::wstring& left, const std::wstring& right);

}  // namespace portable
