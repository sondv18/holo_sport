; SPDX-License-Identifier: GPL-3.0-or-later
; Bộ cài HOLO Sport - cài theo người dùng (không cần quyền Administrator)
; Build: makensis /DVERSION=0.1.12 /DSRCDIR=..\release\SportHoloAI /DOUTFILE=..\release\SportHoloAI-0.1.12-Setup.exe SportHoloAI.nsi
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma

!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef SRCDIR
  !define SRCDIR "..\release\SportHoloAI"
!endif
!ifndef OUTFILE
  !define OUTFILE "..\release\SportHoloAI-${VERSION}-Setup.exe"
!endif
!define APPNAME "HOLO Sport"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\SportHoloAI"

Name "${APPNAME} ${VERSION}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\SportHoloAI"
InstallDirRegKey HKCU "Software\SportHoloAI" "InstallDir"
BrandingText "${APPNAME} ${VERSION} - GPL-3.0-or-later"

!include "MUI2.nsh"
!include "LogicLib.nsh"
!define MUI_ICON "..\launcher\assets\app.ico"
!define MUI_UNICON "..\launcher\assets\app.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\SportHoloAI.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Mở HOLO Sport"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${SRCDIR}\LICENSE.txt"
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE CheckInstDir
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Vietnamese"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "LegalCopyright" "GPL-3.0-or-later"
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "FileDescription" "Bo cai ${APPNAME}"

; Nhận biết ứng dụng đang chạy bằng khóa của chính nó, không dựa vào tiêu đề cửa sổ
; (trang web đang mở có thể trùng tên, còn ứng dụng thu xuống khay thì không có cửa sổ)
!macro WaitAppClosed
  ${Do}
    System::Call 'kernel32::OpenMutexW(i 0x100000, i 0, w "Local\SportHoloAI_Launcher") p .r0'
    ${If} $0 P= 0
      ${ExitDo}
    ${EndIf}
    System::Call 'kernel32::CloseHandle(p r0)'
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "HOLO Sport đang chạy.$\n$\nBấm chuột phải biểu tượng HOLO Sport cạnh đồng hồ Windows, chọn Thoát, rồi bấm Thử lại (Retry)." /SD IDCANCEL IDRETRY +2
    Abort
  ${Loop}
!macroend

Function .onInit
  !insertmacro WaitAppClosed
FunctionEnd

Function un.onInit
  !insertmacro WaitAppClosed
FunctionEnd

; Thư mục cài đặt và gỡ cài đặt sẽ xóa (runtime, server, web) phải là của ứng dụng: chưa có bản cài cũ mà đã có
; thư mục trùng tên thì đó là dữ liệu của người dùng, không cài vào đây
Function CheckInstDir
  ${IfNot} ${FileExists} "$INSTDIR\SportHoloAI.exe"
    ${If} ${FileExists} "$INSTDIR\runtime\*.*"
    ${OrIf} ${FileExists} "$INSTDIR\server\*.*"
    ${OrIf} ${FileExists} "$INSTDIR\web\*.*"
      MessageBox MB_OK|MB_ICONSTOP "Thư mục $INSTDIR đang có sẵn thư mục con trùng tên với HOLO Sport (runtime, server, web).$\n$\nHãy chọn một thư mục khác để không ảnh hưởng dữ liệu của bạn." /SD IDOK
      Abort
    ${EndIf}
  ${EndIf}
FunctionEnd

Section "Install"
  ; Kiểm tra lại ở đây vì cài im lặng (/S) không qua trang chọn thư mục
  Call CheckInstDir
  SetOutPath "$INSTDIR"
  ; Xóa bản cũ (chỉ thư mục chương trình; dữ liệu ở %LOCALAPPDATA%\SportHoloAI\data được giữ nguyên)
  RMDir /r "$INSTDIR\web"
  RMDir /r "$INSTDIR\server"
  RMDir /r "$INSTDIR\runtime"
  File /r "${SRCDIR}\*.*"
  WriteRegStr HKCU "Software\SportHoloAI" "InstallDir" "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk" "$INSTDIR\SportHoloAI.exe"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\Gỡ cài đặt.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\SportHoloAI.exe"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "HOLO Sport contributors"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\SportHoloAI.exe"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  ; Chỉ xóa đúng những gì bộ cài đã tạo (khớp scripts/package.mjs): người dùng có thể đã chọn một thư mục đang có dữ liệu khác
  Delete "$INSTDIR\SportHoloAI.exe"
  Delete "$INSTDIR\LICENSE.txt"
  Delete "$INSTDIR\MIEN-TRU-TRACH-NHIEM.md"
  Delete "$INSTDIR\DIEU-KHOAN-BO-SUNG.md"
  Delete "$INSTDIR\SECURITY.md"
  Delete "$INSTDIR\THIRD_PARTY_LICENSES.txt"
  Delete "$INSTDIR\HUONG-DAN-NHANH.txt"
  Delete "$INSTDIR\VERSION.txt"
  RMDir /r "$INSTDIR\runtime"
  RMDir /r "$INSTDIR\server"
  RMDir /r "$INSTDIR\web"
  Delete "$INSTDIR\Uninstall.exe"
  ; Không dùng /r: chỉ xóa khi thư mục đã trống
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "Software\SportHoloAI"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Xóa luôn DỮ LIỆU (sân, lượt đặt, hội viên, hóa đơn) và các bản sao lưu trong $LOCALAPPDATA\SportHoloAI ?$\n$\nChọn Không để giữ lại (khuyến nghị nếu bạn sẽ cài lại)." IDNO keep
    RMDir /r "$LOCALAPPDATA\SportHoloAI"
  keep:
SectionEnd
