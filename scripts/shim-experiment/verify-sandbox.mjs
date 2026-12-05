// Builtins only. This module runs before DSH, fixture, driver or shim imports.
import { readFileSync, readlinkSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';

export function verifySandbox(manifest, group, outsideNetwork) {
  assert.match(group, /^\/system.slice\/shim-experiment-[A-Za-z0-9-]+\.service$/);
  const limits = {};
  for (const [key, value] of Object.entries(manifest.limits)) {
    limits[key] = readFileSync(`/limits/${key}`, 'utf8').trim();
    assert.equal(limits[key], value, `task hard limit ${key}`);
  }
  const membership = readFileSync('/proc/self/cgroup', 'utf8').trim();
  assert.ok(membership === `0::${group}` || membership === '0::/', 'inherited task cgroup namespace');
  const network = readlinkSync('/proc/self/ns/net');
  assert.notEqual(network, outsideNetwork, 'network namespace must be different');
  const interfaces = readFileSync('/proc/net/dev', 'utf8').split('\n').slice(2)
    .filter(line => line.includes(':')).map(line => line.split(':')[0].trim());
  assert.deepEqual(interfaces, ['lo'], 'no connected network interface');
  assert.equal(readFileSync('/proc/net/route', 'utf8').trim().split('\n').length, 1, 'no IPv4 route');
  assert.deepEqual(Object.keys(process.env).sort(), Object.keys(manifest.environment).sort());
  for (const [key, value] of Object.entries(manifest.environment)) assert.equal(process.env[key], value);
  for (const file of ['/root/.dsh', '/root/.agents', '/root/.ssh', '/root/.aws', '/root/.config', '/run', '/etc/passwd']) {
    assert.equal(existsSync(file), false, `credential/system path must be absent: ${file}`);
  }
  // Every host-backed bind must be one individually enumerated code/runtime file
  // or a read-only task-limit receipt; no root or directory mount is admitted.
  const allowed = new Set([...Object.keys(manifest.files), manifest.manifestPath,
    ...Object.keys(manifest.limits).map(key => `/limits/${key}`)]);
  const mounts = readFileSync('/proc/self/mountinfo', 'utf8').trim().split('\n').map(line => {
    const [left, right] = line.split(' - ');
    const parts = left.split(' ');
    return { root: parts[3], target: parts[4], options: parts[5], type: right.split(' ')[0] };
  });
  for (const mount of mounts) {
    if (['tmpfs', 'proc', 'devpts', 'mqueue'].includes(mount.type) && !allowed.has(mount.target)) continue;
    assert.ok(allowed.has(mount.target), `undeclared host mount: ${mount.target}`);
    assert.ok(mount.options.split(',').includes('ro'), `writable host mount: ${mount.target}`);
  }
  for (const key of Object.keys(manifest.limits)) {
    assert.ok(mounts.some(m => m.target === `/limits/${key}` && m.root === `${group}/${key}`),
      `limit mount must originate in this exact task cgroup: ${key}`);
  }
  const status = readFileSync('/proc/self/status', 'utf8');
  assert.match(status, /^CapEff:\s+0+$/m, 'all effective capabilities dropped');
  assert.match(status, /^NoNewPrivs:\s+1$/m, 'no-new-privileges enabled');
  return { limits, membership, network, interfaces, mounts, credentials: 'absent',
    environment: 'replacement-allowlist', capabilities: 'none', noNewPrivileges: true };
}
