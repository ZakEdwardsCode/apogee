"""Builds Apogee.msix for the Xbox on Linux. Usage: python3 pack.py <built exe> <webview2 nuget folder> <key folder> <out.msix>"""
import base64, hashlib, os, re, shutil, struct, subprocess, sys, zipfile
from PIL import Image
exe, wv2, keys, out = sys.argv[1:5]; here = os.path.dirname(os.path.abspath(__file__)); stage = out + '.stage'
shutil.rmtree(stage, ignore_errors=True); os.makedirs(stage + '/Assets')
b = bytearray(open(exe, 'rb').read()); pe = struct.unpack_from('<I', b, 60)[0]; at = pe + 24 + 70
struct.pack_into('<H', b, at, struct.unpack_from('<H', b, at)[0] | 0x1000)  # runs in an app container
open(stage + '/apogee.exe', 'wb').write(b)
shutil.copy(f'{wv2}/runtimes/win-x64/native_uap/Microsoft.Web.WebView2.Core.dll', stage); shutil.copy(f'{wv2}/LICENSE.txt', stage + '/WebView2-LICENSE.txt'); shutil.copy(f'{wv2}/lib/Microsoft.Web.WebView2.Core.winmd', stage)
icon = Image.open(here + '/../public/icons/icon-512.png').convert('RGBA')
for n, w, h in [('StoreLogo', 50, 50), ('Square150', 150, 150), ('Square44', 44, 44), ('Square71', 71, 71), ('Square310', 310, 310), ('Wide310', 310, 150), ('Splash', 620, 300)]:
    s = min(w, h); im = Image.new('RGBA', (w, h), (142, 197, 255, 255)); i = icon.resize((s, s), Image.LANCZOS); im.paste(i, ((w - s) // 2, (h - s) // 2), i); im.save(f'{stage}/Assets/{n}.png')
src = open(here + '/src/wv2.rs').read()
names = sorted(set(re.findall(r'const NAME: &\'static str =\s*"(Microsoft\.Web\.WebView2\.Core\.CoreWebView2[A-Za-z0-9]*)"', src)) | set(re.findall(r'const NAME: &\'static str = "(Microsoft\.Web\.WebView2\.Core\.CoreWebView2[A-Za-z0-9]*)"', src)))
made = [n for n in names if re.search(r'(Environment|EnvironmentOptions|ControllerWindowReference|CustomSchemeRegistration|CompositionController|PointerInfo|PhysicalKeyStatus)$', n)]
assert any(n.endswith('.CoreWebView2Environment') for n in made), names[:5]
m = open(here + '/AppxManifest.xml').read().replace('@@CLASSES@@', '\n'.join(f'        <ActivatableClass ActivatableClassId="{n}" ThreadingModel="both" />' for n in made)); open(stage + '/AppxManifest.xml', 'w').write(m)
types = {'exe': 'application/x-msdownload', 'dll': 'application/x-msdownload', 'png': 'image/png', 'txt': 'text/plain', 'winmd': 'application/octet-stream'}
ct = '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' + ''.join(f'<Default Extension="{k}" ContentType="{v}"/>' for k, v in types.items()) + '<Default Extension="xml" ContentType="application/vnd.ms-appx.manifest+xml"/><Override PartName="/AppxBlockMap.xml" ContentType="application/vnd.ms-appx.blockmap+xml"/></Types>'
files = sorted(os.path.relpath(os.path.join(d, f), stage) for d, _, fs in os.walk(stage) for f in fs); files.remove('AppxManifest.xml'); files.append('AppxManifest.xml')
bm = '<?xml version="1.0" encoding="UTF-8" standalone="no"?><BlockMap xmlns="http://schemas.microsoft.com/appx/2010/blockmap" HashMethod="http://www.w3.org/2001/04/xmlenc#sha256">'
raw = out + '.unsigned'
with zipfile.ZipFile(raw, 'w', zipfile.ZIP_STORED) as z:
    def put(name, data, how=zipfile.ZIP_STORED): i = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)); i.create_system = 0; i.external_attr = 0; i.compress_type = how; z.writestr(i, data)
    for f in files:
        d = open(f'{stage}/{f}', 'rb').read(); put(f, d); bm += f'<File Name="{f.replace("/", chr(92))}" Size="{len(d)}" LfhSize="{30 + len(f)}">' + ''.join(f'<Block Hash="{base64.b64encode(hashlib.sha256(d[i:i + 65536]).digest()).decode()}"/>' for i in range(0, len(d), 65536)) + '</File>'
    put('AppxBlockMap.xml', bm + '</BlockMap>'); put('[Content_Types].xml', ct, zipfile.ZIP_DEFLATED)  # the signer rewrites this one squeezed, so it must start out that way
os.makedirs(keys, exist_ok=True)
if not os.path.exists(keys + '/key.pem'):
    subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '3650', '-subj', '/CN=Apogee', '-keyout', keys + '/key.pem', '-out', keys + '/cert.pem', '-addext', 'basicConstraints=critical,CA:FALSE', '-addext', 'keyUsage=critical,digitalSignature', '-addext', 'extendedKeyUsage=codeSigning'], check=True, capture_output=True)
if os.path.exists(out): os.remove(out)
r = subprocess.run(['osslsigncode', 'sign', '-h', 'sha256', '-certs', keys + '/cert.pem', '-key', keys + '/key.pem', '-in', raw, '-out', out], capture_output=True, text=True); print(r.stdout, r.stderr); shutil.rmtree(stage); os.remove(raw)
with zipfile.ZipFile(out) as z:
    assert z.testzip() is None, 'a file inside is damaged'
    t = z.read('[Content_Types].xml').decode(); assert 'AppxSignature.p7x' in t and t.endswith('</Types>'), t
    print('package is whole:', len(z.namelist()), 'files')
