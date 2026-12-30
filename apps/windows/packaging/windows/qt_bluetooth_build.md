# QtBluetooth 构建与来源

小仓在 2026-12-30 修改了 QtConnectivity 6.9.3 的 `src/bluetooth/qbluetoothsocket_winrt.cpp`。
完整改动在同目录的 `qt_bluetooth_6_9_3.patch`，官方来源、工具版本和摘要见 `qt_bluetooth_lock.json`。
QtCore、QtNetwork 和 PySide 绑定保持上游版本。

## 写入怎样完成

原先 Windows 蓝牙写入会在界面线程等待系统通知。对端长时间停止读取时，界面和超时检查也会一起等。
现在 [WriteAsync](https://learn.microsoft.com/en-us/uwp/api/windows.storage.streams.ioutputstream.writeasync)
提交后就交还界面线程。系统回调只设置本次事件，由
[QWinEventNotifier](https://doc.qt.io/qt-6.9/qwineventnotifier.html) 通知原线程取结果。

小仓一次只交一帧，最多 65,606 字节。写入期间 `bytesToWrite()` 报告待写字节，短写只续传剩余部分。
全部写完才发出 `bytesWritten`。再次提交时若前一帧尚未完成，返回 0。应用仍以对方的完整接收回执判断发送成功。
关闭或取消时先撤下监听，再取消系统操作并释放本地缓冲。晚到的写入回调不能访问新连接或已销毁的窗口。
缓冲区工厂按需获取，避免退出时跨组件释放全局引用。

上游版权和许可原文保存在随附源码归档的文件头及 `LICENSES/` 中。库仍独立动态链接。
构建时的固定摘要用于核对随版本提供的构建材料。程序运行时不锁定第三方库字节，不限制相应许可授予的修改、替换和调试权利。

## 准备冻结构建

项目根目录指双平台仓库根，或独立 Windows 源码的根。在 `build_support/qt_bluetooth/6_9_3_async/` 中准备两份文件。

- `Qt6Bluetooth.dll` 对应锁文件中的 `dll_sha256`。
- 官方 `qtconnectivity-everywhere-src-6.9.3.tar.xz` 对应 `source.sha256`。

可从带有同一补丁的便携包分别提取 `Cangoo/_internal/PySide6/Qt6Bluetooth.dll` 和
`Cangoo/_internal/third_party/qt_bluetooth/` 下的源码归档。Windows 1.2.1 及更早的写等待组件不能用于这版。
`cangoo.spec` 会检查原始运行库、补丁、重建组件和源码归档的摘要，只替换所收集的 QtBluetooth。
安装版和便携版使用同一份冻结结果。归档、补丁、锁文件和本说明随程序收集到 `_internal/third_party/qt_bluetooth/`。

开发环境的 `.venv` 不会被改写。直接用原版 PySide 运行源码时，无法据此验证补丁行为。
检查异步写入时应核实进程实际加载的 DLL 和对应摘要。

## 从源码重建

使用安装了 MSVC 2022 x64、Windows SDK 和 Visual Studio CMake 工具的开发者 PowerShell。
复现本版组件要核对 `cl.exe` 和 `link.exe` 的文件版本，分别为 `19.44.35228.0` 和 `14.44.35228.0`。
只看工具目录名 `14.44.35207` 无法区分补丁版本。锁文件的 `msvc` 项列出了微软原始工具包和英文资源包的地址与摘要。
Windows SDK 也须核对修订号。将锁文件中 `windows_sdk` 的最后一段换成 `windows_sdk_packages.revision`，得到本版使用的 NuGet 版本。
两份包分别为 [Microsoft.Windows.SDK.CPP](https://www.nuget.org/packages/Microsoft.Windows.SDK.CPP) 和
[Microsoft.Windows.SDK.CPP.x64](https://www.nuget.org/packages/Microsoft.Windows.SDK.CPP.x64)，对应摘要为 `cpp` 和 `cpp.x64`。
云端在临时目录中核对并展开工具和开发包，仅重建此组件时使用。上述工具和开发包不随程序分发。

在 Windows 工程目录运行。双平台仓库使用 `../../.venv/Scripts/python.exe`，独立源码使用 `./.venv/Scripts/python.exe`。
从锁文件中 `source.url` 和 `sdk.url` 下载同版 QtConnectivity 源码和 QtBase 开发包，放在示例中的输入位置。
下例中的工作目录应为全新的仓外英文路径，避免 Qt 生成头文件时遇到路径编码问题。

~~~powershell
$python = '../../.venv/Scripts/python.exe'
$work = 'D:/qt_build_693'
& $python -B -m tools.qt_bluetooth_build `
  --source D:/qt_inputs/qtconnectivity-everywhere-src-6.9.3.tar.xz `
  --sdk D:/qt_inputs/qtbase.7z --stage $work
if ($LASTEXITCODE) { throw '蓝牙组件重建未通过校验' }
~~~

工具先核对两个归档和补丁的摘要，再用 Visual Studio 自带的 CMake 解压 7z 和 tar.xz。
Windows Server 自带的 tar 有可能不支持 LZMA。核实补丁后的源文件后，以 Release 和 `/Brepro` 编译 Bluetooth 目标。
只有 DLL 与锁定摘要一致时，才新建上述材料目录。已有材料不会被覆盖。
如果工具链变化导致摘要不同，请先复核来源、导出接口、Qt 运行库兼容性和实际行为，不能只改摘要继续打包。
重建结果位于 `$work/build/bin/Qt6Bluetooth.dll`。

## 专项验证

在同一开发者 PowerShell 中执行。测试从实际补丁源提取写入实现，使用跨线程 COM 调用和可控制完成时间的系统流替身。
测试程序使用项目的 QtCore，输出目录应是新建的仓外路径。

~~~powershell
$runtime = Join-Path (Split-Path (Split-Path $python)) 'Lib/site-packages/PySide6'
./tests/tools/native/qt_bluetooth_write_wait_test.ps1 `
  -QtSource "$work/src/src/bluetooth/qbluetoothsocket_winrt.cpp" `
  -QtSdk "$work/sdk" -RuntimeDirectory $runtime -OutputDirectory "$work/test"
~~~

核对即时和延迟完成、事件循环响应、短写、失败、取消、销毁后的回调及事件释放。
替换运行库后，另用隔离库复核实际蓝牙收发、取消后重连、锁库、退出、耗时及 CPU。
