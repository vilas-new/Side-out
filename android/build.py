"""Build the standalone pilot APK with JDK 17 and Android SDK 35 tools."""
import argparse
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile
import zipfile
X = '.exe' if os.name == 'nt' else ''

root = Path(__file__).resolve().parents[1]
args = argparse.ArgumentParser()
args.add_argument("--platform", type=Path, required=True, help="SDK android.jar")
args.add_argument("--tools", type=Path, required=True, help="SDK build-tools directory")
args.add_argument("--jdk", type=Path, required=True)
args.add_argument("--bundletool",type=Path,help="Official bundletool JAR for the Play bundle")
cfg = args.parse_args()
jdk = cfg.jdk / "bin"
tools = cfg.tools
platform = cfg.platform
out = root / "dist" / "Sideout-test.apk"
out.parent.mkdir(exist_ok=True)
keys = root / ".local-signing"
keys.mkdir(exist_ok=True)
store = keys / "pilot.p12"
password = keys / "password.txt"
if not store.exists():
    password.write_text(secrets.token_urlsafe(32))
env = dict(os.environ, SIDEOUT_STORE_PASS=password.read_text().strip())
def run(*argv):
    subprocess.run(list(map(str,argv)),check=True,env=env)
if not store.exists():
    run(jdk/("keytool"+X),"-genkeypair","-keystore",store,"-storetype","PKCS12","-storepass:env","SIDEOUT_STORE_PASS","-alias","pilot","-keyalg","RSA","-keysize","3072","-validity","3650","-dname","CN=Sideout Local Pilot")
with tempfile.TemporaryDirectory() as tmp:
    work = Path(tmp)
    drawable = work / "res" / "drawable-nodpi"
    drawable.mkdir(parents=True)
    (work/"res/xml").mkdir()
    shutil.copyfile(root/"android/network_security_config.xml",work/"res/xml/network_security_config.xml")
    shutil.copyfile(root/"public/icon-192.png", drawable/"icon.png")
    unsigned = work/"app.zip"
    run(tools/("aapt"+X),"package","-f","-M",root/"android/AndroidManifest.xml","-S",work/"res","-A",root/"public","-I",platform,"-F",unsigned)
    classes = work/"classes"
    classes.mkdir()
    run(jdk/("javac"+X),"--release","8","-classpath",platform,"-d",classes,root/"android/MainActivity.java")
    run(jdk/("java"+X),"-cp",tools/"lib/d8.jar","com.android.tools.r8.D8","--min-api","26","--lib",platform,"--output",work,*classes.rglob("*.class"))
    with zipfile.ZipFile(unsigned,"a") as apk:
        apk.write(work/"classes.dex","classes.dex")
    aligned = work/"aligned.apk"
    run(tools/("zipalign"+X),"-f","4",unsigned,aligned)
    signer = tools/"lib/apksigner.jar"
    run(jdk/("java"+X),"-jar",signer,"sign","--ks",store,"--ks-pass","env:SIDEOUT_STORE_PASS","--v4-signing-enabled","false","--out",out,aligned)
    run(jdk/("java"+X),"-jar",signer,"verify","--verbose",out)
    run(tools/("aapt"+X),"dump","badging",out)

    if cfg.bundletool:
        resources=work/"resources.zip"
        proto=work/"proto.apk"
        run(tools/("aapt2"+X),"compile","--dir",work/"res","-o",resources)
        run(tools/("aapt2"+X),"link","--proto-format","-o",proto,"-I",platform,"--manifest",root/"android/AndroidManifest.xml","-A",root/"public",resources)
        module=work/"base.zip"
        with zipfile.ZipFile(proto) as source, zipfile.ZipFile(module,"w",zipfile.ZIP_DEFLATED) as dest:
            for name in source.namelist():
                dest.writestr("manifest/AndroidManifest.xml" if name=="AndroidManifest.xml" else name,source.read(name))
            dest.write(work/"classes.dex","dex/classes.dex")
        bundle=root/"dist/Sideout.aab"
        run(jdk/("java"+X),"-jar",cfg.bundletool,"build-bundle","--modules="+str(module),"--output="+str(bundle),"--overwrite")
        run(jdk/("jarsigner"+X),"-keystore",store,"-storepass:env","SIDEOUT_STORE_PASS",bundle,"pilot")
        run(jdk/("java"+X),"-jar",cfg.bundletool,"validate","--bundle="+str(bundle))
