// 程序文件的有限恢复协议；卸载资料选择另由 uninstall_data.iss 处理。
const
  RecoveryHeader = 'CANGOO-RECOVERY-1';
  FilesHeader = 'CANGOO-FILES-1 {#AppId}';
  RecoveryDirectory = '.cangoo-recovery';
  UninstallKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{#AppId}_is1';
type
  TInstallVersion = array[0..2] of Integer;
var
  AppFolder, RecoveryFolder, FailureMessage: String;
  OwnTransaction, InstallCommitted, RecoveredInThisRun, IntegrityFailed: Boolean;
  ExplicitDirectory, CommitFailed: Boolean;
  ParentFolderEdit: TNewEdit;
  StartMenuChoice, DesktopChoice: TNewCheckBox;
  UninstallButton: TNewButton;
  WizardClaim, UserClaim, MachineClaim, OriginalFolder, FolderClaim, FolderMarker, LegacyFence: NativeInt;
  RegistrationStamp, OtherStamp: Int64;
  SetupOperation, InstalledVersion, MaintenanceFolder: String;
  UpdateOnly: String;
  ForegroundAtStart: HWND;
  UpdateSmallIcon: NativeInt;
  UpdateTaskbarBound, ServingUpdate: Boolean;
  UpdateDetail: TNewStaticText;

function FileAttributes(Name: String): LongWord;
  external 'GetFileAttributesW@kernel32.dll stdcall';
function OpenFile(Name: String; Access, Share: LongWord; Security: NativeInt;
  Creation, Flags: LongWord; Template: NativeInt): NativeInt;
  external 'CreateFileW@kernel32.dll stdcall';
function FlushFile(Handle: NativeInt): Boolean;
  external 'FlushFileBuffers@kernel32.dll stdcall';
function CloseFile(Handle: NativeInt): Boolean;
  external 'CloseHandle@kernel32.dll stdcall';
function ReplaceFile(Source, Dest: String; Flags: LongWord): Boolean;
  external 'MoveFileExW@kernel32.dll stdcall';
function CloseClaim(Handle: NativeInt; Flags: LongWord): Boolean;
  external 'ClosePrivateNamespace@kernel32.dll stdcall';
function SetupClaim(Name: String; Machine: Integer; var Claim: NativeInt): LongWord;
  external 'CangooInnoClaim@files:cangoo_inno_support.dll stdcall setuponly';
function UninstallClaim(Name: String; Machine: Integer; var Claim: NativeInt): LongWord;
  external 'CangooInnoClaim@{tmp}\cangoo_inno_support.dll stdcall delayload uninstallonly';
function ProtectLegacy(Name: String; Machine: Integer): NativeInt;
  external 'CangooInnoLegacyFence@files:cangoo_inno_support.dll stdcall setuponly';
function SetupRegistration(Machine: Integer; Subkey: String): Int64;
  external 'CangooInnoRegistration@files:cangoo_inno_support.dll stdcall setuponly';
function UninstallRegistration(Machine: Integer; Subkey: String): Int64;
  external 'CangooInnoRegistration@{tmp}\cangoo_inno_support.dll stdcall delayload uninstallonly';
function PersonalMode(Installed: String): Integer;
  external 'CangooInnoPersonalMode@files:cangoo_inno_support.dll stdcall setuponly';
function SetupFolderHandle(Path: String; Mode: LongWord; Original: NativeInt; var Folder: NativeInt): LongWord;
  external 'CangooInnoFolderHandle@files:cangoo_inno_support.dll stdcall setuponly';
function UninstallFolderHandle(Path: String; Mode: LongWord; Original: NativeInt; var Folder: NativeInt): LongWord;
  external 'CangooInnoFolderHandle@{tmp}\cangoo_inno_support.dll stdcall delayload uninstallonly';
function SetupMarker(Path: String; var Marker: NativeInt): LongWord;
  external 'CangooInnoMarker@files:cangoo_inno_support.dll stdcall setuponly';
function UninstallMarker(Path: String; var Marker: NativeInt): LongWord;
  external 'CangooInnoMarker@{tmp}\cangoo_inno_support.dll stdcall delayload uninstallonly';
function CurrentForeground: HWND;
  external 'GetForegroundWindow@user32.dll stdcall setuponly';
function RequestForeground(Window: HWND): Boolean;
  external 'SetForegroundWindow@user32.dll stdcall setuponly';
function IsMinimized(Window: HWND): Boolean;
  external 'IsIconic@user32.dll stdcall setuponly';
function DuplicateIcon(Icon: NativeInt): NativeInt;
  external 'CopyIcon@user32.dll stdcall setuponly';
function ReleaseIcon(Icon: NativeInt): Boolean;
  external 'DestroyIcon@user32.dll stdcall setuponly';
function SetUpdateTaskbar(Window: HWND; AppId: String): Boolean;
  external 'CangooInnoUpdateTaskbar@files:cangoo_inno_support.dll stdcall setuponly';

procedure NativeServiceUpdate(Window, CancelButton: HWND);
  external 'CangooInnoServiceUpdate@files:cangoo_inno_support.dll stdcall setuponly';

procedure ServiceUpdate;
begin
  if (UpdateDetail = nil) or ServingUpdate then Exit;
  ServingUpdate := True;
  try NativeServiceUpdate(WizardForm.Handle, WizardForm.CancelButton.Handle);
  finally ServingUpdate := False; end;
end;

procedure UpdateFileCount(MessageName: String; Done, Total: Integer; LargeFile: Boolean);
var Step: Integer; Status: String;
begin
  if UpdateDetail = nil then Exit;
  // 合并连续小文件的重绘，大文件前后与首末项始终展示实际进度。
  Step := (Total + 99) div 100;
  if LargeFile or (Done <= 1) or (Done = Total) or ((Done mod Step) = 0) then begin
    Status := FmtMessage(CustomMessage(MessageName), [IntToStr(Done), IntToStr(Total)]);
    if UpdateDetail.Caption <> Status then UpdateDetail.Caption := Status;
    if not UpdateDetail.Visible then UpdateDetail.Visible := True;
    UpdateDetail.Update;
  end;
  ServiceUpdate;
end;

function BeforeUpdateFile(Path, MessageName: String; Done, Total: Integer): Boolean;
var Size: Int64;
begin
  Result := False;
  if UpdateDetail = nil then Exit;
  Result := FileSize64(Path, Size) and (Size >= 4 * 1024 * 1024);
  if Result then UpdateFileCount(MessageName, Done, Total, True);
end;

procedure Require(Condition: Boolean);
begin
  if not Condition then RaiseException(CustomMessage(FailureMessage));
end;

procedure CheckPath(Path: String);
var Attributes: LongWord; Parent: String;
begin
  // 检查整条父链，避免在提权安装中经目录联接越过所选目录。
  while Length(Path) > 3 do begin
    Attributes := FileAttributes(Path);
    Require((Attributes = $FFFFFFFF) or ((Attributes and $400) = 0));
    Parent := ExtractFileDir(Path);
    if Parent = Path then Break;
    Path := Parent;
  end;
end;

procedure ValidateRelative(Name: String);
begin
  Require((Name <> '') and (Length(Name) < 1024) and
    (Pos(':', Name) = 0) and (Pos('/', Name) = 0) and
    (Pos('..', Name) = 0) and (Pos('|', Name) = 0) and
    (Name[1] <> '\') and (Copy(Name, Length(Name), 1) <> '\'));
  Require((Name = 'Cangoo.exe') or (Name = 'cangoo_strength_worker.exe') or
    (Name = 'install_files.txt') or (Copy(Name, 1, 10) = '_internal\') or
    ((Copy(Name, 1, 5) = 'unins') and (Pos('\', Name) = 0) and
      ((ExtractFileExt(Name) = '.exe') or (ExtractFileExt(Name) = '.dat') or
       (ExtractFileExt(Name) = '.msg'))));
end;

procedure SyncFile(Path: String);
var Handle: NativeInt;
begin
  Handle := OpenFile(Path, $40000000, 1, 0, 3, $80, 0);
  Require(Handle <> -1);
  try Require(FlushFile(Handle)); finally CloseFile(Handle); end;
end;

procedure WriteState(Value: String);
var Temp: String;
begin
  Temp := RecoveryFolder + '\state.tmp';
  Require(SaveStringToFile(Temp, RecoveryHeader + #10 + Value + #10, False));
  SyncFile(Temp);
  Require(ReplaceFile(Temp, RecoveryFolder + '\state', 9));
end;

function ReadState: String;
var Value: AnsiString;
begin
  CheckPath(RecoveryFolder + '\state');
  Require(LoadStringFromFile(RecoveryFolder + '\state', Value));
  Require(Copy(Value, 1, Length(RecoveryHeader) + 1) = RecoveryHeader + #10);
  Result := Trim(Copy(Value, Length(RecoveryHeader) + 2, MaxInt));
  Require((Result = 'PREPARING') or (Result = 'READY') or
    (Result = 'COMMITTED') or (Result = 'RECOVERED'));
end;

procedure CheckProgramStopped;
var I: Integer; Name: String; Handle: NativeInt;
begin
  for I := 0 to 1 do begin
    if I = 0 then Name := 'Cangoo.exe' else Name := 'cangoo_strength_worker.exe';
    Name := AppFolder + '\' + Name;
    CheckPath(Name);
    if FileExists(Name) then begin
      // 申请写句柄但不写字节：只读句柄可能成功打开运行中的映像。
      Handle := OpenFile(Name, $40000000, 0, 0, 3, $80, 0);
      if Handle = -1 then RaiseException(CustomMessage('CloseApp'));
      CloseFile(Handle);
    end;
  end;
end;

procedure CheckTree(Path: String);
var Found: TFindRec;
begin
  CheckPath(Path);
  if FindFirst(Path + '\*', Found) then begin
    try
      repeat
        if (Found.Name <> '.') and (Found.Name <> '..') then begin
          Require((Found.Attributes and $400) = 0);
          if (Found.Attributes and FILE_ATTRIBUTE_DIRECTORY) <> 0 then
            CheckTree(Path + '\' + Found.Name);
        end;
      until not FindNext(Found);
    finally FindClose(Found); end;
  end;
end;

procedure CleanCompleted;
var Original, State: String;
begin
  Original := RecoveryFolder;
  RecoveryFolder := AppFolder + '\.cangoo-recovery.completed';
  try
    if not DirExists(RecoveryFolder) then Exit;
    CheckTree(RecoveryFolder);
    // 清理终态目录最后一步中断可仅留下空目录，安全重试即可。
    if RemoveDir(RecoveryFolder) then Exit;
    State := ReadState;
    Require((State = 'COMMITTED') or (State = 'RECOVERED'));
    if DirExists(RecoveryFolder + '\copies') and
      not DelTree(RecoveryFolder + '\copies', True, True, True) then Exit;
    DeleteFile(RecoveryFolder + '\restore.tmp');
    DeleteFile(RecoveryFolder + '\journal.tmp');
    DeleteFile(RecoveryFolder + '\journal');
    DeleteFile(RecoveryFolder + '\state.tmp');
    DeleteFile(RecoveryFolder + '\state');
    if not RemoveDir(RecoveryFolder) then WriteState(State);
  finally RecoveryFolder := Original; end;
end;

procedure CleanRecovery;
begin
  CleanCompleted;
  Require(not DirExists(AppFolder + '\.cangoo-recovery.completed'));
  if ReadState = 'PREPARING' then WriteState('RECOVERED');
  // 先原子移走已完成目录，再删备份；启动器不会看到清理到一半的事务。
  Require(ReplaceFile(RecoveryFolder, AppFolder + '\.cangoo-recovery.completed', 8));
  CleanCompleted;
end;

procedure RecoverPrevious;
var State, Name, Hash, Backup, Target, Temp: String;
  Lines: TArrayOfString; I, Separator, Total: Integer;
begin
  if not DirExists(RecoveryFolder) then Exit;
  State := ReadState;
  if State = 'READY' then begin
    CheckProgramStopped;
    Require(LoadStringsFromFile(RecoveryFolder + '\journal', Lines));
    Require((GetArrayLength(Lines) > 0) and (GetArrayLength(Lines) <= 10000));
    Require(Lines[0] = RecoveryHeader + ' {#AppId}');
    Total := GetArrayLength(Lines) - 1;
    // 用户在写入中取消时，安装引擎回滚后仍要核对和恢复原文件。此时向导可能仍在前台。
    if UpdateDetail <> nil then begin
      WizardForm.PageNameLabel.Caption := CustomMessage('Recovering');
      if WizardForm.CurPageID = wpInstalling then begin
        UpdateDetail.Parent := WizardForm.InstallingPage;
        UpdateDetail.Top := WizardForm.StatusLabel.Top;
        WizardForm.ProgressGauge.Visible := False;
      end else if OwnTransaction and (WizardForm.CurPageID = wpPreparing) then begin
        // 准备失败的说明已由用户确认，恢复进度不能覆盖在原来的错误图标和文字上。
        WizardForm.PreparingErrorBitmapImage.Visible := False;
        WizardForm.PreparingLabel.Visible := False;
        WizardForm.PreparingMemo.Visible := False;
        WizardForm.PreparingYesRadio.Visible := False;
        WizardForm.PreparingNoRadio.Visible := False;
      end;
      if OwnTransaction then begin
        WizardForm.BackButton.Enabled := False;
        WizardForm.CancelButton.Enabled := False;
      end;
    end;
    // 完整校验先于任何恢复写入；恢复过程中始终保留原备份。
    UpdateFileCount('CheckingBackup', 0, Total, False);
    for I := 1 to Total do begin
      Separator := Pos('|', Lines[I]);
      Require(Separator > 1);
      Hash := Copy(Lines[I], 1, Separator - 1);
      Name := Copy(Lines[I], Separator + 1, MaxInt);
      ValidateRelative(Name);
      CheckPath(AppFolder + '\' + Name);
      Backup := RecoveryFolder + '\copies\' + Name;
      CheckPath(Backup);
      Require(not DirExists(AppFolder + '\' + Name));
      if Hash <> '-' then Require((Length(Hash) = 64) and FileExists(Backup) and
        (CompareText(GetSHA256OfFile(Backup), Hash) = 0));
      UpdateFileCount('CheckingBackup', I, Total, False);
    end;
    UpdateFileCount('RestoringProgram', 0, Total, False);
    for I := 1 to Total do begin
      Separator := Pos('|', Lines[I]);
      Hash := Copy(Lines[I], 1, Separator - 1);
      Name := Copy(Lines[I], Separator + 1, MaxInt);
      Target := AppFolder + '\' + Name;
      CheckPath(Target);
      if Hash = '-' then begin
        if FileExists(Target) then Require(DeleteFile(Target));
      end else if not FileExists(Target) or
        (CompareText(GetSHA256OfFile(Target), Hash) <> 0) then begin
        ServiceUpdate;
        Temp := RecoveryFolder + '\restore.tmp';
        Require(ForceDirectories(ExtractFileDir(Target)));
        Require(FileCopy(RecoveryFolder + '\copies\' + Name, Temp, False));
        SyncFile(Temp);
        ServiceUpdate;
        Require(CompareText(GetSHA256OfFile(Temp), Hash) = 0);
        ServiceUpdate;
        Require(ReplaceFile(Temp, Target, 9));
        Require(CompareText(GetSHA256OfFile(Target), Hash) = 0);
      end;
      UpdateFileCount('RestoringProgram', I, Total, False);
    end;
    WriteState('RECOVERED');
    Log('CANGOO_PROGRAM_RECOVERED');
  end;
  // PREPARING 从未改旧程序；两个终态只清理，不再恢复。
  CleanRecovery;
  Require(not DirExists(RecoveryFolder));
  RecoveredInThisRun := True;
end;

procedure AddManifest(Path: String; Names: TStringList);
var Lines: TArrayOfString; I: Integer; Name: String;
begin
  Require(LoadStringsFromFile(Path, Lines));
  Require((GetArrayLength(Lines) > 0) and (GetArrayLength(Lines) <= 10000));
  Require(Lines[0] = FilesHeader);
  for I := 1 to GetArrayLength(Lines) - 1 do begin
    Name := Lines[I];
    ValidateRelative(Name);
    if Names.IndexOf(Name) < 0 then Names.Add(Name);
  end;
end;

procedure CleanInitialization;
var Path: String; Found: TFindRec;
begin
  Path := AppFolder + '\.cangoo-recovery.init';
  if not DirExists(Path) then Exit;
  CheckTree(Path);
  if FindFirst(Path + '\*', Found) then begin
    try
      repeat
        Require((Found.Name = '.') or (Found.Name = '..') or
          (Found.Name = 'state') or (Found.Name = 'state.tmp'));
      until not FindNext(Found);
    finally FindClose(Found); end;
  end;
  DeleteFile(Path + '\state.tmp');
  DeleteFile(Path + '\state');
  Require(RemoveDir(Path));
end;

procedure PrepareRecovery;
var Names: TStringList; Lines: TArrayOfString;
  I: Integer; Name, Source, Backup, Hash, FinalFolder: String; Found: TFindRec; LargeFile: Boolean;
begin
  FinalFolder := RecoveryFolder;
  CleanInitialization;
  RecoveryFolder := AppFolder + '\.cangoo-recovery.init';
  CheckPath(RecoveryFolder);
  Require(ForceDirectories(RecoveryFolder));
  WriteState('PREPARING');
  Require(ReplaceFile(RecoveryFolder, FinalFolder, 8));
  RecoveryFolder := FinalFolder;
  OwnTransaction := True;
  // 标记生效后再次检查，缩小安装前检查与软件启动之间的竞态。
  CheckProgramStopped;
  Names := TStringList.Create;
  try
    Names.Sorted := True;
    AddManifest(ExpandConstant('{tmp}\incoming_manifest.txt'), Names);
    if FileExists(AppFolder + '\install_files.txt') then
      AddManifest(AppFolder + '\install_files.txt', Names);
    Names.Add('install_files.txt');
    if FindFirst(AppFolder + '\unins*.*', Found) then begin
      try
        repeat
          if (Found.Attributes and FILE_ATTRIBUTE_DIRECTORY) = 0 then begin
            ValidateRelative(Found.Name);
            if Names.IndexOf(Found.Name) < 0 then Names.Add(Found.Name);
          end;
        until not FindNext(Found);
      finally FindClose(Found); end;
    end;
    for I := 0 to 2 do begin
      if I = 0 then Name := 'unins000.exe'
      else if I = 1 then Name := 'unins000.dat' else Name := 'unins000.msg';
      if Names.IndexOf(Name) < 0 then Names.Add(Name);
    end;
    SetArrayLength(Lines, Names.Count + 1);
    Lines[0] := RecoveryHeader + ' {#AppId}';
    UpdateFileCount('SavingProgram', 0, Names.Count, False);
    for I := 0 to Names.Count - 1 do begin
      Name := Names[I];
      Source := AppFolder + '\' + Name;
      Backup := RecoveryFolder + '\copies\' + Name;
      CheckPath(Source);
      Require(not DirExists(Source));
      Hash := '-';
      LargeFile := False;
      if FileExists(Source) then begin
        LargeFile := BeforeUpdateFile(Source, 'SavingProgram', I, Names.Count);
        Require(ForceDirectories(ExtractFileDir(Backup)));
        Hash := GetSHA256OfFile(Source);
        ServiceUpdate;
        Require(FileCopy(Source, Backup, True));
        SyncFile(Backup);
        ServiceUpdate;
        Require(CompareText(GetSHA256OfFile(Backup), Hash) = 0);
        ServiceUpdate;
        Require(CompareText(GetSHA256OfFile(Source), Hash) = 0);
      end;
      Lines[I + 1] := Hash + '|' + Name;
      UpdateFileCount('SavingProgram', I + 1, Names.Count, LargeFile);
    end;
    Require(SaveStringsToUTF8File(RecoveryFolder + '\journal.tmp', Lines, False));
    SyncFile(RecoveryFolder + '\journal.tmp');
    Require(ReplaceFile(RecoveryFolder + '\journal.tmp', RecoveryFolder + '\journal', 9));
    WriteState('READY');
  finally Names.Free; end;
end;

procedure RemoveObsoleteProgramFiles;
var OldNames, NewNames: TStringList; I: Integer; Target: String;
begin
  if not FileExists(AppFolder + '\install_files.txt') then Exit;
  OldNames := TStringList.Create;
  NewNames := TStringList.Create;
  try
    OldNames.Sorted := True;
    NewNames.Sorted := True;
    AddManifest(AppFolder + '\install_files.txt', OldNames);
    AddManifest(ExpandConstant('{tmp}\incoming_manifest.txt'), NewNames);
    for I := 0 to OldNames.Count - 1 do
      if NewNames.IndexOf(OldNames[I]) < 0 then begin
        Target := AppFolder + '\' + OldNames[I];
        CheckPath(Target);
        Require(not DirExists(Target));
        if FileExists(Target) then Require(DeleteFile(Target));
      end;
  finally
    OldNames.Free;
    NewNames.Free;
  end;
end;

procedure CheckFreshTargets;
var Names: TStringList; I: Integer; Target: String;
begin
  Names := TStringList.Create;
  try
    AddManifest(ExpandConstant('{tmp}\incoming_manifest.txt'), Names);
    for I := 0 to Names.Count - 1 do begin
      Target := AppFolder + '\' + Names[I];
      CheckPath(Target);
      if FileExists(Target) or DirExists(Target) then
        RaiseException(CustomMessage('UnsafeFolder'));
    end;
  finally Names.Free; end;
end;

function DefaultProgramFolder(Param: String): String;
begin
  if IsAdminInstallMode then Result := ExpandConstant('{autopf}\{#MachineLeaf}')
  else begin
#ifdef CandidateDefaultDir
    Result := '{#CandidateDefaultDir}';
#else
    Result := ExpandConstant('{localappdata}\Programs\Cangoo');
#endif
  end;
end;

function ScopeKey: Integer;
begin
  if IsAdminInstallMode then Result := HKLM64 else Result := HKCU64;
end;

procedure ClaimScope(Suffix: String; Machine: Boolean; var Claim: NativeInt);
var Name: String; Status: LongWord;
begin
  Name := '{#AppId}.' + Suffix;
  if Machine then Name := Name + '.Machine' else Name := Name + '.User';
  if IsUninstaller then Status := UninstallClaim(Name, Ord(Machine), Claim)
  else Status := SetupClaim(Name, Ord(Machine), Claim);
  if Status = 183 then RaiseException(CustomMessage('BusySetup'));
  if (Status <> 0) or (Claim = 0) then RaiseException(CustomMessage('MaintenanceDenied'));
end;

procedure ReleaseClaim(var Claim: NativeInt);
begin
  if Claim <> 0 then CloseClaim(Claim, 1);
  Claim := 0;
end;

procedure ReleaseWrite;
begin
  if FolderMarker <> 0 then CloseFile(FolderMarker);
  FolderMarker := 0;
  if FolderClaim <> 0 then CloseFile(FolderClaim);
  FolderClaim := 0;
  if LegacyFence <> 0 then CloseFile(LegacyFence);
  LegacyFence := 0;
  ReleaseClaim(MachineClaim);
  ReleaseClaim(UserClaim);
end;

procedure ClaimWrite;
begin
  // 同账号的两种范围不能同时提交；不同管理员维护整机安装也要互斥。
  ClaimScope('Write', False, UserClaim);
  if IsAdminInstallMode then ClaimScope('Write', True, MachineClaim);
end;

function FolderHandle(Path: String; Mode: LongWord; Original: NativeInt): NativeInt;
var Status: LongWord;
begin
  Result := 0;
  if IsUninstaller then Status := UninstallFolderHandle(Path, Mode, Original, Result)
  else Status := SetupFolderHandle(Path, Mode, Original, Result);
  if (Status = 0) and (Result <> 0) then Exit;
  if (Status = 2) or (Status = 3) then begin
    // 原目录在打开向导时就已缺失，仍可以修复。之后出现或消失均需重开。
    if (Mode = 0) and (Original = 0) then Exit;
    RaiseException(CustomMessage('MaintenanceChanged'));
  end;
  if Status = 1006 then RaiseException(CustomMessage('MaintenanceChanged'));
  if Status = 32 then RaiseException(CustomMessage('FolderBusy'));
  RaiseException(CustomMessage('MaintenanceDenied'));
end;

procedure BeginFolderWrite;
var Path: String; Status: LongWord;
begin
  FolderClaim := FolderHandle(AppFolder, 1, OriginalFolder);
  Path := AppFolder + '\.cangoo-maintenance';
  if IsUninstaller then Status := UninstallMarker(Path, FolderMarker)
  else Status := SetupMarker(Path, FolderMarker);
  if Status = 32 then RaiseException(CustomMessage('FolderBusy'));
  if Status = 80 then RaiseException(CustomMessage('MarkerConflict'));
  if (Status <> 0) or (FolderMarker = 0) then RaiseException(CustomMessage('MaintenanceDenied'));
end;

procedure CheckOriginalFolder;
var Current: NativeInt;
begin
  if MaintenanceFolder = '' then Exit;
  Current := FolderHandle(MaintenanceFolder, 0, OriginalFolder);
  if Current <> 0 then CloseFile(Current);
  if (OriginalFolder = 0) and (Current <> 0) then RaiseException(CustomMessage('MaintenanceChanged'));
end;

function Registration(Machine: Boolean): Int64;
begin
  if IsUninstaller then Result := UninstallRegistration(Ord(Machine), UninstallKey)
  else Result := SetupRegistration(Ord(Machine), UninstallKey);
  if Result < 0 then RaiseException(CustomMessage('MaintenanceDenied'));
end;

procedure CheckRegistration;
var Folder, Version: String;
begin
  // 不用后来读到的值改写向导。首装变维护、维护变首装、重装同版本都要重开。
  if (Registration(IsAdminInstallMode) <> RegistrationStamp) or
     (Registration(not IsAdminInstallMode) <> OtherStamp) or
     ((RegistrationStamp > 0) and (
       not RegQueryStringValue(ScopeKey, UninstallKey, 'DisplayVersion', Version) or
       (Version <> InstalledVersion) or
       not RegQueryStringValue(ScopeKey, UninstallKey, 'InstallLocation', Folder) or
       (CompareText(RemoveBackslashUnlessRoot(Folder), MaintenanceFolder) <> 0))) then begin
    if UpdateOnly <> '' then RaiseException(CustomMessage('UpdateChanged'));
    RaiseException(CustomMessage('MaintenanceChanged'));
  end;
end;

procedure CheckPersonalMode;
var Status: Integer;
begin
  if IsAdminInstallMode then Exit;
  Status := PersonalMode(MaintenanceFolder);
  if Status = 1 then RaiseException(CustomMessage('NormalLaunch'));
  if Status <> 0 then RaiseException(CustomMessage('MaintenanceDenied'));
end;

function ProgramFolder(Path: String): String;
begin
  Result := AddBackslash(RemoveBackslashUnlessRoot(Path)) + 'Cangoo';
end;

procedure CheckOldWriter; forward;

procedure ValidateProgramFolder(Path, Installed: String);
var Status: Integer;
begin
  Status := NativeFolder(Path, Installed, Ord(IsAdminInstallMode));
  if Status = 0 then Exit;
  if Status = 6 then RaiseException(CustomMessage('FolderBusy'));
  if Status = 7 then RaiseException(CustomMessage('OriginalWriteDenied'));
  if Status = 4 then RaiseException(CustomMessage('ChangeScope'));
  if Status = 3 then begin
    // 整机版在向导显示前逐个打开已有文件。旧卸载器可能正占用其中一个，
    // 此时尚未进入 PrepareToInstall，不能把已登记目录当成首装时的非空目录。
    if (RegistrationStamp > 0) and (Installed <> '') then begin
      if not DirExists(Path) then RaiseException(CustomMessage('InvalidInstallRegistration'));
      CheckOldWriter;
      RaiseException(CustomMessage('FolderBusy'));
    end;
    RaiseException(CustomMessage('UnsafeFolder'));
  end;
  if IsAdminInstallMode then RaiseException(CustomMessage('InvalidMachineFolder'));
  RaiseException(CustomMessage('InvalidInstallFolder'));
end;

procedure CheckLegacyMsi;
var Status: Integer;
begin
  Status := NativeLegacyMsi;
  if (Status = 1) or (Status = 2) then RaiseException(CustomMessage('LegacyMsi'));
  if Status <> 0 then RaiseException(CustomMessage('StateUnknown'));
end;

function ParseInstallVersion(Value: String; var Parts: TInstallVersion): Boolean;
var I, Part, Digits, Number: Integer; First: Char;
begin
  Result := False;
  if (Length(Value) < 5) or (Length(Value) > 17) then Exit;
  Value := Value + '.';
  Part := 0; Digits := 0; Number := 0; First := #0;
  for I := 1 to Length(Value) do begin
    if Value[I] = '.' then begin
      if (Part > 2) or (Digits = 0) or ((Digits > 1) and (First = '0')) then Exit;
      Parts[Part] := Number;
      Part := Part + 1; Digits := 0; Number := 0;
    end else begin
      if (Value[I] < '0') or (Value[I] > '9') then Exit;
      if Digits = 0 then First := Value[I];
      Digits := Digits + 1;
      if Digits > 5 then Exit;
      Number := Number * 10 + Ord(Value[I]) - Ord('0');
      if Number > 65535 then Exit;
    end;
  end;
  Result := Part = 3;
end;

procedure CheckInstalledVersion(Key: Integer);
var Installed, Incoming: TInstallVersion; I: Integer;
begin
  if not RegQueryStringValue(Key, UninstallKey, 'DisplayVersion', InstalledVersion) or
    not ParseInstallVersion(InstalledVersion, Installed) or
    not ParseInstallVersion('{#AppVersion}', Incoming) then
    RaiseException(CustomMessage('InvalidInstallRegistration'));
  SetupOperation := 'Repair';
  for I := 0 to 2 do begin
    if Installed[I] > Incoming[I] then RaiseException(CustomMessage('DowngradeBlocked'));
    if Installed[I] < Incoming[I] then begin SetupOperation := 'Update'; Exit; end;
  end;
end;

procedure CheckOldWriter;
var Version: TInstallVersion; Old: Boolean;
begin
  if LegacyFence <> 0 then Exit;
  // 这些已发行版本只认识旧的整机写入标记。一旦双方均为新版本，旧名称不再决定维护资格。
  Old := RegistrationStamp = 0;
  if not Old then begin
    if not ParseInstallVersion(InstalledVersion, Version) then
      RaiseException(CustomMessage('InvalidInstallRegistration'));
    Old := (Version[0] < 1) or ((Version[0] = 1) and
      ((Version[1] < 2) or ((Version[1] = 2) and (Version[2] <= 1))));
  end;
  if not Old and not DirExists(RecoveryFolder) then Exit;
  LegacyFence := ProtectLegacy('Global\{#AppId}.Setup', Ord(IsAdminInstallMode));
  if LegacyFence = 0 then RaiseException(CustomMessage('LegacyBusy'));
end;

// 应用内更新的参数只能收紧原有维护条件，不能指定新目录、降级或取得卸载权限。
procedure CheckUpdateOnly(Folder: String);
var Scope, Expected, Version, Directory, ProgramFile: String;
begin
  if UpdateOnly = '' then Exit;
  Directory := RemoveBackslashUnlessRoot(Folder);
  if IsAdminInstallMode then Scope := 'machine' else Scope := 'user';
  Expected := '{#AppId}|' + Scope + '|' + InstalledVersion + '|{#AppVersion}|' + Directory;
  ProgramFile := AddBackslash(Directory) + 'Cangoo.exe';
  if (Directory = '') or (SetupOperation <> 'Update') or ExplicitDirectory or
      not WizardSilent or (CompareText(Expected, UpdateOnly) <> 0) or
      not FileExists(AddBackslash(Directory) + 'install_files.txt') or
      not FileExists(AddBackslash(Directory) + 'unins000.exe') or
      FileExists(AddBackslash(Directory) + 'portable.mode') then
    RaiseException(CustomMessage('UpdateChanged'));
  CheckPath(ProgramFile);
  if not GetVersionNumbersString(ProgramFile, Version) or
      (Version <> InstalledVersion + '.0') then
    RaiseException(CustomMessage('UpdateChanged'));
end;

function InitializeSetup: Boolean;
var I: Integer;
begin
  Result := False;
  SetupOperation := 'Install';
  FailureMessage := 'StateUnknown';
  for I := 1 to ParamCount do begin
    if CompareText(Copy(ParamStr(I), 1, 5), '/DIR=') = 0 then ExplicitDirectory := True;
    if CompareText(Copy(ParamStr(I), 1, 13), '/CANGOOUPDATE') = 0 then begin
      if (UpdateOnly <> '') or (Copy(ParamStr(I), 14, 1) <> '=') or (Length(ParamStr(I)) < 15) then begin
        SuppressibleMsgBox(CustomMessage('UpdateChanged'), mbError, MB_OK, IDOK);
        Exit;
      end;
      UpdateOnly := Copy(ParamStr(I), 15, MaxInt);
      ForegroundAtStart := CurrentForeground;
    end;
    if (CompareText(ParamStr(I), '/VERYSILENT') = 0) or
      (CompareText(ParamStr(I), '/NOCANCEL') = 0) then begin
      SuppressibleMsgBox(CustomMessage('UnsupportedInstallMode'), mbError, MB_OK, IDOK);
      Exit;
    end;
  end;
  try
    ClaimScope('Wizard', IsAdminInstallMode, WizardClaim);
    try
      ClaimWrite;
      CheckLegacyMsi;
      RegistrationStamp := Registration(IsAdminInstallMode);
      OtherStamp := Registration(not IsAdminInstallMode);
      if RegistrationStamp > 0 then begin
        if not RegQueryStringValue(ScopeKey, UninstallKey, 'InstallLocation', MaintenanceFolder) or
          (MaintenanceFolder = '') then RaiseException(CustomMessage('InvalidInstallRegistration'));
        MaintenanceFolder := RemoveBackslashUnlessRoot(MaintenanceFolder);
        CheckInstalledVersion(ScopeKey);
        ValidateProgramFolder(MaintenanceFolder, MaintenanceFolder);
        OriginalFolder := FolderHandle(MaintenanceFolder, 0, 0);
      end;
      CheckUpdateOnly(MaintenanceFolder);
      if (OtherStamp > 0) and (RegistrationStamp = 0) then RaiseException(CustomMessage('ChangeScope'));
      CheckPersonalMode;
      CheckRegistration;
    finally ReleaseWrite; end;
  except
    SuppressibleMsgBox(GetExceptionMessage, mbError, MB_OK, IDOK);
    Exit;
  end;
  Result := True;
end;

procedure ParentFolderChanged(Sender: TObject);
begin
  if Trim(ParentFolderEdit.Text) = '' then WizardForm.DirEdit.Text := ''
  else WizardForm.DirEdit.Text := ProgramFolder(ParentFolderEdit.Text);
end;

procedure BrowseParentFolder(Sender: TObject);
var Folder: String;
begin
  Folder := ParentFolderEdit.Text;
  if BrowseForFolder(CustomMessage('ParentFolder'), Folder, True) then
    ParentFolderEdit.Text := Folder;
end;

procedure MaintenanceUninstall(Sender: TObject);
var ExitCode: Integer;
begin
  UninstallButton.Enabled := False;
  WizardForm.NextButton.Enabled := False;
  try
    try
      ClaimWrite;
      CheckRegistration;
      AppFolder := MaintenanceFolder;
      RecoveryFolder := AppFolder + '\' + RecoveryDirectory;
      CheckOldWriter;
      ValidateProgramFolder(MaintenanceFolder, MaintenanceFolder);
      CheckPersonalMode;
      CheckPath(AddBackslash(MaintenanceFolder) + 'unins000.exe');
      CheckRegistration;
      CheckOriginalFolder;
    finally
      // 子卸载器自己取得写入资格。保留向导资格，避免另一份新向导插队。
      ReleaseWrite;
    end;
  except
    MsgBox(GetExceptionMessage, mbError, MB_OK);
    WizardForm.Close;
    Exit;
  end;
  if not Exec(AddBackslash(MaintenanceFolder) + 'unins000.exe', '', '', SW_SHOWNORMAL,
    ewWaitUntilTerminated, ExitCode) then begin
    Log('CANGOO_MAINTENANCE_UNINSTALL_START_FAILED: ' + IntToStr(ExitCode));
    MsgBox(CustomMessage('UninstallStartFailed'), mbError, MB_OK);
  end else begin
    Log('CANGOO_MAINTENANCE_UNINSTALL_EXIT: ' + IntToStr(ExitCode));
    Log('CANGOO_MAINTENANCE_UNINSTALL_REGISTRATION_REMAINS: ' +
      IntToStr(Ord(RegKeyExists(ScopeKey, UninstallKey))));
    Log('CANGOO_MAINTENANCE_UNINSTALL_PROGRAM_REMAINS: ' +
      IntToStr(Ord(FileExists(AddBackslash(MaintenanceFolder) + 'Cangoo.exe'))));
  end;
  // 子卸载无论取消还是完成，外层向导都结束。
  WizardForm.Close;
end;

procedure InitializeWizard;
var SmallIcon: NativeInt;
begin
  if UpdateOnly <> '' then begin
    // Inno 提供按 DPI 选择的 ICON_SMALL2；为仅查询 ICON_SMALL 的任务栏显式设置副本。
    if SendMessage(WizardForm.Handle, $007F, 0, 0) = 0 then begin
      SmallIcon := SendMessage(WizardForm.Handle, $007F, 2, 0);
      if SmallIcon <> 0 then begin
        UpdateSmallIcon := DuplicateIcon(SmallIcon);
        if UpdateSmallIcon <> 0 then SendMessage(WizardForm.Handle, $0080, 0, UpdateSmallIcon);
      end;
    end;
    UpdateTaskbarBound := SetUpdateTaskbar(WizardForm.Handle, '{#AppId}.Update');
    if not UpdateTaskbarBound then Log('CANGOO_UPDATE_TASKBAR_UNAVAILABLE');
  end;
  if (UpdateOnly <> '') or (MaintenanceFolder <> '') then begin
    UpdateDetail := TNewStaticText.Create(WizardForm);
    UpdateDetail.Parent := WizardForm.PreparingPage;
    UpdateDetail.AutoSize := False;
    UpdateDetail.WordWrap := True;
    UpdateDetail.SetBounds(0, ScaleY(8), WizardForm.PreparingPage.ClientWidth,
      WizardForm.StatusLabel.Height * 2);
    UpdateDetail.Caption := CustomMessage('CheckingInstallation');
  end;
  if (MaintenanceFolder <> '') and not ExplicitDirectory then
    WizardForm.DirEdit.Text := MaintenanceFolder;
  WizardForm.Caption := '{#AppName} — ' + CustomMessage(SetupOperation);
  WizardForm.FilenameLabel.Visible := False;
  WizardForm.SelectDirBrowseLabel.Caption := '';
  if MaintenanceFolder <> '' then begin
    if UpdateOnly <> '' then Exit;
    UninstallButton := TNewButton.Create(WizardForm);
    UninstallButton.Parent := WizardForm;
    UninstallButton.SetBounds(WizardForm.BackButton.Left, WizardForm.BackButton.Top,
      WizardForm.BackButton.Width, WizardForm.BackButton.Height);
    UninstallButton.Caption := CustomMessage('Uninstall');
    UninstallButton.OnClick := @MaintenanceUninstall;
    UninstallButton.Visible := False;
  end else begin
    if IsAdminInstallMode then begin
      WizardForm.SelectDirLabel.Caption := CustomMessage('MachineFolder');
      WizardForm.DirEdit.ReadOnly := True;
      WizardForm.DirBrowseButton.Visible := False;
    end else if ExplicitDirectory then
      WizardForm.SelectDirLabel.Caption := CustomMessage('ProgramFolderLabel')
    else begin
      WizardForm.SelectDirLabel.Caption := CustomMessage('ParentFolder');
      ParentFolderEdit := TNewEdit.Create(WizardForm);
      ParentFolderEdit.Parent := WizardForm.DirEdit.Parent;
      ParentFolderEdit.SetBounds(WizardForm.DirEdit.Left, WizardForm.DirEdit.Top,
        WizardForm.DirEdit.Width, WizardForm.DirEdit.Height);
      ParentFolderEdit.OnChange := @ParentFolderChanged;
      ParentFolderEdit.Text := ExtractFileDir(RemoveBackslashUnlessRoot(WizardForm.DirEdit.Text));
      ParentFolderEdit.TabOrder := WizardForm.DirEdit.TabOrder;
      WizardForm.DirEdit.Visible := False;
      WizardForm.DirBrowseButton.OnClick := @BrowseParentFolder;
    end;
    StartMenuChoice := TNewCheckBox.Create(WizardForm);
    StartMenuChoice.Parent := WizardForm.DirEdit.Parent;
    StartMenuChoice.SetBounds(WizardForm.DirEdit.Left,
      WizardForm.DirEdit.Top + WizardForm.DirEdit.Height + ScaleY(24),
      WizardForm.SelectDirLabel.Width, ScaleY(24));
    StartMenuChoice.Caption := CustomMessage('StartMenu');
    StartMenuChoice.Checked := False;
    DesktopChoice := TNewCheckBox.Create(WizardForm);
    DesktopChoice.Parent := StartMenuChoice.Parent;
    DesktopChoice.SetBounds(StartMenuChoice.Left, StartMenuChoice.Top + StartMenuChoice.Height + ScaleY(8),
      StartMenuChoice.Width, StartMenuChoice.Height);
    DesktopChoice.Caption := CustomMessage('Desktop');
    DesktopChoice.Checked := False;
  end;
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  // 原生任务页已初始化后才同步首装选择；维护完全沿用原登记。
  if (PageID = wpSelectTasks) and (MaintenanceFolder = '') and not WizardSilent then begin
    WizardSelectTasks('!startmenu,!desktop');
    if StartMenuChoice.Checked then WizardSelectTasks('startmenu');
    if DesktopChoice.Checked then WizardSelectTasks('desktop');
  end;
  Result := (PageID = wpSelectTasks) or
    ((PageID = wpSelectDir) and (MaintenanceFolder <> '')) or
    ((PageID = wpReady) and (MaintenanceFolder = ''));
end;

function UpdateReadyMemo(Space, NewLine, MemoUserInfoInfo, MemoDirInfo, MemoTypeInfo,
  MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: String): String;
begin
  if SetupOperation = 'Update' then
    Result := FmtMessage(CustomMessage('UpdateVersion'), [InstalledVersion, '{#AppVersion}'])
  else Result := FmtMessage(CustomMessage('Version'), ['{#AppVersion}']);
  Result := Result + NewLine + NewLine + MemoDirInfo;
  if MaintenanceFolder <> '' then
    Result := Result + NewLine + NewLine + CustomMessage(SetupOperation + 'Action');
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if UninstallButton <> nil then UninstallButton.Visible := CurPageID = wpReady;
  case CurPageID of
    wpSelectDir: begin
      WizardForm.PageNameLabel.Caption := CustomMessage('InstallReady');
      WizardForm.PageDescriptionLabel.Caption := FmtMessage(CustomMessage('Version'), ['{#AppVersion}']);
      WizardForm.NextButton.Caption := CustomMessage('Install');
    end;
    wpReady: begin
      WizardForm.PageNameLabel.Caption := CustomMessage(SetupOperation + 'Ready');
      WizardForm.PageDescriptionLabel.Caption := '';
      WizardForm.ReadyLabel.Visible := False;
      WizardForm.ReadyMemo.Top := WizardForm.ReadyLabel.Top;
      WizardForm.ReadyMemo.Height := WizardForm.ReadyPage.Height - WizardForm.ReadyMemo.Top;
      WizardForm.NextButton.Caption := CustomMessage(SetupOperation);
      WizardForm.CancelButton.Caption := CustomMessage('Close');
      WizardForm.BackButton.Visible := False;
    end;
    wpPreparing: begin
      WizardForm.PageNameLabel.Caption := CustomMessage('Preparing');
      WizardForm.PageDescriptionLabel.Caption := '';
    end;
    wpInstalling: begin
      WizardForm.PageNameLabel.Caption := CustomMessage(SetupOperation + 'Progress');
      WizardForm.PageDescriptionLabel.Caption := '';
      WizardForm.StatusLabel.Visible := False;
    end;
    wpFinished: begin
      if InstallCommitted and not IntegrityFailed then begin
        WizardForm.FinishedHeadingLabel.Caption := CustomMessage(SetupOperation + 'Complete');
        if not WizardForm.YesRadio.Visible then WizardForm.FinishedLabel.Caption := '';
      end else begin
        WizardForm.FinishedHeadingLabel.Caption := CustomMessage('NotComplete');
        WizardForm.FinishedLabel.Caption := CustomMessage('CommitFailed');
      end;
    end;
  end;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var Target, Known: String;
begin
  Result := True;
  if (CurPageID = wpSelectDir) and not WizardSilent then begin
    try
      Target := WizardForm.DirEdit.Text;
      Known := '';
      if DirExists(AddBackslash(Target) + RecoveryDirectory) then Known := Target;
      ValidateProgramFolder(Target, Known);
    except
      MsgBox(GetExceptionMessage, mbError, MB_OK);
      Result := False;
    end;
  end;
end;

procedure CheckInstalledPayload;
var Lines: TArrayOfString; Names: TStringList; I, Separator, Index: Integer;
  Name, Hash: String; LargeFile: Boolean;
begin
  Names := TStringList.Create;
  try
    AddManifest(ExpandConstant('{tmp}\incoming_manifest.txt'), Names);
    Names.Add('install_files.txt');
    Index := Names.IndexOf('_internal\payload_hashes.txt');
    Require(Index >= 0);
    Names.Delete(Index);
    Require(LoadStringsFromFile(ExpandConstant('{tmp}\incoming_hashes.txt'), Lines));
    Require(GetArrayLength(Lines) = Names.Count + 1);
    Require(Lines[0] = 'CANGOO-HASHES-1 {#AppId}');
    UpdateFileCount('VerifyingProgram', 0, GetArrayLength(Lines), False);
    for I := 1 to GetArrayLength(Lines) - 1 do begin
      Separator := Pos('|', Lines[I]);
      Require(Separator = 65);
      Hash := Copy(Lines[I], 1, 64);
      Name := Copy(Lines[I], 66, MaxInt);
      ValidateRelative(Name);
      Index := Names.IndexOf(Name);
      Require(Index >= 0);
      Names.Delete(Index);
      CheckPath(AppFolder + '\' + Name);
      Require(FileExists(AppFolder + '\' + Name));
      LargeFile := BeforeUpdateFile(AppFolder + '\' + Name, 'VerifyingProgram', I - 1, GetArrayLength(Lines));
      Require(CompareText(GetSHA256OfFile(AppFolder + '\' + Name), Hash) = 0);
      UpdateFileCount('VerifyingProgram', I, GetArrayLength(Lines), LargeFile);
    end;
    Require(Names.Count = 0);
    CheckPath(AppFolder + '\_internal\payload_hashes.txt');
    Require(CompareText(GetSHA256OfFile(AppFolder + '\_internal\payload_hashes.txt'),
      GetSHA256OfFile(ExpandConstant('{tmp}\incoming_hashes.txt'))) = 0);
    UpdateFileCount('VerifyingProgram', GetArrayLength(Lines), GetArrayLength(Lines), False);
  finally Names.Free; end;
end;

procedure VerifyInstalledPayload;
begin
  FailureMessage := 'PayloadFailed';
  try
    if UpdateDetail <> nil then begin
      UpdateDetail.Visible := False;
      UpdateDetail.Parent := WizardForm.InstallingPage;
      UpdateDetail.Top := WizardForm.StatusLabel.Top;
    end;
    try CheckInstalledPayload;
    finally
      if UpdateDetail <> nil then UpdateDetail.Visible := False;
    end;
  except
    IntegrityFailed := True;
    Log('CANGOO_PAYLOAD_VERIFICATION_FAILED: ' + GetExceptionMessage);
    SuppressibleMsgBox(CustomMessage('PayloadFailed'), mbError, MB_OK, IDOK);
    // 使用安装引擎的取消标志；回调自身的异常会被 Inno 捕获。
    WizardForm.CancelButton.OnClick(WizardForm.CancelButton);
  end;
end;

procedure CancelButtonClick(CurPageID: Integer; var Cancel, Confirm: Boolean);
begin
  if ServingUpdate then begin Cancel := False; Confirm := False; Exit; end;
  if IntegrityFailed then begin Cancel := True; Confirm := False; end
  else if not OwnTransaction or InstallCommitted or CommitFailed then Confirm := False
  else begin
    Confirm := False;
    Cancel := MsgBox(CustomMessage('Cancel' + SetupOperation), mbConfirmation, MB_YESNO) = IDYES;
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var Existing, Probe, ValidationKnown: String; ProbeResult: Integer;
begin
  // /SILENT 在进入准备阶段时才显示进度窗。只在用户未切到其他窗口时请求一次。
  if (UpdateOnly <> '') and (ForegroundAtStart <> 0) then begin
    if (CurrentForeground = ForegroundAtStart) and (ForegroundAtStart <> WizardForm.Handle) and
       WizardForm.Visible and not IsMinimized(WizardForm.Handle) then
      RequestForeground(WizardForm.Handle);
    ForegroundAtStart := 0;
  end;
  ServiceUpdate;
  Result := '';
  FailureMessage := 'StateUnknown';
  try
    if UpdateDetail <> nil then UpdateDetail.Visible := True;
    if OwnTransaction then RaiseException(CustomMessage('OperationStopped'));
    ClaimWrite;
    AppFolder := RemoveBackslashUnlessRoot(ExpandConstant('{app}'));
    RecoveryFolder := AppFolder + '\' + RecoveryDirectory;
    CheckPath(AppFolder);
    CheckRegistration;
    CheckOldWriter;
    CheckOriginalFolder;
    Existing := MaintenanceFolder;
    CheckUpdateOnly(Existing);
    if (OtherStamp > 0) or ((Existing <> '') and (CompareText(Existing, AppFolder) <> 0)) then
      RaiseException(CustomMessage('ChangeScope'));
    if IsAdminInstallMode then begin
      // 另一管理员凭据会改变 HKCU；用框架保留的原用户上下文只读固定卸载键。
      // 命令无用户输入，退出码区分不存在、已安装和无法检查。
      Probe := '-NoProfile -NonInteractive -Command "try {' +
        '$k=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey(''' + UninstallKey + ''');' +
        'if($null -eq $k){exit 0};$k.Dispose();exit 10}catch{exit 20}"';
      if not ExecAsOriginalUser(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
        Probe, '', SW_HIDE, ewWaitUntilTerminated, ProbeResult) then
        RaiseException(CustomMessage('ScopeCheckFailed'));
      if ProbeResult = 10 then RaiseException(CustomMessage('ChangeScope'));
      if ProbeResult <> 0 then RaiseException(CustomMessage('ScopeCheckFailed'));
    end;
    CheckLegacyMsi;
    ValidationKnown := Existing;
    if (ValidationKnown = '') and DirExists(RecoveryFolder) then ValidationKnown := AppFolder;
    ValidateProgramFolder(AppFolder, ValidationKnown);
    CheckPersonalMode;
    if not DirExists(AppFolder) then Require(ForceDirectories(AppFolder));
    CheckPath(AppFolder);
    BeginFolderWrite;
    CheckRegistration;
    CheckProgramStopped;
    FailureMessage := 'RecoveryFailed';
    CleanCompleted;
    if DirExists(RecoveryFolder) then begin
      WizardForm.PageNameLabel.Caption := CustomMessage('Recovering');
      RecoverPrevious;
      WizardForm.PageNameLabel.Caption := CustomMessage('Preparing');
    end;
    OwnTransaction := False;
    FailureMessage := 'StateUnknown';
    CleanInitialization;
    ExtractTemporaryFile('incoming_manifest.txt');
    ExtractTemporaryFile('incoming_hashes.txt');
    if FileExists(AppFolder + '\portable.mode') then RaiseException(CustomMessage('UnsafeFolder'));
    if (Existing = '') and not RecoveredInThisRun and
       not FileExists(AppFolder + '\install_files.txt') then CheckFreshTargets;
    FailureMessage := 'BackupFailed';
    PrepareRecovery;
    FailureMessage := 'OperationStopped';
    RemoveObsoleteProgramFiles;
  except
    if UpdateDetail <> nil then UpdateDetail.Visible := False;
    Result := GetExceptionMessage;
    if not OwnTransaction then ReleaseWrite;
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if (CurStep = ssPostInstall) and OwnTransaction and not IntegrityFailed then begin
    FailureMessage := 'CommitFailed';
    try
      WriteState('COMMITTED');
      InstallCommitted := True;
    except
      // 引擎已结束内建回滚；保留未提交事务，不能恢复旧文件配上新登记。
      CommitFailed := True;
      Log('CANGOO_COMMIT_FAILED: ' + GetExceptionMessage);
    end;
    if InstallCommitted then begin
      try CleanRecovery;
      except Log('CANGOO_COMMITTED_CLEANUP_PENDING'); end;
    end;
  end;
end;

function GetCustomSetupExitCode: Integer;
begin
  Result := 0;
  if OwnTransaction and not InstallCommitted then Result := 1;
end;

procedure DeinitializeSetup;
var RestoreNeeded: Boolean;
begin
  if OwnTransaction and not InstallCommitted and not CommitFailed then begin
    FailureMessage := 'RecoveryFailed';
    try
      RestoreNeeded := (ReadState = 'READY') and (InstalledVersion <> '');
      RecoverPrevious;
      if RestoreNeeded then
        SuppressibleMsgBox(CustomMessage('ProgramRecovered'), mbInformation, MB_OK, IDOK);
    except SuppressibleMsgBox(CustomMessage('RecoveryFailed'), mbError, MB_OK, IDOK); end;
  end;
  ReleaseWrite;
  ReleaseClaim(WizardClaim);
  if OriginalFolder <> 0 then CloseFile(OriginalFolder);
  if UpdateTaskbarBound then SetUpdateTaskbar(WizardForm.Handle, '');
  if UpdateSmallIcon <> 0 then begin
    if SendMessage(WizardForm.Handle, $007F, 0, 0) = UpdateSmallIcon then
      SendMessage(WizardForm.Handle, $0080, 0, 0);
    ReleaseIcon(UpdateSmallIcon);
  end;
end;

function InitializeUninstall: Boolean;
begin
  FailureMessage := 'StateUnknown';
  Result := False;
  AppFolder := RemoveBackslashUnlessRoot(ExpandConstant('{app}'));
  RecoveryFolder := AppFolder + '\' + RecoveryDirectory;
  try
    if IsAdminInstallMode then
      Require(CompareText(AppFolder, ExpandConstant('{autopf}\{#MachineLeaf}')) = 0);
#ifdef CandidateRoot
    if not IsAdminInstallMode then
      Require(CompareText(Copy(AppFolder, 1, Length('{#CandidateRoot}\')), '{#CandidateRoot}\') = 0);
#endif
    // 先核对独立临时副本。不能在确认摘要前加载安装目录里的 DLL。
    CheckPath(AppFolder + '\_internal\cangoo_inno_support.dll');
    Require(FileCopy(AppFolder + '\_internal\cangoo_inno_support.dll',
      ExpandConstant('{tmp}\cangoo_inno_support.dll'), True));
    Require(CompareText(GetSHA256OfFile(ExpandConstant('{tmp}\cangoo_inno_support.dll')), '{#SupportHash}') = 0);
    ClaimWrite;
    RegistrationStamp := Registration(IsAdminInstallMode);
    OtherStamp := Registration(not IsAdminInstallMode);
    if RegistrationStamp = 0 then RaiseException(CustomMessage('MaintenanceChanged'));
    InstalledVersion := '{#AppVersion}';
    MaintenanceFolder := AppFolder;
    CheckRegistration;
    BeginFolderWrite;
    CheckTree(AppFolder);
    CheckProgramStopped;
    Result := True;
    if DirExists(RecoveryFolder) then begin
      Result := (ReadState = 'COMMITTED') or (ReadState = 'RECOVERED');
      if Result then CleanRecovery else SuppressibleMsgBox(CustomMessage('PendingUpdate'), mbError, MB_OK, IDOK);
    end;
    if Result then Result := CleanupChooseData;
  except
    SuppressibleMsgBox(GetExceptionMessage, mbError, MB_OK, IDOK);
    Result := False;
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var Current: NativeInt;
begin
  if CurUninstallStep = usUninstall then begin
    CheckRegistration;
    // 先锁住删除阶段，再撤掉临时标记。引擎需要自行删掉空目录。
    Current := FolderHandle(AppFolder, 0, FolderClaim);
    try
      CloseFile(FolderClaim);
      FolderClaim := 0;
      FolderClaim := FolderHandle(AppFolder, 2, Current);
    finally CloseFile(Current); end;
    CloseFile(FolderMarker);
    FolderMarker := 0;
    CheckProgramStopped;
  end;
  if (CurUninstallStep = usPostUninstall) and (FolderClaim <> 0) then begin
    CloseFile(FolderClaim);
    FolderClaim := 0;
  end;
  if (CurUninstallStep = usPostUninstall) and CleanupConfirmed and not UninstallSilent then begin
    // usPost 本身不表示成功；根目录、登记及引擎无需重启必须同时确认。
    if CleanupNoRestart and not DirExists(AppFolder) and not FileExists(AppFolder) and
      (UninstallRegistration(Ord(IsAdminInstallMode), UninstallKey) = 0) then begin
      CleanupStatus := NativeCleanup(CleanupDeletedCount, CleanupDeletedMask, CleanupRetainedMask, CleanupError) + 1;
      CleanupReportFailure;
    end else if not CleanupNoRestart then
      MsgBox(CustomMessage('CleanupRestartResult'), mbInformation, MB_OK)
    else MsgBox(CustomMessage('CleanupRetainedResult'), mbInformation, MB_OK);
  end;
end;

procedure DeinitializeUninstall;
begin
  ReleaseWrite;
  UnloadDLL(ExpandConstant('{tmp}\cangoo_inno_support.dll'));
end;
