; Hari installer hooks (NSIS), used by release builds through tauri.hari.conf.json.
; They add Explorer's "Share with Hari" entry and a Send to shortcut on install,
; and remove both on uninstall.

!define HARI_SHARE_KEY "Software\Classes\*\shell\ShareWithHari"

!macro NSIS_HOOK_POSTINSTALL
  ; Fork (Hari, L-303): Explorer's "Share with Hari" (right-click; on Windows 11
  ; under Show more options) and Send to > Hari. Each runs Hari with --share;
  ; the running app sends without showing itself.
  WriteRegStr HKCU "${HARI_SHARE_KEY}" "" "Share with Hari"
  WriteRegStr HKCU "${HARI_SHARE_KEY}" "Icon" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "${HARI_SHARE_KEY}" "MultiSelectModel" "Player"
  WriteRegStr HKCU "${HARI_SHARE_KEY}\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" --share "%1"'
  CreateShortcut "$SENDTO\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe" "--share"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; Fork (Hari, L-303): the Share with Hari and Send to entries go with the app.
  DeleteRegKey HKCU "${HARI_SHARE_KEY}"
  Delete "$SENDTO\${PRODUCTNAME}.lnk"
!macroend
