# Build an internal Android demo without changing the developer's native project.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
# Keep generated Ninja object paths below the Windows path limit.
$stage = Join-Path $env:SystemDrive.Replace(':',':\') ('mx' + [guid]::NewGuid().ToString('N').Substring(0, 6))
$output = Join-Path $root 'output'
New-Item -ItemType Directory -Path $stage, $output -Force | Out-Null
foreach ($file in @('app.json','package.json','package-lock.json','App.tsx','index.ts','tsconfig.json','babel.config.js','src')) {
    Copy-Item -LiteralPath (Join-Path $root "mobile/$file") -Destination $stage -Recurse
}
Push-Location $stage
try {
    $env:EXPO_PUBLIC_API_URL = 'http://127.0.0.1:8000'
    $env:CI = '1'
    $env:EXPO_NO_TELEMETRY = '1'
    $env:EXPO_NO_DOTENV = '1'
    $utf8 = [Text.UTF8Encoding]::new($false)
    $config = Get-Content -Raw -Encoding UTF8 app.json | ConvertFrom-Json
    $config.expo.name = 'Memorix Demo'
    $config.expo.android.package = 'com.supcom.memorix.demo'
    [IO.File]::WriteAllText((Join-Path $stage 'app.json'), ($config | ConvertTo-Json -Depth 32), $utf8)
    npm.cmd ci --no-audit --no-fund --loglevel=error
    if ($LASTEXITCODE) { throw 'npm ci failed' }
    .\node_modules\.bin\expo.cmd prebuild --platform android --no-install
    if ($LASTEXITCODE) { throw 'Expo prebuild failed' }

    # Permit HTTP only over the USB loopback tunnel.
    $manifest = Join-Path $stage 'android/app/src/main/AndroidManifest.xml'
    $xml = [xml](Get-Content -Raw $manifest)
    $ns = 'http://schemas.android.com/apk/res/android'
    $app = $xml.manifest.application
    $null = $app.SetAttribute('allowBackup', $ns, 'false')
    $null = $app.SetAttribute('networkSecurityConfig', $ns, '@xml/demo_network')
    $xml.Save($manifest)
    $network = Join-Path $stage 'android/app/src/main/res/xml/demo_network.xml'
    New-Item -ItemType Directory -Force -Path (Split-Path $network) | Out-Null
    [IO.File]::WriteAllText($network, @"
<network-security-config>
  <base-config cleartextTrafficPermitted="false"/>
  <domain-config cleartextTrafficPermitted="true"><domain includeSubdomains="false">127.0.0.1</domain></domain-config>
</network-security-config>
"@, $utf8)
    $gradle = Join-Path $stage 'android/app/build.gradle'
    Add-Content -LiteralPath $gradle -Value 'android.defaultConfig.externalNativeBuild.cmake.arguments "-DCMAKE_OBJECT_PATH_MAX=235"'
    $env:NODE_ENV = 'production'
    Set-Location android
    .\gradlew.bat :app:assembleRelease '-PreactNativeArchitectures=arm64-v8a,x86_64' --max-workers=3 --console=plain
    if ($LASTEXITCODE) { throw 'Gradle failed' }
    Copy-Item -LiteralPath 'app/build/outputs/apk/release/app-release.apk' -Destination (Join-Path $output 'Memorix-Demo.apk')
} finally {
    Pop-Location
    Write-Host "Build workspace $stage"
}
