"""Stdlib validation regression tests. Run from any directory."""
import copy, unittest
from atlas import read_json, validate, ROOT
class AtlasTests(unittest.TestCase):
    def setUp(self): self.d=read_json(ROOT/'examples/project-knowledge.json')
    def test_valid(self): self.assertEqual(validate(self.d,ROOT)[0],[])
    def test_duplicate(self): self.d['objects'].append(copy.deepcopy(self.d['objects'][0])); self.assertTrue(validate(self.d)[0])
    def test_dangling(self): self.d['relations'][0]['to']='missing'; self.assertTrue(validate(self.d)[0])
    def test_confirmed(self): self.d['objects'][0]['evidence']=[]; self.assertTrue(validate(self.d)[0])
    def test_lines(self): self.d['objects'][0]['evidence'][0]['endLine']=99999; self.assertTrue(validate(self.d,ROOT)[0])
    def test_table(self): self.d['objects'][8]['details']['columns']['rows'][0].append('extra'); self.assertTrue(validate(self.d)[0])
    def test_bad_schema(self): del self.d['objects'][0]['name']; self.assertTrue(validate(self.d)[0])
    def test_diagram(self): self.d['diagrams'][0]['edges'][0]['to']='missing'; self.assertTrue(validate(self.d)[0])

    def trace_fixture(self):
        evidence = copy.deepcopy(self.d['objects'][0]['evidence'][0])
        return {
            'id': 'DG-trace-test', 'title': 'Trace test', 'kind': 'flow', 'display': 'trace',
            'nodes': [{'id': 'fact', 'label': 'Fact'}, {'id': 'task', 'label': 'Task', 'group': 'Attribution'}],
            'edges': [{
                'from': 'fact', 'to': 'task', 'label': 'Matches',
                'inspect': {
                    'condition': 'The employee matches the assignment.',
                    'fields': [{'name': 'employee_id', 'meaning': 'Assignment owner'}],
                    'evidence': [evidence],
                },
            }],
        }

    def test_trace_accepts_inspection_with_local_evidence(self):
        self.d['diagrams'].append(self.trace_fixture())
        self.assertEqual(validate(self.d, ROOT)[0], [])

    def test_trace_rejects_invalid_inspection_evidence(self):
        diagram = self.trace_fixture()
        diagram['edges'][0]['inspect']['evidence'][0]['endLine'] = 999999
        self.d['diagrams'].append(diagram)
        self.assertTrue(any('line range exceeds' in error for error in validate(self.d, ROOT)[0]))

    def test_trace_rejects_ambiguous_source_or_unlabelled_inspection(self):
        diagram = self.trace_fixture()
        del diagram['nodes'][1]['group']
        del diagram['edges'][0]['label']
        self.d['diagrams'].append(diagram)
        errors, _ = validate(self.d)
        self.assertTrue(any('one ungrouped source' in error for error in errors))
        self.assertTrue(any('requires a label' in error for error in errors))

if __name__=='__main__': unittest.main()
