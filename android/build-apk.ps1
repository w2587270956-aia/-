[CmdletBinding()]
param(
    [string]$JdkPath = $env:JAVA_HOME,
    [string]$SdkPath = $env:ANDROID_SDK_ROOT,
    [string]$VersionName = "1.3.0",
    [int]$VersionCode = 9
)

$ErrorActionPreference = "Stop"

if (-not $SdkPath) { $SdkPath = $env:ANDROID_HOME }
if (-not $JdkPath) { throw "JAVA_HOME is not set. Pass -JdkPath pointing to a JDK 17 folder." }
if (-not $SdkPath) { throw "ANDROID_SDK_ROOT is not set. Pass -SdkPath pointing to an Android SDK folder." }

$jdk = (Resolve-Path -LiteralPath $JdkPath).Path
$sdk = (Resolve-Path -LiteralPath $SdkPath).Path

$java = Join-Path $jdk "bin\java.exe"
$javac = Join-Path $jdk "bin\javac.exe"
$keytool = Join-Path $jdk "bin\keytool.exe"
$buildTools = Join-Path $sdk "build-tools\34.0.0"
$androidJar = Join-Path $sdk "platforms\android-34\android.jar"
$aapt2 = Join-Path $buildTools "aapt2.exe"
$zipalign = Join-Path $buildTools "zipalign.exe"
$d8Jar = Join-Path $buildTools "lib\d8.jar"
$apksignerJar = Join-Path $buildTools "lib\apksigner.jar"

foreach ($tool in @($java, $javac, $keytool, $androidJar, $aapt2, $zipalign, $d8Jar, $apksignerJar)) {
    if (-not (Test-Path -LiteralPath $tool)) {
        throw "Required build tool not found: $tool"
    }
}

function Invoke-Native {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [Parameter(Mandatory = $true)][string[]]$Arguments
    )
    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Command failed with exit code $LASTEXITCODE : $FilePath"
    }
}

$androidDir = $PSScriptRoot
$projectRoot = Split-Path -Parent $androidDir
$buildDir = Join-Path $androidDir ".build"
$distDir = Join-Path $projectRoot "dist"
$assetsDir = Join-Path $buildDir "assets"
$wwwDir = Join-Path $assetsDir "www"

