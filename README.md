# 小仓 / Cangoo

小仓把密码和加密记事保存在你的电脑或手机上。你可以在本机查找、复制和整理资料，也可以挑几条记录，传给另一台设备。

[下载](https://github.com/hanbao-code/Cangoo/releases) · [版本说明](release_notes.md) · [电脑版手册](docs/user_guide_zh.md) · [安卓版手册](docs/android/user_guide_zh.md) · [从源码构建](docs/building.md) · [English](#english)

## 下载与安装

| 平台 | 版本 | 系统要求 | 第一次使用 |
|---|---|---|---|
| Windows | [1.2.3](https://github.com/hanbao-code/Cangoo/releases/tag/windows-v1.2.3) | Windows 10（1809 及以上）或 Windows 11，x64 | 安装版选文件名以 `-setup.exe` 结尾的安装包。便携版选 ZIP，完整解压后运行 |
| Android | [1.0.4](https://github.com/hanbao-code/Cangoo/releases/tag/android-v1.0.4) | Android 10 及以上，arm64 | 下载 APK，按手机提示安装 |

点击版本号即可打开对应的发行页。Windows 程序未做代码签名，系统可能提示发布者未知。手动下载时，请核对文件来源和发行页提供的 SHA-256 校验值。

## 小仓能做什么？

- **查找记录。** 按名称或账号查找密码，按标题或正文查找记事。常用的可以加星收藏。
- **登录时少打几个字。** 复制账号和密码，查看动态验证码，逐条保存恢复码并标记哪些已经用过。
- **检查密码。** 在本机生成随机密码，找出强度不足或重复使用的密码。
- **备份和换设备。** 可以备份整个库，也可以只选几条密码和记事。恢复前先看差异，再决定哪些要导入。
- **当面传资料。** 两台设备可以通过局域网或蓝牙传输。接收方确认导入后，资料才会写入密码库。

两端都有中英文界面和离线手册，可以调整主题、字号和自动锁定时间。

## 已经在用小仓？

**如果能正常打开密码库，更新前请先做一份完整的加密备份，确认能恢复。** Windows 用户还请记下原密码库的完整路径。自动下载默认关闭，安装前由你确认。

**Windows 旧版突然提示“主密码错误”？** 请先核对库路径，停止反复尝试，保留原库和已有备份。1.2.2 也可能出现误报。请参阅 [1.2.3 更新说明](release_notes.md#windows-123)。已锁定的库仍须等锁定结束后再试。

- **Windows 安装版**从 1.1.3 起可在“设置 → 软件更新”里下载。更早的版本请手动更新。使用 1.1.0 旧 MSI 安装版时，先卸载旧版，保留资料，再安装新版。
- **Windows 便携版**从 1.2.0 起可在符合条件的内置 NTFS 磁盘上直接更新。使用 1.1.3 或更早版本，或只看到“手动下载”时，请先从托盘退出，保留旧文件夹。按[便携版更新步骤](docs/user_guide_zh.md#安装迁移与卸载)将新版放回原路径，复制整个 `data` 文件夹和另存的库。打开原库后核对最新记录。
- **Android** 从 1.0.3 起可在“设置”里点“检查更新”，再点“下载”。更早的版本请手动下载 APK，直接覆盖安装。请勿卸载原应用或清除数据。

设备传输需要 Windows 1.1.1、Android 1.0.1 或更新的兼容版本。旧版接收设备可能只显示资料类型。自定义发送时，收到的仍是你选中的那些记录，请按数量和内容核对。

## 资料与隐私

小仓没有云端密码库，设备之间不会自动同步。查看、编辑和密码强度检测都在本机完成。**小仓无法找回主密码或备份密码。** 请定期备份，把备份文件和备份密码分开保管。

检查更新和下载新版时，小仓会连接 GitHub，不发送密码库内容或主密码。你可以在设置里关闭自动检查。设备传输需双方确认，传输过程会加密。

## 反馈与许可

使用问题可以在[Telegram 交流群](https://t.me/+kQEszbuHNEgxOGRh)反馈。安全问题请按[报告说明](SECURITY.md)私下联系管理员。请说明版本、操作步骤和错误提示，不要发送真实密码、密码库或备份。

小仓采用 **AGPL-3.0-only**，附[针对 Windows 随包 OpenSSL 的限定附加许可](OPENSSL_EXCEPTION.md)。明确标记为 MIT 的自有安装器辅助源码单独适用其许可；其他第三方材料保留各自许可。详见[许可说明](LICENSE.md)、[许可证全文](COPYING)和[第三方来源](docs/third_party_sources.md)。

## English

Cangoo keeps passwords and encrypted notes on your PC or phone. Find, copy and organize them locally, or choose the records you want to send to another device.

[Downloads](https://github.com/hanbao-code/Cangoo/releases) · [Release notes](release_notes.md) · [Windows guide](docs/user_guide_en.md) · [Android guide](docs/android/user_guide_en.md) · [Build from source](docs/building.md#english)

### Download and install

| Platform | Version | Requirements | Getting started |
|---|---|---|---|
| Windows | [1.2.3](https://github.com/hanbao-code/Cangoo/releases/tag/windows-v1.2.3) | Windows 10 version 1809 or later, or Windows 11 on x64 | Run the installer for the installed edition. For the portable edition, extract the entire ZIP before launching Cangoo. |
| Android | [1.0.4](https://github.com/hanbao-code/Cangoo/releases/tag/android-v1.0.4) | Android 10 or later on arm64 | Download the APK and follow the prompts on your phone. |

Select a version number to open its release page. Windows may show an unknown publisher warning because the program is not code-signed. For manual downloads, check the source and the SHA-256 checksum on the release page.

### What can I do with Cangoo?

- **Find a record.** Search for passwords by name or account and notes by title or text. Star your favorites.
- **Sign in with less typing.** Copy accounts and passwords, view one-time codes and keep track of which recovery codes you have used.
- **Check passwords.** Generate random passwords and spot weak or reused passwords on your device.
- **Back up or move records.** Back up a whole vault or choose individual passwords and notes. Compare records before deciding what to restore.
- **Transfer directly.** Send records over a local network or Bluetooth. The receiver reviews the records and confirms the import before anything is written to the vault.

Both platforms offer Chinese and English interfaces, offline guides, themes, text sizes and auto-lock settings.

### Already using Cangoo?

**If your vault opens normally, make a complete encrypted backup and verify that you can restore it before updating.** On Windows, note the full path to your original vault. Automatic downloads are off by default. You confirm each installation.

**Is an older Windows version unexpectedly rejecting your master password?** Check the vault path, stop retrying and keep the original vault and any backups. This can also happen in 1.2.2. See the [1.2.3 release notes](release_notes.md#windows-123-1). If your vault is locked, wait for the lockout to expire before trying again.

- **Windows installer.** From 1.1.3, download updates in Settings → Software updates. Update earlier versions manually. If you use the 1.1.0 MSI, uninstall it with data cleanup unchecked before running the new installer.
- **Windows portable.** From 1.2.0, you can update in place on eligible internal NTFS drives. For 1.1.3 or earlier, or if you see only Manual download, exit from the tray and keep the old folder. Follow the [portable update steps](docs/user_guide_en.md#install-migrate-and-uninstall) to put the new copy at the original path and copy the entire `data` folder and any separate vaults. Reopen the original vault and check your latest records.
- **Android.** From 1.0.3, choose Check for updates in Settings, then Download. For earlier versions, download the APK manually and install it over the existing app. Keep the original app and its data in place.

Device transfers require Windows 1.1.1, Android 1.0.1 or later compatible versions. An older receiver may show just the types of records being sent. With a custom selection, only the records you chose arrive. Check the counts and contents.

### Data and privacy

Cangoo stores no vaults in the cloud. Devices do not sync automatically. Viewing, editing and password checks take place on your device. **Cangoo cannot recover a lost master password or backup password.** Back up regularly and store each backup password separately from its file.

Cangoo connects to GitHub to check for and download updates without sending vault contents or your master password. You can turn off automatic checks in Settings. Device transfers require confirmation on both devices and are encrypted in transit.

### Feedback and license

For help, join the [Telegram group](https://t.me/+kQEszbuHNEgxOGRh). Report security issues [privately](SECURITY.md). Include the version, steps and error message. Never send real passwords, vaults or backups.

Cangoo uses **AGPL-3.0-only**, with a [limited additional permission for OpenSSL bundled with Windows](OPENSSL_EXCEPTION.md). Original installer helpers explicitly marked as MIT use their separate license; third-party materials retain their own licenses. See the [license notice](LICENSE.md), [full license text](COPYING) and [third-party sources](docs/third_party_sources.md).
