"""The optional graph profile never changes knowledge facts or bypasses validation."""
from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from atlas import ROOT, build, json_sha256, read_json, validate_graph_profile


class GraphProfileTests(unittest.TestCase):
    def setUp(self):
        self.data = read_json(ROOT/'examples/project-knowledge.json')
        self.profile = {
            'graphProfileVersion': '1.0.0',
            'knowledgeSchemaVersion': '1.0.0',
            'views': [{
                'id': 'order-main',
                'title': '结算主链',
                'mode': 'main_chain',
                'layout': 'layered',
                'rootId': 'BA-order',
                'objectIds': ['BA-order', 'DOM-order', 'CAP-settle'],
                'nodeHints': [{'objectId': 'DOM-order', 'level': 'primary', 'group': '结算'}],
                'mainPaths': [{
                    'id': 'main',
                    'title': '结算能力',
                    'relations': [
                        {'from': 'BA-order', 'to': 'DOM-order', 'type': 'contains'},
                        {'from': 'DOM-order', 'to': 'CAP-settle', 'type': 'contains'},
                    ],
                }],
            }],
        }
        self.view = self.profile['views'][0]

    def errors(self):
        return validate_graph_profile(self.profile, self.data, ROOT)

    def test_valid_profile_and_explicit_reverse_path(self):
        self.assertEqual(self.errors(), [])
        steps = self.view['mainPaths'][0]['relations']
        steps.reverse()
        for step in steps:
            step['direction'] = 'reverse'
        self.assertEqual(self.errors(), [])
        self.assertEqual(steps[0]['from'], 'DOM-order')

    def test_discontinuous_path(self):
        self.view['mainPaths'][0]['relations'].reverse()
        self.assertTrue(any('discontinuous path' in error for error in self.errors()))

    def test_duplicate_and_invalid_cross_references(self):
        self.profile['views'].append({
            'id': self.view['id'],
            'title': '重复的视图',
            'mode': 'overview',
            'rootId': 'unknown',
        })
        self.view['mainPaths'][0]['relations'][0]['type'] = 'calls'
        self.view['nodeHints'].append({'objectId': 'DOM-order', 'level': 'secondary'})
        errors = self.errors()
        for phrase in ('views: duplicate', 'unknown object', 'unknown relation', 'node hints: duplicate'):
            self.assertTrue(any(phrase in error for error in errors), errors)

    def test_confirmed_insight_needs_evidence_and_valid_line_ranges(self):
        insight = {'id': 'scope', 'kind': 'summary', 'text': '范围', 'status': 'confirmed'}
        self.view['insights'] = [insight]
        self.assertTrue(any('requires evidence' in error for error in self.errors()))
        insight['evidence'] = [dict(self.data['objects'][0]['evidence'][0], endLine=999999)]
        self.assertTrue(any('line range exceeds' in error for error in self.errors()))
        insight['evidence'][0]['path'] = '..\\outside'
        self.assertTrue(any('safe relative path' in error for error in self.errors()))

    def test_propagation_rules_must_reference_existing_relation_types_and_directions(self):
        self.profile['propagationRules'] = [{'type': 'depends_on', 'direction': 'incoming'}]
        self.assertTrue(any('unknown relation type' in error for error in self.errors()))
        self.profile['propagationRules'][0]['type'] = 'calls'
        self.assertEqual(self.errors(), [])
        self.profile['propagationRules'][0]['direction'] = 'either'
        self.assertTrue(any('invalid enum' in error for error in self.errors()))

    def test_offline_build_escapes_embedded_profile_and_records_manifest(self):
        self.view['title'] = '</script><script>alert(1)</script> & \u2028'
        with TemporaryDirectory() as directory, redirect_stdout(StringIO()):
            output = Path(directory)/'project-atlas.html'
            build(self.data, output, 'black-gold', [], [], self.profile)
            document = output.read_text(encoding='utf-8')
            embedded = re.search(r'id="atlas-graph-profile">(.*?)</script>', document, re.S)[1]
            self.assertEqual(json.loads(embedded), self.profile)
            self.assertNotIn('<script>alert(1)</script>', document)
            self.assertNotIn('<', embedded)
            self.assertNotIn('&', embedded)
            manifest = read_json(output.parent/'manifest.json')
            self.assertEqual(manifest['graphRendererVersion'], '2.0.0')
            self.assertEqual(manifest['graphProfileVersion'], '1.0.0')
            self.assertEqual(manifest['graphProfileSha256'], json_sha256(self.profile))

            build(self.data, output, 'blue-tech', [], [])
            self.assertIn('id="atlas-graph-profile">null</script>', output.read_text(encoding='utf-8'))
            self.assertNotIn('graphProfileSha256', read_json(output.parent/'manifest.json'))

    def test_cli_rejects_invalid_profile_or_omits_it_from_explicit_draft(self):
        self.view['rootId'] = 'missing'
        with TemporaryDirectory() as directory:
            profile = Path(directory)/'graph-profile.json'
            profile.write_text(json.dumps(self.profile), encoding='utf-8')
            output = Path(directory)/'project-atlas.html'
            command = [
                sys.executable, '-B', str(ROOT/'scripts/atlas.py'), 'build',
                str(ROOT/'examples/project-knowledge.json'), '--graph-profile', str(profile),
                '--out', str(output),
            ]
            rejected = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(rejected.returncode, 1)
            self.assertIn('unknown object missing', rejected.stderr)
            self.assertFalse(output.exists())

            draft = subprocess.run([*command, '--allow-invalid'], capture_output=True, text=True)
            self.assertEqual(draft.returncode, 0, draft.stderr)
            self.assertIn('id="atlas-graph-profile">null</script>', output.read_text(encoding='utf-8'))
            self.assertTrue(read_json(output.parent/'manifest.json')['validationErrors'])


if __name__ == '__main__':
    unittest.main()
