#!/usr/bin/env python3
"""Local distribution checks for a source ZIP, simulator .app or APK. No uploads."""
import argparse
import hashlib
from pathlib import Path, PurePosixPath
import re
import sys
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
PRIVATE_SUFFIXES = {'.jks','.p12','.pfx','.keystore','.key','.pass','.pem','.mobileprovision',
                    '.jceks','.p8','.provisionprofile','.cer','.crt','.csr','.der','.p7b','.p7c','.p7s',
                    '.xcuserstate','.blend','.blend1','.sqlite','.db','.heic','.jpg','.jpeg','.mov','.mp4'}
EXCLUDE = {'.env','local.properties','local.xcconfig','training.json','openfitness-v1.json',
           'node_modules','xcuserdata','deriveddata','.gradle','.git','.ds_store','__macosx','photos','private'}
ABSOLUTE = re.compile(rb'(?:/(?:Users|home)/|[a-zA-Z]:\\Users\\)[^/\\\x00\s]{1,80}[/\\]')
PEM = re.compile(rb'-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----')
def need(ok, reason):
    if not ok:
        raise ValueError(reason)
def inspect(name, raw):
    p = PurePosixPath(name)
    need(not p.is_absolute() and '..' not in p.parts, 'Unsafe name '+name)
    need(not EXCLUDE.intersection(part.lower() for part in p.parts)
         and p.suffix.lower() not in PRIVATE_SUFFIXES and not p.name.startswith('.env.'), 'Review file '+name)
    for data in (raw, raw.replace(b'\0',b'') if b'\0' in raw else b''):
        need(not ABSOLUTE.search(data) and not PEM.search(data), 'Local path or key marker in '+name)
def files(path):
    if path.is_dir():
        for f in path.rglob('*'):
            if not f.is_file():
                continue
            need(not f.is_symlink(),'Unexpected symlink')
            yield f.relative_to(path).as_posix(),f.read_bytes()
    else:
        with ZipFile(path) as z:
            need(len(set(z.namelist()))==len(z.namelist()),'Duplicate ZIP members')
            for f in z.infolist():
                if not f.is_dir():
                    need((f.external_attr>>28)!=10,'Symlink in zip')
                    yield f.filename,z.read(f)
def run(path):
    source = path.suffix.lower()=='.zip' and not path.name.endswith('-simulator.zip')
    # GitHub adds the branch or version to the repository directory in source archives.
    root = ''
    if source:
        with ZipFile(path) as z:
            roots = {f.filename.partition('/')[0] for f in z.infolist() if not f.is_dir()}
            if len(roots)==1 and re.fullmatch(r'OpenFitness(?:-[^/]+)?',next(iter(roots))):
                root = next(iter(roots))+'/'
    names = set()
    payload = {}
    for filename,raw in files(path):
        inspect(filename,raw)
        name=filename.removeprefix(root) if source else filename.removeprefix('OpenFitness.app/')
        need(name not in names,'Duplicate path '+name)
        names.add(name)
        if source:
            parts = PurePosixPath(name.lower()).parts
            need(not {'build','_codesignature'}.intersection(parts)
                 and not any(p.endswith(('.app','.xcarchive','.xcresult','.dsym')) for p in parts)
                 and not name.lower().endswith(('.apk','.ipa','.aab','.crash')),name)
            need(not re.fullmatch(r'(?:week|openfitness(?:-.*)?)\.json',name,re.I),'Review export '+name)
            if name.endswith(('.xcconfig','.pbxproj')):
                need(not re.search(rb'(?mi)^[ \t]*(?:DEVELOPMENT_TEAM|PROVISIONING_PROFILE(?:_SPECIFIER)?)[ \t]*=[ \t]*"?[A-Za-z0-9]',raw),
                     'Review signing settings in '+name)
        prefix = 'assets/' if path.suffix=='.apk' else 'web/'
        if name.startswith(prefix):
            payload[name[len(prefix):]]=hashlib.sha256(raw).digest()
    expected={p.relative_to(ROOT/'web').as_posix():hashlib.sha256(p.read_bytes()).digest()
        for p in (ROOT/'web').rglob('*') if p.is_file() and not p.name.startswith('.')}
    need(payload==expected,'Shared files differ: '+str([k for k in set(payload)|set(expected)
                                                       if payload.get(k)!=expected.get(k)][:8]))
    if source:
        for f in ['LICENSE','AGENTS.md','README.md','ios/OpenFitness.xcodeproj/project.pbxproj',
                  'android/build.py','tools/check.cjs','web/exercises/library.json','tests/ui.cjs']:
            need(f in names, 'Missing '+f)
    print('OK',path.name,len(names),'files,',len(payload),'matching web assets')
if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('artifacts',nargs='+',type=Path)
    args=parser.parse_args()
    try:
        for artifact in args.artifacts:
            run(artifact)
    except (OSError,ValueError) as e:
        sys.exit(str(e))
