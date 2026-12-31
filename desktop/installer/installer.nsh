; Lets the phone reach the app, from the local network only.
!macro customInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Fichier Clients"'
  Pop $0
  nsExec::Exec 'netsh advfirewall firewall add rule name="Fichier Clients" dir=in action=allow program="$INSTDIR\${APP_EXECUTABLE_FILENAME}" remoteip=localsubnet profile=any'
  Pop $0
!macroend

!macro customUnInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Fichier Clients"'
  Pop $0
!macroend

; Closing the window only hides the app in the tray, so the installer stops it itself.
; Safe at any time: every change is already on disk. The standard check left it running.
!macro customCheckAppRunning
  nsExec::Exec 'taskkill /F /T /IM "${APP_EXECUTABLE_FILENAME}"'
  Pop $R0
  ${if} $R0 == 0
    ; Windows needs a moment to release the files.
    Sleep 1500
  ${endIf}
!macroend
