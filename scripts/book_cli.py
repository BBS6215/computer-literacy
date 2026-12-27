"""Build, verify and package 《计算机技术通识》."""

from argparse import ArgumentParser
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
from subprocess import check_output, run
import sys
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from book import Book, ROOT, json_bytes, require


def file_map(root):
    require(root.is_dir(), f'Directory not found: {root}')
    return {path.relative_to(root).as_posix(): path.read_bytes()
            for path in root.rglob('*') if path.is_file()}


def build(book, output, check=False):
    files = book.files()
    if check:
        existing = file_map(output / 'offline')
        existing = {f'offline/{name}': data for name, data in existing.items()}
        existing.update({f'web/{name}': data for name, data in file_map(output / 'web').items()})
        require(existing.keys() == files.keys(), 'Generated file inventory differs; rebuild first')
        differing = [name for name, data in files.items() if existing[name] != data]
        require(not differing, f'Generated files differ: {differing}')
    else:
        for name, data in files.items():
            path = output / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        for folder in ('offline', 'web/zh/jisuanji'):
            for path in (output / folder).glob('search-*'):
                if path.is_file() and f'{folder}/{path.name}' not in files:
                    match = re.fullmatch(r'search-v\d+\.\d+\.\d+-([a-f0-9]{12})\.(json|js)', path.name)
                    prefix, suffix = b'globalThis.literacySearch = ', b';\n'
                    old = path.read_bytes()
                    if match and match[2] == 'js' and old.startswith(prefix) and old.endswith(suffix):
                        old = old[len(prefix):-len(suffix)] + b'\n'
                    if match and sha256(old).hexdigest().startswith(match[1]):
                        path.unlink()
        # Remove only known generated assets, never arbitrary reader.* files.
        legacy = {
            'reader.js': {'48a42da6f5fc5c952725a71efa91f84e701cd249d9a9734dbcbe786c11eedbb9',
                          'ebecfef229a0b3ba5222347c83ec0abeb1dec8849ab1e46e9f08a6b89b219847',
                          '78c7b66358e4e50d2817e1f8edf85a9fc220743c9d5e0aef3f6dd00bc7776d44'},
            'reader.css': {'afe6bcf422e3658ac3a8d618d03e07c9a0f469d08796fa2af470816f8db720b3',
                           '2f9a74b3f688d73cc7ce7ca697a0cc9c71706e96164234fffdc9d38ec8e0fe5e'},
        }
        for path in (output / 'web/zh/jisuanji').glob('reader*'):
            if path.is_file() and path.name not in {book.css, book.js}:
                match = re.fullmatch(r'reader-v\d+\.\d+\.\d+-([a-f0-9]{12})\.(?:js|css)', path.name)
                digest = sha256(path.read_bytes()).hexdigest()
                if digest in legacy.get(path.name, ()) or (match and digest.startswith(match[1])):
                    path.unlink()
    print(f'{book.version}: 2 editions, {len(book.pages)} pages each, '
          f'{len(book.rows)} search records, {sum(map(len, book.legacy.values()))} bookmark rules')


def manifest(version, commit, edition, files):
    return {
        'schema': 1,
        'kind': 'release' if commit else 'preview',
        'edition': edition,
        'contentVersion': version,
        'sourceCommit': commit,
        'files': [
            {'path': name, 'bytes': len(data), 'sha256': sha256(data).hexdigest()}
            for name, data in sorted(files.items())
        ],
    }


def write_package(directory, book, commit, editions):
    files = book.files()
    directory.mkdir(parents=True, exist_ok=True)
    for edition in editions:
        payload = {path.removeprefix(edition + '/'): data for path, data in files.items()
                   if path.startswith(edition + '/')}
        info = json_bytes(manifest(book.version, commit, edition, payload))
        basename = f'computer-literacy-{book.version}-{edition}'
        archive = directory / f'{basename}.zip'
        with ZipFile(archive, 'w', compression=ZIP_DEFLATED, compresslevel=9) as bundle:
            if edition == 'web':
                payload['manifest.json'] = info
            for name, data in sorted(payload.items()):
                entry = ZipInfo(name)
                entry.external_attr = 0o100644 << 16
                bundle.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
        (directory / f'{basename}.manifest.json').write_bytes(info)
        verify_package(archive, directory / f'{basename}.manifest.json')


def verify_package(archive, info):
    manifest_data = info.read_bytes()
    parsed = json.loads(manifest_data)
    require(parsed['schema'] == 1 and parsed['edition'] in {'web', 'offline'}, 'Unknown package format')
    commit = parsed['sourceCommit']
    require((parsed['kind'] == 'preview' and commit is None) or
            (parsed['kind'] == 'release' and re.fullmatch(r'[a-f0-9]{40}', commit or '')),
            'Invalid package provenance')
    entries = {item['path']: item for item in parsed['files']}
    require(len(entries) == len(parsed['files']), 'Duplicate manifest file')
    with ZipFile(archive) as bundle:
        names = bundle.namelist()
        require(len(names) == len(set(names)), 'Duplicate archive member')
        expected = set(entries)
        if parsed['edition'] == 'web':
            expected.add('manifest.json')
            require(bundle.read('manifest.json') == manifest_data, 'Manifest in ZIP differs from external manifest')
        require(set(names) == expected, 'Package file inventory differs from manifest')
        for name, entry in entries.items():
            data = bundle.read(name)
            require(len(data) == entry['bytes'] and sha256(data).hexdigest() == entry['sha256'],
                    f'Package checksum error: {name}')
    print(f'{archive.name}: {len(entries)} files verified, source {commit or "working-copy preview"}')


def release(options):
    # Build from an exported commit so worktree contents cannot be stamped with its ID.
    # Scratch data stays in the chosen build area and is removed after packaging.
    commit = options.commit
    require(re.fullmatch(r'[a-f0-9]{40}', commit), 'Pass the confirmed full commit ID')
    resolved = check_output(['git', 'rev-parse', f'{commit}^{{commit}}'], cwd=ROOT, text=True).strip()
    require(resolved == commit, 'Commit ID mismatch')
    data = check_output(['git', 'archive', '--format=zip', commit], cwd=ROOT)
    options.scratch.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=options.scratch, prefix='release-source-') as folder:
        with ZipFile(BytesIO(data)) as archive:
            archive.extractall(folder)
        code = ('import sys; from pathlib import Path; from book_cli import Book, write_package; '
                'write_package(Path(sys.argv[1]), Book(), sys.argv[2], ("offline", "web"))')
        run([sys.executable, '-B', '-c', code, str(options.output.resolve()), commit],
            cwd=Path(folder) / 'scripts', check=True)


def main():
    parser = ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    for name in ('build', 'check'):
        command = commands.add_parser(name)
        command.add_argument('--output', type=Path, default=ROOT / 'dist')
    package = commands.add_parser('release')
    package.add_argument('--commit', required=True)
    package.add_argument('--output', required=True, type=Path)
    package.add_argument('--scratch', type=Path, default=ROOT / 'dist')
    preview = commands.add_parser('preview-package')
    preview.add_argument('--output', required=True, type=Path)
    verify = commands.add_parser('verify-package')
    verify.add_argument('archive', type=Path)
    verify.add_argument('manifest', type=Path)
    args = parser.parse_args()
    if args.command == 'release':
        release(args)
    elif args.command == 'preview-package':
        write_package(args.output, Book(), None, ('web',))
    elif args.command == 'verify-package':
        verify_package(args.archive, args.manifest)
    else:
        build(Book(), args.output, check=args.command == 'check')


if __name__ == '__main__':
    main()