if (Test-Path -LiteralPath $buildDir) {
    Remove-Item -LiteralPath $buildDir -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $wwwDir, (Join-Path $buildDir "gen"), (Join-Path $buildDir "classes"), (Join-Path $buildDir "dex"), $distDir | Out-Null

# Bundle the latest web app files so the APK always matches the repository root.
Copy-Item -LiteralPath (Join-Path $projectRoot "index.html") -Destination (Join-Path $wwwDir "index.html")
Copy-Item -LiteralPath (Join-Path $projectRoot "about.html") -Destination (Join-Path $wwwDir "about.html")
Copy-Item -LiteralPath (Join-Path $projectRoot "css") -Destination (Join-Path $wwwDir "css") -Recurse
Copy-Item -LiteralPath (Join-Path $projectRoot "js") -Destination (Join-Path $wwwDir "js") -Recurse
# Bundle README.md (ASCII filename) so the "view README" link on about.html works inside the APK.
# Other Markdown files with non-ASCII names are intentionally skipped: aapt2 on Windows cannot
# reliably package such asset paths.
Copy-Item -LiteralPath (Join-Path $projectRoot "README.md") -Destination (Join-Path $wwwDir "README.md")

Push-Location $androidDir
try {
    Write-Host "[1/8] Compiling Android resources..."
    Invoke-Native $aapt2 @("compile", "--dir", "res", "-o", ".build\compiled-res.zip")

    Write-Host "[2/8] Linking manifest, resources and bundled web assets..."
    Invoke-Native $aapt2 @(
        "link",
        "-o", ".build\base-unsigned.apk",
        "-I", $androidJar,
        "--manifest", "AndroidManifest.xml",
        "-A", ".build\assets",
        "--java", ".build\gen",
        "--min-sdk-version", "24",
        "--target-sdk-version", "34",
        "--version-code", [string]$VersionCode,
        "--version-name", $VersionName,
        "--auto-add-overlay",
        ".build\compiled-res.zip"
    )

    Write-Host "[3/8] Fixing ZIP asset paths for Android AssetManager (aapt2 Windows quirk)..."
    $pythonCmd = Get-Command python -ErrorAction SilentlyContinue
    if (-not $pythonCmd) { throw "Python 3 is required by this build step (fixing APK asset paths after aapt2 on Windows)." }
    Invoke-Native $pythonCmd.Source @("tools\fix_apk_asset_paths.py", ".build\base-unsigned.apk")

    Write-Host "[4/8] Compiling Java sources..."
    $javaSources = @(Get-ChildItem -LiteralPath "src\com\renmai\shouji" -Filter "*.java" | Sort-Object Name | ForEach-Object {
        "src\com\renmai\shouji\" + $_.Name
    })
    if ($javaSources.Count -eq 0) { throw "No Java source files found under src\com\renmai\shouji." }
    $javacArgs = @(
        "-encoding", "UTF-8",
        "-source", "8",
        "-target", "8",
        "-Xlint:-options",
        "-bootclasspath", $androidJar,
        "-classpath", $androidJar,
        "-d", ".build\classes",
        ".build\gen\com\renmai\shouji\R.java"
    ) + $javaSources
    Invoke-Native $javac $javacArgs

    Write-Host "[5/8] Converting bytecode to DEX..."
    $classFiles = @(Get-ChildItem -LiteralPath ".build\classes" -Recurse -Filter "*.class" | ForEach-Object { $_.FullName })
    if ($classFiles.Count -eq 0) { throw "No compiled class files were produced." }
    $d8Args = @(
        "-cp", $d8Jar,
        "com.android.tools.r8.D8",
        "--release",
        "--lib", $androidJar,
        "--min-api", "24",
        "--output", ".build\dex"
    ) + $classFiles
    Invoke-Native $java $d8Args
    if (-not (Test-Path -LiteralPath ".build\dex\classes.dex")) { throw "D8 did not produce classes.dex." }

    Write-Host "[6/8] Adding classes.dex to APK and aligning..."
    Copy-Item -LiteralPath ".build\base-unsigned.apk" -Destination ".build\unaligned.apk" -Force
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    Add-Type -AssemblyName System.IO.Compression
    $zipPath = Join-Path $androidDir ".build\unaligned.apk"
    $dexPath = Join-Path $androidDir ".build\dex\classes.dex"
    $zip = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Update)
    try {
        [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $zip, $dexPath, "classes.dex", [System.IO.Compression.CompressionLevel]::Optimal)
    } finally {
        $zip.Dispose()
    }
    Invoke-Native $zipalign @("-f", "-p", "4", ".build\unaligned.apk", ".build\aligned.apk")

    Write-Host "[7/8] Signing APK (local self-signed key)..."
    $keystoreDir = Join-Path $androidDir "keystore"
    New-Item -ItemType Directory -Force -Path $keystoreDir | Out-Null
    $keystore = Join-Path $keystoreDir "renmai-local.keystore"
    $storePass = $env:RENMAI_KEYSTORE_PASS
    if (-not $storePass) { $storePass = "renmai-local-signing" }

    if (-not (Test-Path -LiteralPath $keystore)) {
        Write-Host "      Generating a new local keystore: $keystore"
        Invoke-Native $keytool @(
            "-genkeypair", "-v",
            "-keystore", $keystore,
            "-storepass", $storePass,
            "-keypass", $storePass,
            "-alias", "renmai",
            "-keyalg", "RSA",
            "-keysize", "2048",
            "-validity", "10000",
            "-dname", "CN=Renmai Shouji, OU=Local Build, O=Renmai, L=Local, ST=Local, C=CN",
            "-noprompt"
        )
    }

    $outApk = Join-Path $distDir ("renmai-zhushou-v" + $VersionName + ".apk")
    Invoke-Native $java @(
        "-jar", $apksignerJar,
        "sign",
        "--ks", $keystore,
        "--ks-key-alias", "renmai",
        "--ks-pass", ("pass:" + $storePass),
        "--key-pass", ("pass:" + $storePass),
        "--v4-signing-enabled", "false",
        "--out", $outApk,
        ".build\aligned.apk"
    )

    Write-Host "[8/8] Verifying signature..."
    Invoke-Native $java @("-jar", $apksignerJar, "verify", "--verbose", "--print-certs", $outApk)

    $info = Get-Item -LiteralPath $outApk
    $hash = (Get-FileHash -LiteralPath $outApk -Algorithm SHA256).Hash.ToLowerInvariant()
    Write-Host ""
    Write-Host "APK built successfully:"
    Write-Host ("  File    : {0}" -f $info.FullName)
    Write-Host ("  Size    : {0:N0} bytes" -f $info.Length)
    Write-Host ("  SHA-256 : {0}" -f $hash)
    Write-Host "Keep the keystore safe: future APK updates must be signed with the same key to install over this version."
} finally {
    Pop-Location
}
