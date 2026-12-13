[Setup]
AppId={{C9A4E8F2-5B31-4D7A-9F22-1000AXEPIZZA}
AppName=PIXENOVA POS
AppVersion=0.1.0
AppPublisher=1000 AXE PIZZA
DefaultDirName={autopf}\PIXENOVA POS
DefaultGroupName=PIXENOVA POS
AllowNoIcons=yes
OutputDir=dist-app
OutputBaseFilename=PIXENOVA-POS-Setup-0.1.0
Compression=lzma
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "dist-app\win-unpacked\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\PIXENOVA POS"; Filename: "{app}\PIXENOVA POS.exe"
Name: "{autodesktop}\PIXENOVA POS"; Filename: "{app}\PIXENOVA POS.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\PIXENOVA POS.exe"; Description: "{cm:LaunchProgram,PIXENOVA POS}"; Flags: nowait postinstall skipifsilent
