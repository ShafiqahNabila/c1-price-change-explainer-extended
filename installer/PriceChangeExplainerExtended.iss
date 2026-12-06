; Inno Setup script: PriceChangeExplainerExtended-Setup-<version>.exe
; Built by .github/workflows/release.yml on a Windows runner from installer\build (node.exe + .output + sample_data).
#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

[Setup]
AppId={{9C1D9A44-2E7B-4F43-9D1A-6B0E8B7F2C31}
AppName=Price Change Explainer Extended
AppVersion={#AppVersion}
AppPublisher=Shafiqah Nabila (capstone project)
DefaultDirName={autopf}\PriceChangeExplainerExtended
DefaultGroupName=Price Change Explainer Extended
OutputDir=Output
OutputBaseFilename=PriceChangeExplainerExtended-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
LicenseFile=..\LICENSE
WizardStyle=modern

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"

[Files]
Source: "build\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{group}\Price Change Explainer Extended"; Filename: "{app}\node.exe"; Parameters: """{app}\launcher.mjs"""; WorkingDir: "{app}"
Name: "{group}\Uninstall Price Change Explainer Extended"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Price Change Explainer Extended"; Filename: "{app}\node.exe"; Parameters: """{app}\launcher.mjs"""; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\node.exe"; Parameters: """{app}\launcher.mjs"""; WorkingDir: "{app}"; Description: "Start it now"; Flags: nowait postinstall skipifsilent

[Code]
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var DataDir: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    DataDir := ExpandConstant('{userappdata}\PriceChangeExplainerExtended');
    if DirExists(DataDir) then
      if MsgBox('Also remove my data (database, settings and saved key)?', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
        DelTree(DataDir, True, True, True);
  end;
end;
