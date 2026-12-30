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
