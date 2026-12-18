#!/usr/bin/env python3
"""Build a local APK with Android SDK tools, JDK 17 and Python 3.9+ (no Gradle or network)."""
import json
import os
from pathlib import Path
import platform
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as xml
import zipfile

HERE = Path(__file__).resolve().parent
MAIN = HERE / "app/src/main"
WEB = HERE.parent / "web"
OUT = HERE.parent / "build/android"
NAMESPACE = "org.openfitness.community.android"
WINDOWS = os.name == "nt"
ENV = os.environ


def run(*args):
    subprocess.run([str(a) for a in args], check=True)


def tools():
    home = Path.home()
    default = {"Darwin": home / "Library/Android/sdk", "Windows": home / "AppData/Local/Android/Sdk"}
    sdk = Path(ENV.get("ANDROID_HOME") or ENV.get("ANDROID_SDK_ROOT")
               or default.get(platform.system(), home / "Android/Sdk")).expanduser()
    bt = sdk / "build-tools" / ENV.get("OF_BUILD_TOOLS", "35.0.0")
    jar = sdk / "platforms/android-35/android.jar"
    if not bt.is_dir() or not jar.is_file():
        sys.exit(f"Check ANDROID_HOME. Requires {bt} and {jar}")

    if not ENV.get("JAVA_HOME") and platform.system() == "Darwin":
        for path in ["/opt/homebrew/opt/openjdk@17", "/usr/local/opt/openjdk@17",
                     "/Applications/Android Studio.app/Contents/jbr/Contents/Home"]:
            if (Path(path) / "bin/javac").exists():
                ENV["JAVA_HOME"] = path
                break
    if ENV.get("JAVA_HOME"):
        ENV["PATH"] = str(Path(ENV["JAVA_HOME"]) / "bin") + os.pathsep + ENV["PATH"]
    for tool in ["javac", "jar", "keytool"]:
        if not shutil.which(tool):
            sys.exit("Set JAVA_HOME to a JDK 17 installation including javac, jar and keytool.")

    def command(name):
        ext = ".bat" if name in ("d8", "apksigner") else ".exe"
        return bt / (name + ext if WINDOWS else name)
    return command, jar


def signing(package):
    keys = ("OF_KEYSTORE", "OF_KEY_ALIAS", "OF_STORE_PASS_FILE", "OF_KEY_PASS_FILE")
    if any(k in ENV for k in keys):
        if not all(ENV.get(k) for k in keys[:3]):
            sys.exit("Incomplete signing configuration. See android/README.md.")
        return (ENV["OF_KEYSTORE"], ENV["OF_KEY_ALIAS"], ENV["OF_STORE_PASS_FILE"],
                ENV.get("OF_KEY_PASS_FILE", ENV["OF_STORE_PASS_FILE"]))

    base = Path(ENV.get("OF_DEBUG_KEY_DIR", Path.home() / ".openfitness/debug")).expanduser()
    folder = base / package
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    store, password = folder / "local.p12", folder / "local.pass"
    if not store.exists() and not password.exists():
        fd = os.open(password, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, "w", encoding="ascii") as f:
            f.write(secrets.token_hex(32) + "\n")
        run("keytool", "-genkeypair", "-alias", "local", "-keystore", store,
            "-storetype", "PKCS12", "-storepass:file", password, "-keyalg", "RSA",
            "-keysize", 3072, "-validity", 10000, "-dname", "CN=OpenFitness Local", "-noprompt")
    if not store.is_file() or not password.is_file():
        sys.exit("Local key or password missing. Restore the pair before rebuilding.")
    return store, "local", password, password


def check_assets(apk):
    """Catch skipped files, unexpected assets and stale app builds before signing."""
    expected = {}
    for file in WEB.rglob("*"):
        if not file.is_file() or file.name == ".DS_Store":
            continue
        relative = file.relative_to(WEB).as_posix()
        if not re.fullmatch(r"[A-Za-z0-9_.\-/]+", relative) or ".." in relative:
            sys.exit(f"Unsupported WebView asset path: {relative}")
        if not file.resolve().is_relative_to(WEB.resolve()):
            sys.exit(f"Asset resolves outside web/: {relative}")
        expected["assets/" + relative] = file
    with zipfile.ZipFile(apk) as archive:
        actual = {f for f in archive.namelist() if f.startswith("assets/")}
        if actual != expected.keys():
            sys.exit(f"APK assets differ from web/: {sorted(actual ^ expected.keys())}")
        for name, file in expected.items():
            if file.suffix.lower() in (".p12", ".pass", ".jks", ".keystore", ".key", ".pem", ".env"):
                sys.exit(f"Do not package credentials: {name}")
            if file.read_bytes() != archive.read(name):
                sys.exit(f"Stale APK asset: {name}")
    print(f"Verified {len(expected)} bundled assets against web/")


