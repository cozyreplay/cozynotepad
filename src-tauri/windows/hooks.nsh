; Offers CozyNotepad in "Open with", in the right-click menu and in Windows' Default
; apps settings. Tauri's own fileAssociations would instead make it the default for
; every type at once, taking them from the programs that have them now.
; file-types.wxs does the same for the .msi.

; MAINBINARYNAME is only defined after this file is included, so use it in macros only.
!define COZY_PROGID "CozyNotepad.Document"
!define COZY_CAPABILITIES "Software\CozyNotepad\Capabilities"

!macro COZY_ADD EXT
  WriteRegStr SHELL_CONTEXT "Software\Classes\.${EXT}\OpenWithProgids" "${COZY_PROGID}" ""
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".${EXT}" ""
  WriteRegStr SHELL_CONTEXT "${COZY_CAPABILITIES}\FileAssociations" ".${EXT}" "${COZY_PROGID}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\SystemFileAssociations\.${EXT}\shell\CozyNotepad" "" "Open with CozyNotepad"
  WriteRegStr SHELL_CONTEXT "Software\Classes\SystemFileAssociations\.${EXT}\shell\CozyNotepad" "Icon" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\SystemFileAssociations\.${EXT}\shell\CozyNotepad\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
!macroend

!macro COZY_REMOVE EXT
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}\OpenWithProgids" "${COZY_PROGID}"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\SystemFileAssociations\.${EXT}\shell\CozyNotepad"
!macroend

!macro COZY_EACH_TYPE ACTION
  !insertmacro ${ACTION} "txt"
  !insertmacro ${ACTION} "text"
  !insertmacro ${ACTION} "md"
  !insertmacro ${ACTION} "markdown"
  !insertmacro ${ACTION} "log"
  !insertmacro ${ACTION} "csv"
  !insertmacro ${ACTION} "tsv"
  !insertmacro ${ACTION} "json"
  !insertmacro ${ACTION} "xml"
  !insertmacro ${ACTION} "yaml"
  !insertmacro ${ACTION} "yml"
  !insertmacro ${ACTION} "toml"
  !insertmacro ${ACTION} "ini"
  !insertmacro ${ACTION} "cfg"
  !insertmacro ${ACTION} "conf"
  !insertmacro ${ACTION} "odt"
  !insertmacro ${ACTION} "docx"
!macroend

; Tells Explorer that the associations changed (SHCNE_ASSOCCHANGED, SHCNF_FLUSH).
!macro COZY_REFRESH
  System::Call "shell32::SHChangeNotify(i, i, p, p) (0x08000000, 0x1000, 0, 0)"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHELL_CONTEXT "Software\Classes\${COZY_PROGID}" "" "CozyNotepad document"
  WriteRegStr SHELL_CONTEXT "Software\Classes\${COZY_PROGID}\DefaultIcon" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\${COZY_PROGID}\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "CozyNotepad"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  WriteRegStr SHELL_CONTEXT "${COZY_CAPABILITIES}" "ApplicationName" "CozyNotepad"
  WriteRegStr SHELL_CONTEXT "${COZY_CAPABILITIES}" "ApplicationDescription" "A small, warm notepad"
  WriteRegStr SHELL_CONTEXT "Software\RegisteredApplications" "CozyNotepad" "${COZY_CAPABILITIES}"
  !insertmacro COZY_EACH_TYPE COZY_ADD
  !insertmacro COZY_REFRESH
!macroend

; Before rather than after, as uninstalling may switch SHELL_CONTEXT to the current user.
!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro COZY_EACH_TYPE COZY_REMOVE
  DeleteRegValue SHELL_CONTEXT "Software\RegisteredApplications" "CozyNotepad"
  DeleteRegKey SHELL_CONTEXT "${COZY_CAPABILITIES}"
  DeleteRegKey /ifempty SHELL_CONTEXT "Software\CozyNotepad"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\${COZY_PROGID}"
  !insertmacro COZY_REFRESH
!macroend
