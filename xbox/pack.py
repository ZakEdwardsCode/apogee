"""Builds Apogee.msix for the Xbox on Linux. Usage: python3 pack.py <built exe> <webview2 nuget folder> <key folder> <out.appx> <built game folder>
Needs MAKEMSIX (path to makemsix) and SIGNER (path to osslsigncode 2.16 or newer)."""
import json, os, re, shutil, struct, subprocess, sys, zipfile
from PIL import Image
exe, wv2, keys, out, game = sys.argv[1:6]; here = os.path.dirname(os.path.abspath(__file__)); stage = out + '.stage'
shutil.rmtree(stage, ignore_errors=True); os.makedirs(stage + '/Assets')
b = bytearray(open(exe, 'rb').read()); pe = struct.unpack_from('<I', b, 60)[0]; at = pe + 24 + 70
struct.pack_into('<H', b, at, struct.unpack_from('<H', b, at)[0] | 0x1000)  # runs in an app container
open(stage + '/apogee.exe', 'wb').write(b)
shutil.copy(f'{wv2}/runtimes/win-x64/native_uap/Microsoft.Web.WebView2.Core.dll', stage); shutil.copy(f'{wv2}/LICENSE.txt', stage + '/WebView2-LICENSE.txt'); shutil.copy(f'{wv2}/lib/Microsoft.Web.WebView2.Core.winmd', stage)
# Things that make the Xbox install an app but refuse to open it (0x80070002)
sub = struct.unpack_from('<HH', b, pe + 72); assert (6, 2) <= sub <= (10, 0), f'asks for system version {sub}, the Xbox is 10.0'
assert struct.unpack_from('<H', b, pe + 94)[0] & 0x1000, 'not marked as an app'
asks = {l.split()[0].lower() for l in subprocess.run([sys.executable, here + '/imports/list.py', stage + '/apogee.exe'], capture_output=True, text=True, check=True).stdout.splitlines()}
bad = asks - set(open(here + '/imports/seen-on-console.txt').read().split())  # version 1.0.0.4 asked for these and started on a Series S
assert not bad, f'not seen working on the Xbox: {bad}'
# the game's big files travel in the app
files = json.load(open(game + '/assets/files.json')); assert len(files) > 200
for f in files: os.makedirs(os.path.dirname(stage + '/game' + f), exist_ok=True); shutil.copy(game + f, stage + '/game' + f)
shutil.copy(game + '/assets/files.json', stage + '/game/files.json')
icon = Image.open(here + '/../public/icons/icon-512.png').convert('RGBA')
for n, w, h in [('StoreLogo', 50, 50), ('Square150', 150, 150), ('Square44', 44, 44), ('Square71', 71, 71), ('Square310', 310, 310), ('Wide310', 310, 150), ('Splash', 620, 300)]:
    s = min(w, h); im = Image.new('RGBA', (w, h), (142, 197, 255, 255)); i = icon.resize((s, s), Image.LANCZOS); im.paste(i, ((w - s) // 2, (h - s) // 2), i); im.save(f'{stage}/Assets/{n}.png')
src = open(here + '/src/wv2.rs').read()
names = sorted(set(re.findall(r'const NAME: &\'static str =\s*"(Microsoft\.Web\.WebView2\.Core\.CoreWebView2[A-Za-z0-9]*)"', src)) | set(re.findall(r'const NAME: &\'static str = "(Microsoft\.Web\.WebView2\.Core\.CoreWebView2[A-Za-z0-9]*)"', src)))
made = [n for n in names if re.search(r'(Environment|EnvironmentOptions|ControllerWindowReference|CustomSchemeRegistration|CompositionController|PointerInfo|PhysicalKeyStatus)$', n)]
assert any(n.endswith('.CoreWebView2Environment') for n in made), names[:5]
m = open(here + '/AppxManifest.xml').read().replace('@@CLASSES@@', '\n'.join(f'        <ActivatableClass ActivatableClassId="{n}" ThreadingModel="both" />' for n in made)); open(stage + '/AppxManifest.xml', 'w').write(m)
# The Xbox refuses packages with old style zip records (0x8007000B), so Microsoft's own packer (github.com/microsoft/msix-packaging) writes the file.
raw = out + '.unsigned'
if os.path.exists(raw): os.remove(raw)
subprocess.run([os.environ['MAKEMSIX'], 'pack', '-d', stage, '-p', raw], check=True)
os.makedirs(keys, exist_ok=True)
if not os.path.exists(keys + '/key.pem'):
    subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '3650', '-subj', '/CN=Apogee', '-keyout', keys + '/key.pem', '-out', keys + '/cert.pem', '-addext', 'basicConstraints=critical,CA:FALSE', '-addext', 'keyUsage=critical,digitalSignature', '-addext', 'extendedKeyUsage=codeSigning'], check=True, capture_output=True)
if os.path.exists(out): os.remove(out)
r = subprocess.run([os.environ['SIGNER'], 'sign', '-h', 'sha256', '-certs', keys + '/cert.pem', '-key', keys + '/key.pem', '-in', raw, '-out', out], capture_output=True, text=True); print(r.stdout, r.stderr); shutil.rmtree(stage); os.remove(raw)
with zipfile.ZipFile(out) as z:
    assert z.testzip() is None, 'a file inside is damaged'
    t = z.read('[Content_Types].xml').decode(); assert 'AppxSignature.p7x' in t and t.endswith('</Types>'), t
    assert open(out, 'rb').read()[-42:-38] == b'PK\6\7', 'old style zip records'
    assert sum(n.startswith('game/') for n in z.namelist()) == len(files) + 1, 'game files missing'
    print('package is whole:', len(z.namelist()), 'files')