def build(tmp):
    bt, jar = tools()
    config = json.loads((WEB / "config.json").read_text(encoding="utf-8"))
    package = ENV.get("OF_APP_ID") or config.get("androidId", NAMESPACE)
    label = ENV.get("OF_APP_NAME", config["name"])
    version = ENV.get("OF_VERSION_NAME", config["version"])
    code = int(ENV.get("OF_VERSION_CODE", "3"))
    if not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+", package):
        sys.exit("Invalid OF_APP_ID")
    if not label.strip() or not version.strip() or not (0 < code <= 2100000000):
        sys.exit("Invalid app name, version or version code")
    print(f"Building {package} {version} ({code})", flush=True)

    # The installed app ID can change independently of the stable Java package.
    xml.register_namespace("android", "http://schemas.android.com/apk/res/android")
    manifest = xml.parse(MAIN / "AndroidManifest.xml")
    manifest.getroot().set("package", package)
    manifest.write(tmp / "manifest.xml", encoding="utf-8")
    shutil.copytree(MAIN / "res", tmp / "res")
    resources = xml.Element("resources")
    name = xml.SubElement(resources, "string", name="app_name", formatted="false", translatable="false")
    name.text = '"' + label.replace("\\", "\\\\").replace('"', '\\"') + '"'
    xml.ElementTree(resources).write(tmp / "res/values/branding.xml", encoding="utf-8")
    for directory in ["classes", "generated", "dex"]:
        (tmp / directory).mkdir()

    run(bt("aapt2"), "compile", "--dir", tmp / "res", "-o", tmp / "res.zip")
    app = tmp / "unsigned.apk"
    run(bt("aapt2"), "link", "-I", jar, "-o", app, "--manifest", tmp / "manifest.xml",
        "--custom-package", NAMESPACE, "--java", tmp / "generated",
        "--min-sdk-version", "26", "--target-sdk-version", "35", "--version-code", code,
        "--version-name", version, "-A", WEB, "-0", "webp", "-0", "glb", tmp / "res.zip")
    sources = sorted((tmp / "generated").rglob("*.java")) + sorted((MAIN / "java").rglob("*.java"))
    run("javac", "--release", "8", "-encoding", "UTF-8", "-Xlint:-options", "-classpath",
        jar, "-d", tmp / "classes", *sources)
    run("jar", "cf", tmp / "classes.jar", "-C", tmp / "classes", ".")
    run(bt("d8"), "--lib", jar, "--min-api", "26", "--release", "--output", tmp / "dex",
        tmp / "classes.jar")
    with zipfile.ZipFile(app, "a", compression=zipfile.ZIP_DEFLATED) as apk:
        for dex in sorted((tmp / "dex").glob("*.dex")):
            apk.write(dex, dex.name)
    aligned, signed = tmp / "aligned.apk", tmp / "signed.apk"
    run(bt("zipalign"), "-f", "-P", "16", "4", app, aligned)
    check_assets(aligned)
    store, alias, password, key_password = signing(package)
    key_options = [] if password == key_password else ["--key-pass", "file:" + str(key_password)]
    run(bt("apksigner"), "sign", "--ks", store, "--ks-key-alias", alias,
        "--ks-pass", "file:" + str(password), *key_options,
        "--v4-signing-enabled", "false", "--out", signed, aligned)
    run(bt("apksigner"), "verify", signed)
    run(bt("zipalign"), "-c", "-P", "16", "4", signed)
    target = OUT / "OpenFitness.apk"
    signed.replace(target)
    print(target)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    try:
        with tempfile.TemporaryDirectory(dir=OUT) as tmpdir:
            build(Path(tmpdir))
    except subprocess.CalledProcessError as failure:
        sys.exit(f"{Path(failure.cmd[0]).name} failed ({failure.returncode})")
