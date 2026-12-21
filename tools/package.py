"""Create an offline bundle from the committed app and original signal pair."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
out = root / 'dist'
out.mkdir(exist_ok=True)
name = 'SyncScope-1.6'
target = out / (name+'-Mac.zip')
with ZipFile(target, 'w', ZIP_DEFLATED, compresslevel=9) as archive:
    archive.writestr(name+'/SyncScope.html', (root / 'docs/index.html').read_bytes())
    for path in ('START-HERE.txt', 'THIRD-PARTY.txt', 'samples/SyncScope-0ms.mp4', 'samples/SyncScope-100ms.mp4'):
        archive.writestr(name+'/'+Path(path).name, (root / path).read_bytes())
print(target)
