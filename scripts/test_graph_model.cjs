'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  create, layout, edgeKey, relationLabel, relationKind, nodePresentation, evidenceStatistics
} = require('../assets/graph-model.js');

const evidence = [{kind: 'document', path: 'design.md', note: 'Design decision'}];
const object = (id, type = 'module', status = 'confirmed') => ({
  id, type, status, name: 'Object ' + id, summary: id, evidence: status === 'confirmed' ? evidence : []
});
const relation = (from, to, type, status, proof = false) => ({
  from, to, type, label: type, status, evidence: proof ? evidence : []
});
const ids = nodes => nodes.map(node => node.id).sort();
const checkout = require('../examples/m1-m3/project-knowledge.json');

test('semantic aliases preserve the raw triple and distinguish unknown node and edge types', () => {
  const data = {
    objects: [object('a'), object('b', 'plugin')],
    relations: [
      relation('a', 'b', 'writes_to', 'confirmed', true),
      relation('a', 'b', 'writes', 'inferred'),
      relation('b', 'a', 'example_link')
    ]
  };
  const model = create(data);
  const projection = model.project({relationType: 'writes_from'});
  const writes = model.project({relationType: 'writes_to'});
  assert.equal(projection.edges.length, 0);
  assert.deepEqual(writes.edges.map(edge => edge.type).sort(), ['writes', 'writes_to']);
  assert.equal(model.edges.size, 3);
  assert.equal(model.edges.get(edgeKey(data.relations[0])).semanticType, 'writes');
  assert.equal(relationLabel('example_link'), 'example_link');
  assert.equal(relationKind('example_link'), 'neutral');
  assert.deepEqual(nodePresentation('plugin'), {kind: 'neutral', label: 'plugin'});
});

test('cycle-safe BFS respects direction, relation state, depth, and matching node state', () => {
  const data = {
    objects: [object('a'), object('b'), object('c', 'table', 'unknown'), object('d')],
    relations: [
      relation('a', 'b', 'calls', 'confirmed', true),
      relation('b', 'c', 'calls', 'inferred'),
      relation('c', 'a', 'calls', 'unconfirmed'),
      relation('d', 'c', 'reads', 'confirmed', true)
    ]
  };
  const model = create(data);
  const outgoing = {mode: 'trace', focusId: 'a', direction: 'outgoing', depth: 2};
  assert.deepEqual(ids(model.project(outgoing).allNodes), ['a', 'b', 'c']);
  assert.deepEqual(ids(model.project({...outgoing, depth: 1}).allNodes), ['a', 'b']);
  const filtered = model.project({...outgoing, evidenceStatus: 'confirmed'});
  assert.deepEqual(ids(filtered.allNodes), ['a', 'b']);
  assert.equal(filtered.disconnected, true);
  assert.deepEqual(ids(model.project({...outgoing, direction: 'incoming'}).allNodes), ['a', 'b', 'c', 'd']);
  const context = model.project({...outgoing, nodeStatus: 'unknown'});
  assert.equal(context.matchedCount, 1);
  assert.deepEqual(ids(context.allNodes.filter(node => node.dimmed)), ['a', 'b']);
  const strict = model.project({...outgoing, nodeStatus: 'unknown', strict: true});
  assert.deepEqual(ids(strict.allNodes), ['c']);
  assert.equal(strict.edges.length, 0);
});

test('main mode only depicts declared path triples and reports an interrupted path', () => {
  const calls = relation('a', 'b', 'calls', 'confirmed', true);
  const reads = relation('c', 'b', 'reads', 'inferred');
  const data = {
    objects: [object('a'), object('b'), object('c')],
    relations: [calls, reads, relation('a', 'c', 'uses', 'confirmed', true)]
  };
  assert.equal(create(data).project({mode: 'main_chain'}).edges.length, 0);
  const paths = [{
    id: 'declared', title: 'Declared path',
    relations: [{from: 'a', to: 'b', type: 'calls'}, {from: 'c', to: 'b', type: 'reads', direction: 'reverse'}]
  }];
  const profile = {views: [{id: 'main', mode: 'main_chain', rootId: 'a', mainPaths: paths}]};
  const model = create(data, profile);
  const chain = model.project({mode: 'main_chain'});
  assert.deepEqual(chain.paths[0].nodeIds, ['a', 'b', 'c']);
  assert.equal(chain.paths[0].relations[1].pathDirection, 'reverse');
  assert.deepEqual(chain.edges.map(edge => [edge.from, edge.to]), [['a', 'b'], ['c', 'b']]);
  assert.ok(chain.edges.every(edge => edge.primary));
  const filtered = model.project({mode: 'main_chain', evidenceStatus: 'confirmed'});
  assert.equal(filtered.edges.length, 1);
  assert.equal(filtered.disconnected, true);
});

