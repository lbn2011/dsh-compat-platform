"""Control-plane tests only: these never load DSH, a plugin, or the shim."""
import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch
import json
import types

SOURCE = pathlib.Path(__file__).resolve().parents[1] / 'policy.py'


def implementation():
    if not SOURCE.is_file():
        raise AssertionError('missing fail-closed shim experiment policy')
    spec = importlib.util.spec_from_file_location('shim_policy', SOURCE)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class PolicyTests(unittest.TestCase):
    # Breaking explicit enable or either identity check must fail these tests.
    def test_default_is_disabled(self):
        p = implementation()
        with self.assertRaisesRegex(ValueError, 'disabled'):
            p.check_request(False, p.PLUGIN, p.HOST_VERSION)

    def test_arbitrary_plugin_and_host_are_refused(self):
        p = implementation()
        for plugin, host in [('other-plugin', p.HOST_VERSION), (p.PLUGIN, '0.0.0')]:
            with self.assertRaisesRegex(ValueError, 'fixed'):
                p.check_request(True, plugin, host)

    # Removing the gate or letting peer dependencies bypass it breaks this test.
    def test_gate_accepts_only_fixed_manifest_on_pinned_host(self):
        p = implementation()
        good = {'name': 'shim-serial-fixture', 'version': '1.0.0',
                'engines': {'dsh': '0.2.2-rc.1'}}
        self.assertEqual(p.check_install_gate(good, '0.2.2-rc.1')['status'], 'accepted')
        for changed in [dict(good, engines={'dsh': '0.2.1'}),
                        dict(good, peerDependencies={'@deepseek-ai/dsh': '*'}),
                        dict(good, name='other')]:
            with self.assertRaises(ValueError):
                p.check_install_gate(changed, '0.2.2-rc.1')

    # Dropping any controller or accepting an ancestor GUI cgroup must fail.
    def test_hard_limits_require_all_task_controllers(self):
        p = implementation()
        good = {'memory.max': '402653184', 'memory.swap.max': '0',
                'pids.max': '32', 'cpu.max': '50000 100000'}
        p.check_limits('/system.slice/shim-experiment-123.service', good)
        for key in good:
            bad = dict(good)
            bad[key] = 'max'
            with self.assertRaises(ValueError):
                p.check_limits('/system.slice/shim-experiment-123.service', bad)
        with self.assertRaises(ValueError):
            p.check_limits('/system.slice/dsh-web.service', good)

    # A root/directory/credential bind may never reach bwrap.
    def test_mounts_are_individual_allowlisted_files(self):
        p = implementation()
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            safe = root / 'module.js'
            safe.write_text('export const value = 1;')
            self.assertEqual(p.check_mount_files([safe], [root]), [safe.resolve()])
            for forbidden in [root, pathlib.Path('/'), root / '.env']:
                if forbidden.name == '.env':
                    forbidden.write_text('TOKEN=forbidden')
                with self.assertRaises(ValueError):
                    p.check_mount_files([forbidden], [root])
            link = root / 'escape.js'
            link.symlink_to('/etc/passwd')
            with self.assertRaises(ValueError):
                p.check_mount_files([link], [root])

    def test_environment_is_replaced_not_inherited(self):
        p = implementation()
        env = p.clean_environment()
        self.assertEqual(set(env), {'PATH', 'HOME', 'LANG', 'NODE_OPTIONS'})
        self.assertEqual(env['HOME'], '/home/experiment')

    # Missing namespace or broad directory mounts must never be executable plans.
    def test_sandbox_plan_has_only_file_binds_and_all_namespaces(self):
        p = implementation()
        args = p.bwrap_arguments(['/safe/module.js'], '/system.slice/shim-experiment-123.service')
        self.assertIn('--unshare-all', args)
        self.assertIn('--clearenv', args)
        self.assertIn('--cap-drop', args)
        for index, arg in enumerate(args):
            if arg == '--ro-bind':
                self.assertNotEqual(args[index + 1], '/')
                self.assertNotEqual(args[index + 1], '/root')
        self.assertNotIn('--share-net', args)

    def test_research_shim_includes_its_package_scope_metadata(self):
        p = implementation()
        files = p.dependencies([p.SHIM])
        self.assertIn(p.SHIM.parent.parent / 'package.json', files)

    def test_pair_checks_envelope_before_any_process(self):
        p = implementation()
        with patch.object(p, 'verify_current', side_effect=ValueError('no envelope')):
            with patch.object(p.subprocess, 'run') as spawn:
                with self.assertRaisesRegex(ValueError, 'no envelope'):
                    p.run_pair(pathlib.Path('/unused'))
                spawn.assert_not_called()

    def test_pair_joins_off_before_starting_on_and_aborts_on_failure(self):
        p = implementation()
        for off_exit, expected in [(0, ['off', 'on']), (72, ['off'])]:
            with tempfile.TemporaryDirectory() as directory:
                run = pathlib.Path(directory)
                (run / 'manifest.json').write_text(json.dumps({
                    'plugin': p.PLUGIN, 'host': p.HOST_VERSION, 'files': {}}))
                events = []
                def joined_process(argv, **kwargs):
                    mode = argv[-4]
                    self.assertIn(mode, ('off', 'on'))
                    events.append(mode)
                    self.assertTrue(kwargs['close_fds'])
                    self.assertEqual(kwargs['timeout'], 45)
                    return types.SimpleNamespace(returncode=off_exit if mode == 'off' else 0)
                with patch.object(p, 'verify_current', return_value='/system.slice/shim-experiment-test.service'):
                    with patch.object(p.subprocess, 'run', side_effect=joined_process):
                        if off_exit:
                            with self.assertRaisesRegex(ValueError, 'next arm not launched'):
                                p.run_pair(run)
                        else:
                            p.run_pair(run)
                            result = json.loads((run / 'pair-result.json').read_text())
                            self.assertTrue(result['serialProcesses'])
                self.assertEqual(events, expected)

    def test_refuses_unrecognized_cgroup_or_missing_proof(self):
        p = implementation()
        with self.assertRaises(ValueError):
            p.check_limits('/user.slice/task', {})
        with self.assertRaises(ValueError):
            p.check_limits('/system.slice/shim-experiment-123.service', {})


if __name__ == '__main__':
    unittest.main()
