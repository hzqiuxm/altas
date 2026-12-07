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
if __name__=='__main__': unittest.main()