test('connected declared main paths share one left-to-right stage numbering', () => {
  const data = {
    objects: ['checkout', 'sync', 'fact', 'task', 'progress', 'commission'].map(id => object(id)),
    relations: [
      relation('checkout', 'sync', 'triggers'),
      relation('sync', 'fact', 'writes'),
      relation('fact', 'task', 'triggers'),
      relation('task', 'progress', 'writes'),
      relation('fact', 'commission', 'triggers')
    ]
  };
  const mainPaths = [
    {id: 'data', title: 'Fact', relations: data.relations.slice(0, 2)},
    {id: 'tasks', title: 'Tasks', relations: data.relations.slice(2, 4)},
    {id: 'commission', title: 'Commission', relations: data.relations.slice(-1)}
  ];
  const graph = create(data, {views: [{id: 'main', mode: 'main_chain', mainPaths}]});
  const geometry = layout(graph.project({mode: 'main_chain'}));
  const xs = new Map(geometry.nodes.map(node => [node.id, node.x]));
  assert.ok(data.relations.every(edge => xs.get(edge.from) < xs.get(edge.to)));
});

test('an explicit focus outside a curated overview can explore its real adjacent objects', () => {
  const data = {
    objects: ['a', 'b', 'c', 'd'].map(id => object(id)),
    relations: [relation('a', 'b', 'calls'), relation('c', 'd', 'calls')]
  };
  const graph = create(data, {views: [{id: 'overview', mode: 'overview', rootId: 'a', objectIds: ['a', 'b']}]});
  assert.deepEqual(ids(graph.project().allNodes), ['a', 'b']);
  assert.deepEqual(ids(graph.project({focusId: 'c'}).allNodes), ['c', 'd']);
  const context = graph.project({query: 'Object a', strict: false});
  assert.deepEqual(ids(context.allNodes), ['a', 'b']);
  assert.deepEqual(ids(context.allNodes.filter(node => node.dimmed)), ['b']);
});

test('impact only uses explicit outgoing effects or reviewed rule directions with evidence', () => {
  const data = {
    objects: [object('a'), object('b'), object('c'), object('d'), object('e')],
    relations: [
      relation('a', 'b', 'affects', 'inferred', true),
      relation('c', 'b', 'depends_on', 'confirmed', true),
      relation('d', 'b', 'depends_on', 'unknown'),
      relation('e', 'a', 'affects', 'confirmed', true)
    ]
  };
  const options = {mode: 'impact', focusId: 'a', depth: 2};
  const direct = create(data).project(options);
  assert.deepEqual(ids(direct.allNodes), ['a', 'b']);
  assert.equal(direct.impactPaths.get('b').candidate, false);
  const model = create(data, {
    propagationRules: [{type: 'depends_on', direction: 'incoming', rationale: 'Dependent consumer'}]
  });
  const projected = model.project(options);
  assert.deepEqual(ids(projected.allNodes), ['a', 'b', 'c']);
  assert.equal(projected.edges.find(edge => edge.from === 'c').candidate, true);
  const propagated = projected.impactPaths.get('c');
  assert.deepEqual(propagated.nodeIds, ['a', 'b', 'c']);
  assert.equal(propagated.depth, 2);
  assert.equal(propagated.candidate, true);
  assert.equal(propagated.relations[1].pathDirection, 'reverse');
  assert.equal(propagated.relations[1].rationale, 'Dependent consumer');
  assert.deepEqual(layout(projected).rings.map(ring => ring.depth), [1, 2]);
});

test('large graphs retain a full object index and report group counts without adding factual edges', () => {
  const objects = Array.from({length: 52}, (_, index) => object('n' + index, index % 2 ? 'api' : 'table'));
  const relations = objects.slice(1).map(node => relation('n0', node.id, 'calls', 'unknown'));
  const model = create({objects, relations});
  const overview = model.project({budget: 12});
  assert.equal(overview.allNodes.length, 52);
  assert.equal(overview.allEdges.length, 51);
  assert.ok(overview.nodes.length <= 12);
  assert.ok(overview.nodes.some(node => node.id === 'n0'));
  assert.ok(overview.nodes.some(node => node.aggregate));
  assert.equal(overview.hiddenCount + overview.visibleCount, 52);
  assert.equal(overview.groupedCount, overview.hiddenCount);
  assert.ok(overview.edges.every(edge => !edge.to.startsWith('@group:')));
  const api = overview.groupOptions.find(group => group.id === 'type:api');
  const expanded = model.project({budget: 12, expandedGroup: api.id});
  assert.equal(api.nodeIds.length, 26);
  assert.equal(expanded.allNodes.length, 52);
  assert.ok(expanded.nodes.every(node => node.aggregate || node.id === 'n0' || node.type === 'api'));
});

