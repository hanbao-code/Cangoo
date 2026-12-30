// SPDX-License-Identifier: MIT
#pragma once
#include <windows.h>

extern "C" {
__declspec(dllexport) int WINAPI CangooInnoValidateFolder(const wchar_t* path, const wchar_t* installed, BOOL machine);
__declspec(dllexport) int WINAPI CangooInnoLegacyMsiState();
__declspec(dllexport) DWORD WINAPI CangooInnoClaim(LPCWSTR name, BOOL machine, HANDLE* claim);
__declspec(dllexport) HANDLE WINAPI CangooInnoLegacyFence(LPCWSTR name, BOOL machine);
__declspec(dllexport) LONGLONG WINAPI CangooInnoRegistration(BOOL machine, LPCWSTR subkey);
__declspec(dllexport) DWORD WINAPI CangooInnoFolderHandle(LPCWSTR path, DWORD mode, HANDLE original, HANDLE* folder);
__declspec(dllexport) DWORD WINAPI CangooInnoMarker(LPCWSTR path, HANDLE* marker);
__declspec(dllexport) int WINAPI CangooInnoPersonalMode(LPCWSTR installed);
__declspec(dllexport) BOOL WINAPI CangooInnoUpdateTaskbar(HWND window, const wchar_t* app_id);
__declspec(dllexport) void WINAPI CangooInnoServiceUpdate(HWND window, HWND cancel);
__declspec(dllexport) BOOL WINAPI CangooInnoCleanupIdentity();
__declspec(dllexport) int WINAPI CangooInnoCleanup(DWORD* deleted_count, DWORD* deleted_mask,
                                                 DWORD* retained_mask, DWORD* error);
}
