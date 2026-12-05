#!/usr/bin/env python3
"""Fail-closed control plane. Never imports a plugin, DSH, or the research shim."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

HERE = Path(__file__).resolve().parent
PLATFORM = HERE.parents[1]
WORKSPACE = PLATFORM.parents[1]
HOST_ROOT = Path('/usr/local/lib/node_modules/@deepseek-ai/dsh')
HOST_MODULES = HOST_ROOT / 'node_modules'
KIT = WORKSPACE / 'projects/dsh-plugin-kit/packages/test-driver'
SHIM = WORKSPACE / 'projects/dsh-compat-spec/research/compat-shim/src/runtime.js'
NODE = Path('/usr/local/bin/node').resolve()
PLUGIN = 'shim-serial-fixture@1.0.0'
HOST_VERSION = '0.2.2-rc.1'
LIMITS = {'memory.max': '402653184', 'memory.swap.max': '0',
          'pids.max': '32', 'cpu.max': '50000 100000'}
# Individual files only; no package tree, profile, home, root, /etc or /run bind.
BUILTINS = set('assert assert/strict async_hooks buffer child_process console constants crypto dgram diagnostics_channel dns dns/promises events fs fs/promises http http2 https module net os path path/posix path/win32 perf_hooks process punycode querystring readline readline/promises stream stream/promises stream/web string_decoder timers timers/promises tls tty url util util/types v8 vm wasi worker_threads zlib'.split())
IMPORT = re.compile(r'''(?:^\s*(?:import|export)\s+(?:[^;\n]*?\s+from\s*)?["']([^"']+)["']|\b(?:import|require)\s*\(\s*["']([^"']+)["']\s*\))''', re.M)


def check_request(enabled, plugin, host):
    if not enabled:
        raise ValueError('experiment disabled; explicit --enable-experiment is required')
    if plugin != PLUGIN or host != HOST_VERSION:
        raise ValueError('only the fixed plugin and fixed host are permitted')


def check_install_gate(manifest, host):
    # Deliberately narrower than general semver: this local fixture has one exact
    # engines.dsh pin and no dependency, lifecycle script, peer or exemption.
    expected = {'name': 'shim-serial-fixture', 'version': '1.0.0'}
    if (host != HOST_VERSION or any(manifest.get(k) != v for k, v in expected.items())
            or manifest.get('engines') != {'dsh': HOST_VERSION}
            or any(manifest.get(k) for k in ('scripts', 'dependencies', 'peerDependencies', 'optionalDependencies'))):
        raise ValueError('fixed-fixture installation gate rejected manifest or host')
    return {'status': 'accepted', 'kind': 'exact-engines.dsh', 'runtime': host,
            'requirement': HOST_VERSION, 'exemption': False,
            'installed': False, 'scope': 'local synthetic fixture admission only'}


def check_limits(group, values):
    if not re.fullmatch(r'/system.slice/shim-experiment-[A-Za-z0-9-]+\.service', group):
        raise ValueError('not an exclusive bounded-runner experiment task cgroup')
    for key, want in LIMITS.items():
        if values.get(key, '').strip() != want:
            raise ValueError(f'missing or incorrect task hard limit: {key}')


def check_mount_files(files, roots):
    roots = [Path(root).resolve() for root in roots]
    result = []
    for value in files:
        file = Path(value)
        real = file.resolve(strict=True)
        if not real.is_file() or not any(real.is_relative_to(root) for root in roots):
            raise ValueError(f'non-file or outside mount allowlist: {file}')
        if file.name.startswith('.') or file.suffix not in ('.js', '.mjs', '.cjs', '.json'):
            raise ValueError(f'non-code/metadata mount refused: {file}')
        if real.stat().st_size > 4 * 1024 * 1024:
            raise ValueError(f'oversized dependency file: {file}')
        result.append(real)
    return result


def clean_environment():
    return {'PATH': '/nonexistent', 'HOME': '/home/experiment', 'LANG': 'C.UTF-8',
            'NODE_OPTIONS': '--max-old-space-size=192'}


def bwrap_arguments(files, group):
    args = ['/usr/bin/bwrap', '--unshare-all', '--die-with-parent', '--new-session',
            '--cap-drop', 'ALL', '--clearenv', '--proc', '/proc', '--dev', '/dev',
            '--tmpfs', '/tmp', '--tmpfs', '/work', '--dir', '/home/experiment',
            '--dir', '/limits', '--chdir', '/work']
    for key, value in clean_environment().items():
        args += ['--setenv', key, value]
    for file in sorted(set(map(str, files))):
        if file in ('/', '/root', '/etc', '/run'):
            raise ValueError('broad mount refused')
        args += ['--ro-bind', file, file]
    for key in LIMITS:
        args += ['--ro-bind', f'/sys/fs/cgroup{group}/{key}', f'/limits/{key}']
    return args


def dump(file, value):
    Path(file).write_text(json.dumps(value, indent=2, sort_keys=True) + '\n')


def sha(file):
    return hashlib.sha256(Path(file).read_bytes()).hexdigest()


def choose_export(value):
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        for key in ('node', 'import', 'default'):
            if key in value:
                found = choose_export(value[key])
                if found:
                    return found
    raise ValueError('unsupported package export; no broad mount fallback')


def dependencies(entries):
    """Conservative literal-import closure. Missing dynamic dependencies fail import.

    This scanner is not an arbitrary JS resolver. Every included file is still
    individually bounded and hashed, and Node receives no wider directory.
    """
    pending = list(entries)
    files = set()
    roots = [HERE, KIT, SHIM.parent.parent, HOST_MODULES]
    while pending:
        file = Path(pending.pop()).absolute()
        if file in files:
            continue
        check_mount_files([file], roots)
        files.add(file)
        if len(files) > 256:
            raise ValueError('dependency closure exceeds 256-file budget')
        if file.suffix == '.json':
            continue
        # Include the nearest package scope metadata, never the package directory.
        for parent in file.parents:
            meta = parent / 'package.json'
            if meta.is_file():
                check_mount_files([meta], roots)
                files.add(meta)
                break
        for match in IMPORT.finditer(file.read_text()):
            spec = match.group(1) or match.group(2)
            if spec.startswith('node:') or spec in BUILTINS:
                continue
            if spec.startswith('.'):
                child = Path(os.path.normpath(file.parent / spec))
                if not child.is_file():
                    raise ValueError(f'unresolved relative dependency: {spec} from {file}')
            elif spec.startswith('/'):
                child = Path(spec)
            else:
                parts = spec.split('/')
                count = 2 if spec.startswith('@') else 1
                name = '/'.join(parts[:count])
                subpath = './' + '/'.join(parts[count:]) if len(parts) > count else '.'
                package = None
                for parent in file.parents:
                    candidate = parent / 'node_modules' / name
                    if (candidate / 'package.json').is_file():
                        package = candidate
                        break
                if package is None:
                    raise ValueError(f'unresolved package dependency: {spec}')
                meta = package / 'package.json'
                check_mount_files([meta], roots)
                files.add(meta)
                manifest = json.loads(meta.read_text())
                exports = manifest.get('exports')
                if isinstance(exports, dict) and any(k.startswith('.') for k in exports):
                    target = choose_export(exports.get(subpath))
                elif exports is not None and subpath == '.':
                    target = choose_export(exports)
                else:
                    target = manifest.get('main', 'index.js') if subpath == '.' else subpath
                child = Path(os.path.normpath(package / target))
            pending.append(child)
    return sorted(files)


def fixed_inputs():
    scope = HOST_MODULES / '@deepseek-ai'
    return {'cordis': str(scope / 'cordis/lib/index.js'),
            'tools': str(scope / 'dsh-tools/lib/index.js'),
            'native': str(scope / 'dsh-tool-executor-native/lib/index.js'),
            'driver': str(KIT / 'src/invoke-tool.js'),
            'shim': str(SHIM), 'fixture': str(HERE / 'fixture/index.mjs')}


def manifest(run):
    host = json.loads((HOST_ROOT / 'package.json').read_text())
    fixture = json.loads((HERE / 'fixture/package.json').read_text())
    # Installation admission occurs before even resolving/importing fixture code.
    gate = check_install_gate(fixture, host.get('version'))
    dump(run / 'installation-gate.json', gate)
    entries = [HERE / 'arm.mjs', HERE / 'verify-sandbox.mjs'] + list(map(Path, fixed_inputs().values()))
    files = dependencies(entries)
    files += [HOST_ROOT / 'package.json', HERE / 'fixture/package.json']
    ldd = subprocess.run(['/usr/bin/ldd', str(NODE)], capture_output=True, text=True,
                         timeout=5, env={'PATH': '/usr/bin:/bin', 'LANG': 'C'})
    (run / 'node-ldd.txt').write_text(ldd.stdout + ldd.stderr)
    if ldd.returncode:
        raise ValueError('cannot enumerate fixed Node runtime libraries')
    libraries = [Path(p) for p in re.findall(r'(/[^\s()]+)', ldd.stdout)]
    for library in libraries:
        if not library.is_file() or not str(library).startswith(('/lib/', '/lib64/', '/usr/lib/')):
            raise ValueError('unexpected Node runtime library')
    files = sorted(set(files + libraries + [NODE]))
    value = {'plugin': PLUGIN, 'host': host['version'], 'node': str(NODE),
             'files': {str(file): sha(file) for file in files},
             'inputs': fixed_inputs(), 'limits': LIMITS,
             'mountPolicy': 'individual read-only files; empty root; no profile or credentials',
             'environment': clean_environment()}
    dump(run / 'manifest.json', value)
    return value


def environment_report():
    def read(file):
        try:
            return Path(file).read_text().strip()
        except OSError as error:
            return f'unavailable: {error}'
    bus = subprocess.run(['/usr/bin/systemctl', '--system', 'show', '--property=Version'],
                         capture_output=True, text=True, timeout=3,
                         env={'PATH': '/usr/bin:/bin', 'LANG': 'C'})
    membership = read('/proc/self/cgroup')
    group = membership.removeprefix('0::')
    base = Path('/sys/fs/cgroup' + group) if membership.startswith('0::/') else Path('/nonexistent')
    return {'systemBus': {'exitCode': bus.returncode, 'stdout': bus.stdout, 'stderr': bus.stderr},
            'currentCgroup': membership,
            'currentCgroupHardLimits': {key: read(base / key) for key in LIMITS},
            'delegatedExperimentCgroup': False,
            'delegationReason': 'No task-owned writable cgroup capability was supplied; GUI service is never reused',
            'cgroupMounts': [line for line in read('/proc/self/mountinfo').splitlines() if ' - cgroup2 ' in line]}


def verify_current():
    membership = Path('/proc/self/cgroup').read_text().strip()
    group = membership.removeprefix('0::')
    base = Path('/sys/fs/cgroup' + group)
    values = {key: (base / key).read_text().strip() for key in LIMITS}
    check_limits(group, values)
    return group


def run_pair(run):
    group = verify_current()  # No workload, syntax subprocess or bwrap before this.
    value = json.loads((run / 'manifest.json').read_text())
    # Re-evaluate admission and all immutable bytes immediately before each arm.
    if value['plugin'] != PLUGIN or value['host'] != HOST_VERSION:
        raise ValueError('manifest identity drift')
    baseline = os.readlink('/proc/self/ns/net')
    statuses = []
    for mode in ('off', 'on'):
        verify_current()
        for file, digest in value['files'].items():
            if sha(file) != digest:
                raise ValueError(f'input drift: {file}')
        check_install_gate(json.loads((HERE / 'fixture/package.json').read_text()),
                           json.loads((HOST_ROOT / 'package.json').read_text())['version'])
        # Manifest itself is generated code-free metadata, bound read-only.
        args = bwrap_arguments(list(value['files']) + [str(run / 'manifest.json')], group)
        args += [str(NODE), str(HERE / 'arm.mjs'), mode, str(run / 'manifest.json'), group, baseline]
        dump(run / f'{mode}-argv.json', args)
        with (run / f'{mode}-stdout.jsonl').open('x') as out, (run / f'{mode}-stderr.txt').open('x') as err:
            # subprocess.run is a join barrier: off exits before on is spawned.
            result = subprocess.run(args, stdout=out, stderr=err, env=clean_environment(),
                                    stdin=subprocess.DEVNULL, timeout=45, close_fds=True)
        statuses.append({'mode': mode, 'exitCode': result.returncode})
        dump(run / 'process-statuses.json', statuses)
        if result.returncode != 0:
            raise ValueError(f'{mode} sandbox/probe failed; next arm not launched')
    dump(run / 'pair-result.json', {'status': 'completed', 'serialProcesses': True,
                                   'processes': statuses, 'scope': 'local synthetic plugin only'})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['prepare', 'pair', 'diagnose'])
    parser.add_argument('run', type=Path)
    args = parser.parse_args()
    if args.action == 'diagnose':
        dump(args.run / 'environment.json', environment_report())
    elif args.action == 'prepare':
        manifest(args.run)
    else:
        run_pair(args.run)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        print(json.dumps({'status': 'refused', 'reason': str(error)}), file=sys.stderr)
        sys.exit(70)