test('status arithmetic separates unmarked relations from explicitly unknown ones', () => {
  assert.deepEqual(evidenceStatistics([
    relation('a', 'b', 'writes', 'confirmed', true),
    relation('a', 'b', 'reads', 'unknown'),
    relation('b', 'a', 'uses'),
    relation('b', 'a', 'calls', 'inferred', true)
  ]), {
    total: 4, confirmed: 1, inferred: 1, unknown: 1, proposed: 0, unmarked: 1, withEvidence: 2, percent: 25
  });
  assert.equal(evidenceStatistics([]).percent, null);
});

test('case diagram inspection enriches an exact unique core edge without replacing its status', () => {
  const model = create(checkout);
  const diagramEdge = checkout.diagrams[0].edges[0];
  const core = [...model.edges.values()].find(edge => edge.from === diagramEdge.from && edge.to === diagramEdge.to);
  assert.equal(core.status, 'inferred');
  assert.deepEqual(core.inspect, diagramEdge.inspect);
  assert.equal(model.edges.size, checkout.relations.length);
  const duplicate = structuredClone(checkout);
  duplicate.relations.push({...duplicate.relations[0], type: 'unknown_alternative'});
  assert.equal(create(duplicate).edges.get(edgeKey(checkout.relations[0])).inspect, undefined);
});

test('layout is deterministic and preserves independently routed parallel, reverse, and self edges', () => {
  const data = {
    objects: ['a', 'b', 'c', 'd', 'e', 'f'].map(id => object(id)),
    relations: [
      relation('a', 'b', 'calls'), relation('a', 'b', 'writes'),
      relation('b', 'a', 'uses'), relation('a', 'a', 'reads'),
      relation('a', 'c', 'calls'), relation('a', 'd', 'calls'), relation('a', 'e', 'calls'),
      relation('a', 'f', 'calls')
    ]
  };
  const model = create(data);
  const result = model.project();
  const geometry = layout(result);
  assert.deepEqual(layout(result), geometry);
  assert.equal(geometry.edges.length, data.relations.length);
  assert.equal(new Set(geometry.edges.map(edge => edge.d)).size, data.relations.length);
  assert.ok(geometry.edges.some(edge => edge.from === edge.to && edge.d.includes(' C ')));
  assert.ok(geometry.edges.every(edge => !edge.d.includes('NaN')));
  for (const [index, node] of geometry.nodes.entries()) {
    assert.ok(node.x - node.width / 2 >= 0 && node.x + node.width / 2 <= geometry.width);
    assert.ok(node.y - node.height / 2 >= 0 && node.y + node.height / 2 <= geometry.height);
    assert.ok(geometry.nodes.slice(index + 1).every(other =>
      Math.abs(node.x - other.x) >= (node.width + other.width) / 2
      || Math.abs(node.y - other.y) >= (node.height + other.height) / 2));
  }
  const trace = layout(model.project({mode: 'trace', focusId: 'b', direction: 'incoming'}));
  assert.ok(trace.nodes.find(node => node.id === 'a').x < trace.nodes.find(node => node.id === 'b').x);
});

test('a 14-object radial overview fits the workbench without node overlap', () => {
  const objects = Array.from({length: 14}, (_, index) => ({
    ...object('service-' + index), name: '适合检查长标签间距的业务服务 ' + index
  }));
  const relations = objects.slice(1).map(node => relation(objects[0].id, node.id, 'calls', 'confirmed', true));
  const map = layout(create({objects, relations}).project(), {width: 880, height: 535});
  assert.equal(map.width, 880);
  assert.equal(map.height, 535);
  for (const [index, node] of map.nodes.entries()) {
    assert.ok(map.nodes.slice(index + 1).every(other =>
      Math.abs(node.x - other.x) >= (node.width + other.width) / 2
      || Math.abs(node.y - other.y) >= (node.height + other.height) / 2));
  }
});
