/* Evidence-aware graph projections and deterministic coordinate generation. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AtlasGraphModel = api;
})(globalThis, function () {
  'use strict';

  const nodeTypes = new Map([
    ['business_architecture', ['domain', '业务架构']],
    ['domain', ['domain', '业务领域']],
    ['capability', ['entity', '业务能力']],
    ['entity', ['entity', '业务对象']],
    ['architecture', ['module', '系统架构']],
    ['module', ['module', '功能模块']],
    ['workflow', ['flow', '核心业务流程']],
    ['state_machine', ['flow', '状态机']],
    ['rule', ['rule', '业务规则']],
    ['table', ['data', '数据库表']],
    ['api', ['api', 'API 接口']],
    ['implementation', ['code', '工程实现']],
    ['glossary', ['neutral', '业务术语']],
    ['metric', ['entity', '数据指标']],
    ['risk', ['risk', '技术风险']],
    ['requirement', ['module', '需求']],
    ['acceptance', ['entity', '验收条件']],
    ['aggregate', ['aggregate', '对象分组']]
  ]);
  const relationTypes = new Map([
    ['flow_to', ['流程', 'flow']],
    ['triggers', ['触发', 'trigger']],
    ['calls', ['调用', 'api']],
    ['depends_on', ['依赖', 'neutral']],
    ['writes', ['写入', 'data']],
    ['reads', ['读取', 'data']],
    ['implements', ['实现', 'api']],
    ['governs', ['约束', 'rule']],
    ['belongs_to', ['归属', 'neutral']],
    ['physical_fk', ['物理外键', 'data']],
    ['logical_ref', ['逻辑引用', 'data']],
    ['affects', ['影响', 'risk']],
    ['produces', ['产出', 'trigger']],
    ['contains', ['包含', 'neutral']],
    ['uses', ['使用', 'neutral']],
    ['defines', ['定义', 'rule']],
    ['references', ['引用', 'neutral']],
    ['documents', ['记录', 'neutral']],
    ['evidence_for', ['证据', 'neutral']]
  ]);
  const aliases = new Map([
    ['writes_to', 'writes'], ['reads_from', 'reads'], ['leads_to', 'flow_to'],
    ['precedes', 'flow_to'], ['invokes', 'calls']
  ]);
  const traceTypes = new Set([
    'flow_to', 'implements', 'governs', 'depends_on', 'calls', 'triggers', 'reads',
    'writes', 'produces', 'logical_ref', 'physical_fk', 'uses', 'defines', 'documents',
    'evidence_for'
  ]);
  const statusOrder = new Map([['confirmed', 0], ['inferred', 1], ['proposed', 2], ['unknown', 3]]);
  const modes = new Set(['overview', 'main_chain', 'trace', 'impact']);
  const directions = new Set(['both', 'incoming', 'outgoing']);
  const getStatus = edge => edge.status || 'unmarked';
  const compare = (a, b) => (a > b) - (a < b);
  const unique = values => [...new Set(values)];
  const present = value => new Set((Array.isArray(value) ? value : [value]).filter(v => v && v !== 'all'));
  const edgeKey = edge => JSON.stringify([edge.from, edge.to, edge.type]);
  const normalizeType = type => aliases.get(type) || type;
  const relationLabel = type => relationTypes.get(normalizeType(type))?.[0] || type || '关系';
  const relationKind = type => relationTypes.get(normalizeType(type))?.[1] || 'neutral';

  function nodePresentation(type) {
    const [kind, label] = nodeTypes.get(type) || ['neutral', type || '知识对象'];
    return {kind, label};
  }

  function evidenceStatistics(edges) {
    const counts = {total: edges.length, confirmed: 0, inferred: 0, unknown: 0, proposed: 0, unmarked: 0, withEvidence: 0};
    for (const edge of edges) {
      const status = getStatus(edge);
      counts[Object.hasOwn(counts, status) ? status : 'unmarked']++;
      if (edge.evidence?.length) counts.withEvidence++;
    }
    return {...counts, percent: counts.total ? counts.confirmed * 100 / counts.total : null};
  }

  function attachDiagramInspection(data, edges) {
    const matches = new Map();
    const keyOf = (from, to, label) => JSON.stringify([from, to, label]);
    for (const edge of edges.values()) {
      const key = keyOf(edge.from, edge.to, edge.label);
      matches.set(key, matches.has(key) ? undefined : edge);
    }
    for (const diagram of data.diagrams || []) {
      const objects = new Map(diagram.nodes.map(node => [node.id, node.objectId]));
      for (const edge of diagram.edges) {
        if (!edge.inspect) continue;
        const from = objects.get(edge.from);
        const to = objects.get(edge.to);
        if (!from || !to) continue;
        const match = matches.get(keyOf(from, to, edge.label));
        if (match && !match.inspect) match.inspect = edge.inspect;
      }
    }
  }

  function indexPaths(views, edges) {
    return views.flatMap(view => (view.mainPaths || []).map(path => {
      const relations = path.relations.map(ref => {
        const edge = edges.get(edgeKey(ref));
        return edge ? {...edge, pathDirection: ref.direction || 'forward'} : null;
      });
      if (!relations.length || relations.some(edge => !edge)) return null;
      const nodes = relations.map(edge => edge.pathDirection === 'reverse' ? [edge.to, edge.from] : [edge.from, edge.to]);
      if (nodes.some((pair, index) => index > 0 && nodes[index - 1][1] !== pair[0])) return null;
      return {
        id: path.id,
        title: path.title,
        viewId: view.id,
        evidence: path.evidence || [],
        nodeIds: [nodes[0][0], ...nodes.map(pair => pair[1])],
        relations
      };
    }).filter(Boolean));
  }

  function visitGraph(focus, maxDepth, scope, stepsAt) {
    const distances = new Map([[focus, 0]]);
    const parents = new Map();
    const traversed = new Map();
    const queue = [focus];
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const id = queue[cursor];
      const depth = distances.get(id);
      if (depth >= maxDepth) continue;
      for (const step of stepsAt(id)) {
        const {edge, next} = step;
        if (!scope.has(next)) continue;
        if (!traversed.has(edge.key) || !step.candidate) traversed.set(edge.key, step);
        if (distances.has(next)) continue;
        distances.set(next, depth + 1);
        parents.set(next, {from: id, step});
        queue.push(next);
      }
    }
    return {distances, parents, traversed, queue};
  }

  function pathTo(focus, destination, parents) {
    const nodeIds = [destination];
    const relations = [];
    let current = destination;
    while (current !== focus) {
      const parent = parents.get(current);
      if (!parent) return null;
      const step = parent.step;
      relations.push({
        ...step.edge, pathDirection: step.pathDirection, candidate: !!step.candidate,
        rationale: step.rationale
      });
      current = parent.from;
      nodeIds.push(current);
    }
    return {
      nodeId: destination, nodeIds: nodeIds.reverse(), relations: relations.reverse(),
      depth: relations.length, candidate: relations.some(edge => edge.candidate)
    };
  }

  function create(data, profile) {
    const nodes = new Map(data.objects.map(node => [node.id, node]));
    const incoming = new Map([...nodes.keys()].map(id => [id, []]));
    const outgoing = new Map([...nodes.keys()].map(id => [id, []]));
    const edges = new Map();
    for (const relation of data.relations) {
      if (!nodes.has(relation.from) || !nodes.has(relation.to)) continue;
      const key = edgeKey(relation);
      const semanticType = normalizeType(relation.type);
      edges.set(key, {...relation, key, semanticType});
    }
    attachDiagramInspection(data, edges);
    for (const edge of edges.values()) {
      incoming.get(edge.to).push(edge);
      outgoing.get(edge.from).push(edge);
    }
    const edgeOrder = (a, b) =>
      (statusOrder.get(a.status) ?? 4) - (statusOrder.get(b.status) ?? 4) || compare(a.key, b.key);
    incoming.forEach(list => list.sort(edgeOrder));
    outgoing.forEach(list => list.sort(edgeOrder));
    const typeOptions = unique([...edges.values()].map(edge => edge.semanticType)).sort(compare);
    const nodeTypeOptions = unique([...nodes.values()].map(node => node.type)).sort(compare);
    const views = profile?.views || [];
    const declaredPaths = indexPaths(views, edges);
    const rules = new Map((profile?.propagationRules || []).map(rule => [JSON.stringify([rule.type, rule.direction]), rule]));
    const score = id => (incoming.get(id)?.length || 0) + (outgoing.get(id)?.length || 0);

    function stepsAt(id, direction, predicate, impact) {
      const directionsToUse = direction === 'both' ? ['outgoing', 'incoming'] : [direction];
      const steps = [];
      for (const orientation of directionsToUse) {
        const reversed = orientation === 'incoming';
        const adjacent = reversed ? incoming.get(id) : outgoing.get(id);
        for (const edge of adjacent || []) {
          if (!predicate(edge)) continue;
          const next = reversed ? edge.from : edge.to;
          const pathDirection = reversed ? 'reverse' : 'forward';
          if (!impact || (orientation === 'outgoing' && edge.semanticType === 'affects')) {
            steps.push({edge, next, pathDirection});
          } else {
            const rule = rules.get(JSON.stringify([edge.type, orientation]));
            if (rule && edge.evidence?.length) {
              steps.push({edge, next, pathDirection, candidate: true, rationale: rule.rationale});
            }
          }
        }
      }
      return steps.sort((a, b) => Number(!!a.candidate) - Number(!!b.candidate) || edgeOrder(a.edge, b.edge));
    }

    function project(options = {}) {
      const mode = modes.has(options.mode) ? options.mode : 'overview';
      const direction = directions.has(options.direction) ? options.direction : 'both';
      const depth = Math.max(1, Math.min(6, Math.trunc(Number(options.depth) || 1)));
      const budget = Math.max(4, Math.min(40, Math.trunc(Number(options.budget) || 24)));
      const requestedTypes = present(options.relationTypes || options.relationType);
      const normalizedTypes = new Set([...requestedTypes].map(normalizeType));
      const requestedEvidence = present(options.evidenceStatuses || options.evidenceStatus);
      const requestedNodes = present(options.nodeTypes || options.nodeType);
      const requestedNodeStatus = present(options.nodeStatuses || options.nodeStatus);
      const needle = String(options.query || '').trim().toLocaleLowerCase();
      const strict = options.strict ?? mode === 'overview';
      const relationFilterActive = !!(normalizedTypes.size || requestedEvidence.size);
      const nodeFilterActive = !!(requestedNodes.size || requestedNodeStatus.size || needle);
      const view = views.find(item => item.id === options.viewId && item.mode === mode)
        || views.find(item => item.mode === mode);
      const relevantPaths = view
        ? declaredPaths.filter(path => path.viewId === view.id)
        : declaredPaths;
      const outsideView = nodes.has(options.focusId)
        && view?.objectIds?.length && !view.objectIds.includes(options.focusId);
      const scope = new Set(view?.objectIds?.length && !outsideView ? view.objectIds : nodes.keys());
      if (view?.rootId) scope.add(view.rootId);
      for (const path of relevantPaths) {
        if (mode === 'main_chain' || path.viewId === view?.id) path.nodeIds.forEach(id => scope.add(id));
      }
      if (nodes.has(options.focusId)) scope.add(options.focusId);
      const hints = new Map((view?.nodeHints || []).map(hint => [hint.objectId, hint]));
      const preferred = [...scope].sort((a, b) => score(b) - score(a) || compare(a, b))[0];
      const mainRoot = mode === 'main_chain' ? relevantPaths[0]?.nodeIds[0] : undefined;
      const rootId = nodes.has(options.focusId) ? options.focusId : view?.rootId || mainRoot || preferred;
      const focusId = mode === 'trace' || mode === 'impact' || options.focusId ? rootId : undefined;
      const linkFilter = edge =>
        (!normalizedTypes.size || normalizedTypes.has(edge.semanticType))
        && (!requestedEvidence.size || requestedEvidence.has(getStatus(edge)));
      const nodeFilter = node =>
        (!requestedNodes.size || requestedNodes.has(node.type))
        && (!requestedNodeStatus.size || requestedNodeStatus.has(node.status || 'unmarked'))
        && (!needle || [node.id, node.name, node.summary, node.type, nodePresentation(node.type).label, ...(node.tags || [])]
          .some(value => String(value || '').toLocaleLowerCase().includes(needle)));
      const acceptsTrace = edge =>
        mode !== 'trace' || requestedTypes.size || traceTypes.has(edge.semanticType)
        || nodes.get(edge.from)?.type === 'implementation' || nodes.get(edge.to)?.type === 'implementation'
        || nodes.get(edge.from)?.type === 'rule' || nodes.get(edge.to)?.type === 'rule';
      const pathIdsByEdge = new Map();
      const activePaths = relevantPaths.filter(path => path.nodeIds.every(id => scope.has(id)));
      for (const path of activePaths) {
        for (const edge of path.relations) {
          const key = edge.key;
          if (!pathIdsByEdge.has(key)) pathIdsByEdge.set(key, []);
          pathIdsByEdge.get(key).push(path.id);
        }
      }
      let walk;
      let candidates = scope;
      let baseEdges = [];
      let disconnected = false;
      let message = '';
      const impactPaths = new Map();

      if (mode === 'main_chain') {
        candidates = new Set(activePaths.flatMap(path => path.nodeIds));
        baseEdges = [...pathIdsByEdge.keys()].map(key => edges.get(key));
        if (!activePaths.length) message = '暂无已声明主链，可从专题图集查看原始流程图。';
      } else if (focusId) {
        const predicate = edge => linkFilter(edge) && acceptsTrace(edge);
        walk = visitGraph(focusId, depth, scope, id => stepsAt(id, direction, predicate, mode === 'impact'));
        candidates = new Set(walk.queue);
        baseEdges = mode === 'impact'
          ? [...walk.traversed.values()].map(step => step.edge)
          : [...edges.values()].filter(acceptsTrace);
        if (relationFilterActive) {
          const unfiltered = visitGraph(focusId, depth, scope, id => stepsAt(id, direction, acceptsTrace, mode === 'impact'));
          disconnected = unfiltered.queue.length > walk.queue.length;
        }
        if (mode === 'impact' && walk.queue.length <= 1) {
          message = '当前对象暂无匹配的显式影响关系或有证据的传播候选。';
        } else if (mode === 'trace' && walk.queue.length <= 1) {
          message = '当前对象在所选方向和深度内暂无匹配的追溯关系。';
        }
      } else {
        baseEdges = [...edges.values()];
        if (relationFilterActive) {
          candidates = new Set(baseEdges.filter(edge => linkFilter(edge) && scope.has(edge.from) && scope.has(edge.to))
            .flatMap(edge => [edge.from, edge.to]));
        }
      }

      const matchedIds = new Set([...candidates].filter(id => nodes.has(id) && nodeFilter(nodes.get(id))));
      let keptIds = new Set(candidates);
      if (nodeFilterActive) {
        if (strict) keptIds = matchedIds;
        else if (walk) {
          keptIds = new Set(focusId ? [focusId] : []);
          for (const id of matchedIds) {
            pathTo(focusId, id, walk.parents)?.nodeIds.forEach(pathId => keptIds.add(pathId));
          }
        } else if (mode === 'main_chain') {
          keptIds = new Set(activePaths.filter(path => path.nodeIds.some(id => matchedIds.has(id))).flatMap(path => path.nodeIds));
        } else {
          keptIds = new Set(matchedIds);
          for (const edge of baseEdges) {
            if (candidates.has(edge.from) && candidates.has(edge.to) && linkFilter(edge)
              && (matchedIds.has(edge.from) || matchedIds.has(edge.to))) {
              keptIds.add(edge.from);
              keptIds.add(edge.to);
            }
          }
        }
      }
      const allowedEdges = baseEdges.filter(edge => linkFilter(edge) && keptIds.has(edge.from) && keptIds.has(edge.to));
      const allowedKeys = new Set(allowedEdges.map(edge => edge.key));
      if (mode === 'main_chain') {
        disconnected = activePaths.some(path =>
          path.relations.some(edge => allowedKeys.has(edge.key)) && path.relations.some(edge => !allowedKeys.has(edge.key)))
          || (relationFilterActive && activePaths.length > 0 && allowedEdges.length === 0);
      }
      if (mode === 'impact' && walk) {
        for (const id of keptIds) {
          if (id === focusId) continue;
          const path = pathTo(focusId, id, walk.parents);
          if (path) impactPaths.set(id, path);
        }
      }
      if (nodeFilterActive && !matchedIds.size) message = '没有符合当前对象条件的结果。';
      else if (!message && !keptIds.size) message = '当前范围没有匹配的知识对象。';

      const pathNodes = new Set(activePaths.flatMap(path => path.nodeIds));
      const markNode = id => {
        const object = nodes.get(id);
        const hint = hints.get(id);
        return {
          ...object,
          kind: nodePresentation(object.type).kind,
          level: hint?.level || (pathNodes.has(id) || id === rootId ? 'primary' : 'secondary'),
          group: hint?.group,
          depth: walk?.distances.get(id),
          dimmed: nodeFilterActive && !matchedIds.has(id)
        };
      };
      let allNodes = [...keptIds].filter(id => nodes.has(id)).map(markNode);
      if (mode === 'main_chain' && allowedEdges.length) {
        const activeNodes = new Set(allowedEdges.flatMap(edge => [edge.from, edge.to]));
        allNodes = allNodes.map(node => ({
          ...node, dimmed: node.dimmed || (relationFilterActive && !activeNodes.has(node.id))
        }));
      }
      allNodes.sort((a, b) =>
        Number(b.id === rootId) - Number(a.id === rootId)
        || Number(a.dimmed) - Number(b.dimmed)
        || Number(b.level === 'primary') - Number(a.level === 'primary')
        || Number(a.level === 'evidence') - Number(b.level === 'evidence')
        || (a.depth ?? 0) - (b.depth ?? 0)
        || score(b.id) - score(a.id)
        || compare(a.id, b.id));
      const decorateEdge = edge => {
        const step = walk?.traversed.get(edge.key);
        return {
          ...edge,
          primary: pathIdsByEdge.has(edge.key),
          pathIds: pathIdsByEdge.get(edge.key) || [],
          candidate: mode === 'impact' && !!step?.candidate,
          rationale: mode === 'impact' ? step?.rationale : undefined
        };
      };
      const allEdges = allowedEdges.map(decorateEdge);
      const selected = applyBudget(allNodes, rootId, budget, options.expandedGroup, edges);
      const visibleIds = new Set(selected.nodes.filter(node => !node.aggregate).map(node => node.id));
      const visibleEdges = allEdges.filter(edge => visibleIds.has(edge.from) && visibleIds.has(edge.to));
      return {
        mode, nodes: selected.nodes, edges: visibleEdges, allNodes, allEdges,
        views, view, paths: activePaths, impactPaths, focusId, rootId, depth, disconnected, message,
        matchedCount: matchedIds.size, visibleCount: visibleIds.size,
        hiddenCount: allNodes.length - visibleIds.size, hiddenEdgeCount: allEdges.length - visibleEdges.length,
        groupedCount: selected.groupedCount, groupOptions: selected.groupOptions
      };
    }

    return {nodes, edges, incoming, outgoing, relationTypes: typeOptions, nodeTypes: nodeTypeOptions, views, project};
  }

  function applyBudget(allNodes, rootId, budget, expandedGroup, edges) {
    if (allNodes.length <= budget) return {nodes: allNodes, groupedCount: 0, groupOptions: []};
    const grouped = new Map();
    const domains = new Map();
    const typesById = new Map(allNodes.map(node => [node.id, node.type]));
    for (const edge of edges.values()) {
      if (edge.semanticType === 'belongs_to' && typesById.get(edge.to) === 'domain') {
        const previous = domains.get(edge.from);
        if (!previous || compare(edge.to, previous) < 0) domains.set(edge.from, edge.to);
      }
    }
    const byId = new Map(allNodes.map(node => [node.id, node]));
    const groupIdFor = node => node.group ? 'named:' + node.group
      : domains.has(node.id) ? 'domain:' + domains.get(node.id) : 'type:' + node.type;
    for (const node of allNodes) {
      const id = groupIdFor(node);
      const domain = byId.get(domains.get(node.id));
      if (!grouped.has(id)) grouped.set(id, {id, label: node.group || domain?.name || nodePresentation(node.type).label, members: []});
      grouped.get(id).members.push(node);
    }
    const groupOptions = [...grouped.values()].map(({id, label, members}) =>
      ({id, groupId: id, label, count: members.length, nodeIds: members.map(node => node.id)}))
      .sort((a, b) => b.count - a.count || compare(a.id, b.id));
    const active = grouped.get(expandedGroup);
    const first = byId.get(rootId) || allNodes[0];
    const included = new Map([[first.id, first]]);
    if (active) {
      for (const node of active.members.slice(0, budget - 1)) included.set(node.id, node);
    } else {
      const focusNeighbors = new Set();
      for (const edge of edges.values()) {
        if (edge.from === first.id) focusNeighbors.add(edge.to);
        if (edge.to === first.id) focusNeighbors.add(edge.from);
      }
      const reservedNodes = Math.max(4, Math.min(Math.ceil(budget * 0.65), budget - 1));
      const primary = allNodes.filter(node => node.level === 'primary');
      const neighborhood = allNodes.filter(node => focusNeighbors.has(node.id) && node.level !== 'evidence');
      for (const node of [...primary, ...neighborhood, ...allNodes]) {
        if (included.size >= reservedNodes) break;
        included.set(node.id, node);
      }
    }
    const hiddenGroups = [...grouped.values()].map(group => ({
      ...group, count: group.members.filter(node => !included.has(node.id)).length
    })).filter(group => group.count > 0)
      .sort((a, b) => b.count - a.count || compare(a.id, b.id));
    const aggregates = hiddenGroups.slice(0, budget - included.size).map(group => ({
      id: '@group:' + group.id, groupId: group.id, type: 'aggregate', kind: 'aggregate',
      name: group.label, summary: group.count + ' 个未展开对象', aggregate: true,
      count: group.count, depth: 2, level: 'secondary'
    }));
    return {
      nodes: [...included.values(), ...aggregates], groupOptions,
      groupedCount: aggregates.reduce((sum, node) => sum + node.count, 0)
    };
  }

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const radii = new Map([['flow', 28], ['risk', 18], ['domain', 11], ['aggregate', 12]]);

  function textWidth(value) {
    return [...String(value || '')].reduce((sum, char) => sum + (/[^\x00-\xFF]/.test(char) ? 13 : 7), 0);
  }

  function measure(node) {
    const primary = node.level === 'primary';
    const width = clamp(textWidth(node.name) + 48, node.aggregate ? 128 : 145, primary ? 188 : 172);
    const height = primary ? 58 : 52;
    return {...node, width, height, radius: radii.get(node.kind) || 8};
  }

  function groupedCoordinates(nodes, width, height) {
    const columns = Math.min(5, Math.max(1, Math.ceil(Math.sqrt(nodes.length * 1.35))));
    const rows = Math.ceil(nodes.length / columns);
    width = Math.max(width, columns * 204 + 35);
    height = Math.max(height, rows * 102 + 45);
    const sorted = [...nodes].sort((a, b) => compare(a.group || a.kind || '', b.group || b.kind || ''));
    sorted.forEach((node, index) => {
      const row = Math.floor(index / columns);
      const rowCount = Math.min(columns, nodes.length - row * columns);
      const column = index % columns;
      node.x = (width - (rowCount - 1) * (width / columns)) / 2 + column * (width / columns);
      node.y = (row + 0.5) * height / rows;
    });
    return {width, height, rings: []};
  }

  function radialCoordinates(nodes, rootId, width, height, impact) {
    const root = nodes.find(node => node.id === rootId) || nodes[0];
    const rest = nodes.filter(node => node !== root);
    const rings = [];
    if (!rest.length) {
      if (root) {
        root.x = width / 2;
        root.y = height / 2;
      }
      return {width, height, rings};
    }
    if (!impact && rest.length >= 9 && rest.length <= 16) {
      // Four close neighbors surround the hub while a wider orbit gives long labels their own space.
      width = Math.max(width, 870);
      height = Math.max(height, 506);
      root.x = width / 2;
      root.y = height / 2;
      const inner = [[0.5, 0.29], [0.73, 0.5], [0.5, 0.71], [0.27, 0.5]];
      const outer = [
        [0.125, 0.105], [0.375, 0.105], [0.625, 0.105], [0.875, 0.105],
        [0.875, 0.30], [0.875, 0.70], [0.875, 0.895], [0.625, 0.895],
        [0.375, 0.895], [0.125, 0.895], [0.125, 0.70], [0.125, 0.30]
      ];
      const farCount = rest.length - inner.length;
      rest.forEach((node, index) => {
        const pair = inner[index] || outer[Math.floor((index - inner.length) * outer.length / farCount)];
        node.x = pair[0] * width;
        node.y = pair[1] * height;
      });
      return {width, height, rings};
    }
    const groups = [];
    if (impact) {
      const byDepth = new Map();
      for (const node of rest) {
        const depth = Math.max(1, node.depth || 1);
        if (!byDepth.has(depth)) byDepth.set(depth, []);
        byDepth.get(depth).push(node);
      }
      groups.push(...[...byDepth].sort(([a], [b]) => a - b));
    } else {
      groups.push([1, rest.slice(0, rest.length <= 9 ? rest.length : 7)]);
      if (groups[0][1].length < rest.length) groups.push([2, rest.slice(groups[0][1].length)]);
    }
    const outerCount = groups[groups.length - 1][1].length;
    width = Math.max(width, 650 + Math.max(0, outerCount - 8) * 32, 410 + groups.length * 220);
    height = Math.max(height, 400 + Math.max(0, outerCount - 8) * 22, 200 + groups.length * 175);
    const position = () => {
      const x = width / 2, y = height / 2;
      root.x = x;
      root.y = y;
      rings.length = 0;
      groups.forEach(([depth, group], index) => {
        const distance = (index + 1) / groups.length;
        const rx = (width / 2 - 118) * distance, ry = (height / 2 - 46) * distance;
        const initial = group.length <= 2 ? Math.PI : -Math.PI / 2 + (index % 2 ? Math.PI / group.length : 0);
        rings.push({x, y, rx, ry, depth});
        group.forEach((node, step) => {
          const angle = initial + 2 * Math.PI * step / group.length;
          node.x = x + Math.cos(angle) * rx;
          node.y = y + Math.sin(angle) * ry;
        });
      });
    };
    position();
    // Increasing only the view box preserves ordering and avoids collisions on unusually dense rings.
    for (let attempt = 0; attempt < 7 && nodes.some((node, index) => nodes.slice(index + 1).some(other =>
      Math.abs(node.x - other.x) < (node.width + other.width) / 2 + 15
      && Math.abs(node.y - other.y) < (node.height + other.height) / 2 + 13)); attempt++) {
      width *= 1.18;
      height *= 1.18;
      position();
    }
    return {width, height, rings: impact ? rings : []};
  }

  function layerRanks(result, nodes) {
    const ranks = new Map();
    if (result.mode === 'main_chain' && result.paths.length) {
      const successors = new Map();
      const incoming = new Map();
      for (const path of result.paths) {
        path.nodeIds.forEach((id, index) => {
          if (!incoming.has(id)) incoming.set(id, 0);
          if (!successors.has(id)) successors.set(id, new Set());
          const from = path.nodeIds[index - 1];
          if (from && from !== id && !successors.get(from).has(id)) {
            successors.get(from).add(id);
            incoming.set(id, incoming.get(id) + 1);
          }
        });
      }
      const order = [...incoming.keys()].sort(compare);
      const ready = order.filter(id => incoming.get(id) === 0);
      const visited = new Set();
      while (visited.size < order.length) {
        // When declared walks contain a cycle, keep its closing edge as a visible back edge.
        const cycleStart = !visited.has(result.rootId) && incoming.has(result.rootId) ? result.rootId : order.find(id => !visited.has(id));
        const id = ready.shift() || cycleStart;
        if (visited.has(id)) continue;
        visited.add(id);
        if (!ranks.has(id)) ranks.set(id, 0);
        for (const next of successors.get(id)) {
          if (visited.has(next)) continue;
          ranks.set(next, Math.max(ranks.get(next) || 0, ranks.get(id) + 1));
          incoming.set(next, incoming.get(next) - 1);
          if (incoming.get(next) === 0) ready.push(next);
        }
      }
      return ranks;
    }
    const rootId = result.rootId;
    if (!rootId) return ranks;
    const adjacency = new Map(nodes.map(node => [node.id, []]));
    for (const edge of result.edges) {
      adjacency.get(edge.from)?.push({id: edge.to, delta: 1});
      adjacency.get(edge.to)?.push({id: edge.from, delta: -1});
    }
    if (!adjacency.has(rootId)) return ranks;
    const queue = [rootId];
    ranks.set(rootId, 0);
    for (let i = 0; i < queue.length; i++) {
      for (const neighbor of adjacency.get(queue[i]) || []) {
        if (ranks.has(neighbor.id)) continue;
        const level = ranks.get(queue[i]);
        const next = result.mode === 'trace' && level !== 0 ? level + Math.sign(level) : level + neighbor.delta;
        ranks.set(neighbor.id, next);
        queue.push(neighbor.id);
      }
    }
    return ranks;
  }

  function layeredCoordinates(result, nodes, width, height) {
    const ranks = layerRanks(result, nodes);
    const columns = new Map();
    for (const node of nodes) {
      const rank = ranks.get(node.id) ?? (node.id === result.rootId ? 0 : 1);
      if (!columns.has(rank)) columns.set(rank, []);
      columns.get(rank).push(node);
    }
    const levels = [...columns.keys()].sort((a, b) => a - b);
    const highest = Math.max(1, ...[...columns.values()].map(items => items.length));
    width = Math.max(width, levels.length * 201 + 35);
    height = Math.max(height, highest * 90 + 85);
    const dx = levels.length > 1 ? (width - 236) / (levels.length - 1) : 0;
    levels.forEach((rank, idx) => {
      const column = columns.get(rank);
      column.sort((a, b) => compare(a.group || '', b.group || '') || compare(a.id, b.id));
      const dy = Math.min(116, (height - 110) / Math.max(1, column.length - 1));
      const firstY = (height - (column.length - 1) * dy) / 2;
      column.forEach((node, i) => {
        node.x = levels.length === 1 ? width / 2 : 118 + idx * dx;
        node.y = firstY + i * dy;
      });
    });
    return {width, height, rings: []};
  }

  function rect(node, padding = 0) {
    return {
      x1: node.x - node.width / 2 - padding, x2: node.x + node.width / 2 + padding,
      y1: node.y - node.height / 2 - padding, y2: node.y + node.height / 2 + padding
    };
  }

  function crossesRect(a, b, box) {
    let entry = 0, exit = 1;
    for (const [start, end, min, max] of [[a.x, b.x, box.x1, box.x2], [a.y, b.y, box.y1, box.y2]]) {
      const d = end - start;
      if (!d) {
        if (start <= min || start >= max) return false;
        continue;
      }
      const first = (min - start) / d, second = (max - start) / d;
      entry = Math.max(entry, Math.min(first, second));
      exit = Math.min(exit, Math.max(first, second));
      if (entry >= exit) return false;
    }
    return true;
  }

  function anchor(node, toward, padding = 1) {
    const dx = toward.x - node.x, dy = toward.y - node.y;
    const scale = 1 / Math.max(Math.abs(dx) / (node.width / 2 + padding), Math.abs(dy) / (node.height / 2 + padding));
    if (!Number.isFinite(scale)) return {x: node.x, y: node.y};
    return {x: node.x + dx * scale, y: node.y + dy * scale};
  }

  const overlaps = (a, b) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
  const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const num = n => Math.round(n * 10) / 10;
  const point = p => num(p.x) + ' ' + num(p.y);

  function detour(a, b, boxes, geometry) {
    const xs = unique([a.x, b.x, 12, geometry.width - 12, ...boxes.flatMap(box => [box.x1 - 1, box.x2 + 1])]).sort((p, q) => p - q);
    const ys = unique([a.y, b.y, 12, geometry.height - 12, ...boxes.flatMap(box => [box.y1 - 1, box.y2 + 1])]).sort((p, q) => p - q);
    const stride = xs.length;
    const start = ys.indexOf(a.y) * stride + xs.indexOf(a.x);
    const end = ys.indexOf(b.y) * stride + xs.indexOf(b.x);
    const toPoint = index => ({x: xs[index % stride], y: ys[Math.floor(index / stride)]});
    const costs = new Map([[start, 0]]);
    const parents = new Map();
    const queue = [{index: start, cost: 0, priority: distance(a, b)}];
    while (queue.length) {
      queue.sort((p, q) => q.priority - p.priority);
      const current = queue.pop();
      if (costs.get(current.index) !== current.cost) continue;
      if (current.index === end) {
        const points = [];
        for (let index = end; index !== undefined; index = parents.get(index)) points.push(toPoint(index));
        points.reverse();
        return points.filter((p, index) => {
          const previous = points[index - 1], next = points[index + 1];
          return !previous || !next || !((previous.x === p.x && next.x === p.x) || (previous.y === p.y && next.y === p.y));
        }).slice(1, -1);
      }
      const col = current.index % stride, row = Math.floor(current.index / stride);
      const p = toPoint(current.index);
      for (const [column, line] of [[col - 1, row], [col + 1, row], [col, row - 1], [col, row + 1]]) {
        if (column < 0 || column >= stride || line < 0 || line >= ys.length) continue;
        const next = line * stride + column;
        const q = toPoint(next);
        if (boxes.some(box => crossesRect(p, q, box))) continue;
        const cost = current.cost + distance(p, q);
        if (cost >= (costs.get(next) ?? Infinity)) continue;
        costs.set(next, cost);
        parents.set(next, current.index);
        queue.push({index: next, cost, priority: cost + Math.abs(q.x - b.x) + Math.abs(q.y - b.y)});
      }
    }
    return null;
  }

  function route(a, b, boxes, offset, geometry) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const middle = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
    const length = Math.hypot(dx, dy);
    const offsets = offset ? [offset, offset * 1.5, offset * 2] : [0, 20, -20, 42, -42];
    const available = points => !points.some((end, index) =>
      index && boxes.some(box => crossesRect(points[index - 1], end, box)));
    const connect = waypoints => [
      anchor(a, waypoints[0] || b),
      ...waypoints,
      anchor(b, waypoints[waypoints.length - 1] || a, 3)
    ];
    for (const shift of offsets) {
      const paths = shift ? connect([{x: middle.x - dy / length * shift, y: middle.y + dx / length * shift}]) : connect([]);
      if (available(paths)) return paths;
    }
    const ys = unique(boxes.flatMap(box => [box.y1 - 9, box.y2 + 9]))
      .filter(y => y > 14 && y < geometry.height - 14).sort((p, q) => Math.abs(p - middle.y) - Math.abs(q - middle.y));
    const xs = unique(boxes.flatMap(box => [box.x1 - 9, box.x2 + 9]))
      .filter(x => x > 14 && x < geometry.width - 14).sort((p, q) => Math.abs(p - middle.x) - Math.abs(q - middle.x));
    const choose = [];
    for (const y of ys) choose.push(connect([{x: a.x + offset * 0.3, y}, {x: b.x + offset * 0.3, y}]));
    for (const x of xs) choose.push(connect([{x, y: a.y + offset * 0.3}, {x, y: b.y + offset * 0.3}]));
    const clear = choose.filter(available).sort((p, q) => pathLength(p) - pathLength(q))[0];
    if (clear) return clear;
    const waypoints = detour(a, b, boxes, geometry);
    return waypoints ? connect(waypoints)
      : connect([{x: middle.x - dy / length * offset, y: middle.y + dx / length * offset}]);
  }

  function pathLength(points) {
    return points.reduce((length, end, index) => length + (index ? distance(points[index - 1], end) : 0), 0);
  }

  function labelPosition(points, label, occupied, geometry) {
    const segments = points.slice(1).map((end, index) => {
      const start = points[index];
      return {start, end, length: distance(start, end)};
    }).sort((a, b) => b.length - a.length);
    const width = Math.min(114, textWidth(label) * 0.85 + 12);
    const fallback = {x: (points[0].x + points.at(-1).x) / 2, y: (points[0].y + points.at(-1).y) / 2};
    for (const {start, end} of segments) {
      for (const ratio of [0.5, 0.35, 0.65]) {
        for (const delta of [-10, 12, -19, 20, -34, 35, -45, 47]) {
          const x = start.x + (end.x - start.x) * ratio, y = start.y + (end.y - start.y) * ratio + delta;
          const box = {x1: x - width / 2, x2: x + width / 2, y1: y - 10, y2: y + 7};
          if (box.x1 < 4 || box.x2 > geometry.width - 4 || box.y1 < 4 || box.y2 > geometry.height - 4) continue;
          if (occupied.some(other => overlaps(box, other))) continue;
          occupied.push(box);
          return {x, y, hidden: false};
        }
      }
    }
    return {...fallback, hidden: true};
  }

  function layout(result, options = {}) {
    const nodes = result.nodes.map(measure);
    const width = Math.max(590, Number(options.width) || 860);
    const height = Math.max(390, Number(options.height) || 510);
    const hint = result.view?.layout;
    let geometry;
    if (hint === 'grouped' && result.mode === 'overview') geometry = groupedCoordinates(nodes, width, height);
    else if (result.mode === 'main_chain' || result.mode === 'trace' || (hint === 'layered' && result.mode === 'overview')) {
      geometry = layeredCoordinates(result, nodes, width, height);
    } else geometry = radialCoordinates(nodes, result.rootId, width, height, result.mode === 'impact');
    const byId = new Map(nodes.map(node => [node.id, node]));
    const groups = new Map();
    for (const edge of result.edges) {
      const key = JSON.stringify([edge.from, edge.to].sort(compare));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(edge);
    }
    const lane = new Map();
    for (const group of groups.values()) {
      group.sort((a, b) => compare(a.key, b.key));
      group.forEach((edge, index) => lane.set(edge.key, {
        index, shift: (index - (group.length - 1) / 2) * (edge.from < edge.to ? 22 : -22)
      }));
    }
    const occupied = nodes.map(node => rect(node, 4));
    const edges = [...result.edges].sort((a, b) => Number(b.primary) - Number(a.primary) || compare(a.key, b.key)).map(edge => {
      const a = byId.get(edge.from), b = byId.get(edge.to);
      if (!a || !b) return null;
      const location = lane.get(edge.key);
      let points, d;
      if (a === b) {
        const box = rect(a);
        const loop = 20 + location.index * 15;
        const rise = a.y > a.height / 2 + loop + 25 ? -1 : 1;
        const start = {x: box.x2 - 14, y: a.y + rise * a.height / 2};
        const end = {x: box.x2 + 3, y: a.y + rise * 3};
        const controlA = {x: box.x2 + loop, y: a.y + rise * (a.height / 2 + loop)};
        const controlB = {x: box.x2 + loop + 20, y: a.y + rise * 12};
        points = [start, controlA, controlB, end];
        d = 'M ' + point(start) + ' C ' + point(controlA) + ' ' + point(controlB) + ' ' + point(end);
      } else {
        const obstacles = nodes.filter(node => node !== a && node !== b).map(node => rect(node, 4));
        points = route(a, b, obstacles, location.shift, geometry);
        d = 'M ' + points.map(point).join(' L ');
      }
      const label = labelPosition(points, edge.label || relationLabel(edge.type), occupied, geometry);
      return {...edge, d, labelX: num(label.x), labelY: num(label.y), hideLabel: label.hidden};
    }).filter(Boolean);
    return {...geometry, nodes, edges};
  }

  return {create, layout, edgeKey, normalizeType, nodePresentation, relationLabel, relationKind, evidenceStatistics};
});
