(() => {
  'use strict';

  const MODES = [
    ['overview', '全景', '◇'],
    ['main_chain', '主链', '↗'],
    ['trace', '追溯', '↶'],
    ['impact', '影响', '◎']
  ];
  const STATUS = {confirmed:'已确认', inferred:'合理推断', unknown:'待确认', proposed:'优化建议', unmarked:'未标注'};
  const DIAGRAMS = {architecture:'架构', domain:'领域', flow:'流程', sequence:'时序', state:'状态', er:'ER', dependency:'依赖', dataflow:'数据流'};
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const KNOWN_PARAMS = ['mode','focusId','selected','detailTab','depth','viewId','expandedGroup','query','relationType','evidenceStatus','nodeType','nodeStatus','direction','strict'];
  const icons = {
    domain:'M12 3 3 8v8l9 5 9-5V8z M3 8l9 5 9-5 M12 13v8',
    module:'M12 3 3 8l9 5 9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
    flow:'M3 4h6v5H3z M15 15h6v5h-6z M9 7h9v8',
    rule:'M12 3v16 M6 21h12 M4 8h16 M4 8l-3 7h6z M20 8l-3 7h6z',
    data:'M4 6c0-4 16-4 16 0v12c0 4-16 4-16 0z M4 6c0 4 16 4 16 0 M4 12c0 4 16 4 16 0',
    api:'m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18',
    code:'M5 3h9l5 5v13H5z M14 3v5h5 M8 12h8 M8 16h6',
    metric:'M3 4v16h18 M7 16v-4 M12 16V7 M17 16v-7',
    risk:'M12 3 2 20h20z M12 9v5 M12 17h.1',
    default:'M5 4h14v16H5z M8 8h8 M8 12h8 M8 16h5',
    aggregate:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'
  };
  const cameraByView = new Map();
  let lastGraphHash = '#graphs';

  function element(tag, css, text) {
    const node = document.createElement(tag);
    if (css) node.className = css;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function graphic(tag, attributes, text) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(text, action, css, title) {
    const control = element('button', css, text);
    control.type = 'button';
    control.onclick = action;
    if (title) {
      control.title = title;
      control.setAttribute('aria-label', title);
    }
    return control;
  }

  function actionLink(url, text, css) {
    const link = element('a', css, text);
    link.href = url;
    return link;
  }

  function labeledSelect(label, list, value, change, multiple = false) {
    const wrapper = element('label', 'kg-filter');
    const control = element('select');
    if (multiple) {
      control.multiple = true;
      control.size = 4;
    }
    const selected = new Set(Array.isArray(value) ? value : [value]);
    for (const [id, text] of list) {
      const option = element('option', '', text);
      option.value = id;
      option.selected = selected.has(id);
      control.append(option);
    }
    control.onchange = () => change(multiple ? Array.from(control.selectedOptions, item => item.value) : control.value);
    wrapper.append(element('span', '', label), control);
    return wrapper;
  }

  function symbol(kind, x, y) {
    const icon = graphic('svg', {class:'kg-node-icon', x, y, width:20, height:20, viewBox:'0 0 24 24', 'aria-hidden':'true'});
    icon.append(graphic('path', {d:icons[kind] || icons.default, fill:'none', stroke:'currentColor',
      'stroke-width':1.5, 'stroke-linecap':'round', 'stroke-linejoin':'round'}));
    return icon;
  }

  function wrapName(text, maxUnits, maxLines = 2) {
    const lines = [''];
    let units = 0;
    for (const character of text) {
      const weight = /[^\x00-\xff]/.test(character) ? 1 : .56;
      if (units + weight > maxUnits) {
        if (lines.length === maxLines) {
          lines[1] = Array.from(lines[1]).slice(0, -1).join('') + '…';
          break;
        }
        lines.push('');
        units = 0;
      }
      lines[lines.length - 1] += character;
      units += weight;
    }
    return lines;
  }

  function loadState() {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const input = Object.fromEntries(KNOWN_PARAMS.map(key => [key, params.get(key) || '']));
    const mode = MODES.some(([available]) => available === input.mode) ? input.mode : 'overview';
    return {...input, mode, depth:input.depth === '2' ? 2 : 1, strict:input.strict !== 'context',
      relationType:params.getAll('relationType'), nodeType:params.getAll('nodeType'), direction:input.direction || 'both'};
  }

  function locateInspection(data) {
    const candidates = new Map();
    for (const diagram of data.diagrams) {
      const via = new Map(diagram.nodes.map(node => [node.id, node.objectId]));
      for (const edge of diagram.edges) {
        if (!edge.inspect || !via.get(edge.from) || !via.get(edge.to) || !edge.label) continue;
        const key = JSON.stringify([via.get(edge.from), via.get(edge.to), edge.label]);
        const matches = candidates.get(key) || [];
        matches.push(edge.inspect);
        candidates.set(key, matches);
      }
    }
    const rawCounts = new Map();
    for (const edge of data.relations) {
      const key = JSON.stringify([edge.from, edge.to, edge.label]);
      rawCounts.set(key, (rawCounts.get(key) || 0) + 1);
    }
    return edge => {
      const key = JSON.stringify([edge.from, edge.to, edge.label]);
      const matches = candidates.get(key);
      return matches?.length === 1 && rawCounts.get(key) === 1 ? matches[0] : null;
    };
  }

  function mount(container, {data, profile, documentHref, renderDiagram, evidenceCard}) {
    const api = window.AtlasGraphModel;
    const model = api.create(data, profile);
    const findInspection = locateInspection(data);
    const state = loadState();
    const galleryMode = location.hash.split('?')[0] === '#graph-gallery';
    const root = element('section', 'kg-page');
    const hero = element('header', 'kg-hero');
    const breadcrumb = element('div', 'crumb');
    breadcrumb.append(actionLink('#home','项目全景'), document.createTextNode(' / '),
      galleryMode ? actionLink('#graphs','关系图谱') : document.createTextNode('关系图谱'));
    if (galleryMode) breadcrumb.append(document.createTextNode(' / 专题图集'));
    const title = element('div', 'kg-title-row');
    title.append(element('h1','kg-title',galleryMode ? '专题图集' : '关系图谱'));
    if (!galleryMode) title.append(element('span','kg-tag','V2'), element('span','kg-eyebrow','KNOWLEDGE GRAPH'));
    hero.append(breadcrumb, title, element('p','kg-description',galleryMode
      ? '查阅项目资料中的架构图、流程图和数据图。'
      : '从业务事实追到流程、规则和实现，沿关系查看证据。'));
    root.append(hero);
    container.append(root);
    if (galleryMode) {
      mountGallery(root, data.diagrams, renderDiagram);
      return;
    }

    const toolbar = element('div','kg-toolbar');
    const modes = element('nav','kg-modes');
    modes.setAttribute('aria-label','图谱模式');
    const filters = element('div','kg-filters');
    const primaryFilters = element('div','kg-primary-filters');
    const advanced = element('details','kg-advanced');
    advanced.append(element('summary','','更多筛选'));
    const advancedFields = element('div','kg-advanced-fields');
    advanced.append(advancedFields);
    const viewportControls = element('div','kg-viewport-controls');
    filters.append(primaryFilters, advanced);
    toolbar.append(modes, filters, viewportControls);

    const body = element('div','kg-body');
    const visual = element('div','kg-visual');
    const canvas = element('div','kg-canvas');
    const graph = graphic('svg',{class:'kg-svg', role:'group','aria-label':'知识图谱画布'});
    const statusLine = element('div','kg-status');
    const resultsMessage = element('span','kg-results-message');
    resultsMessage.setAttribute('role','status');
    const feedback = element('span','kg-feedback');
    feedback.setAttribute('role','status');
    const index = element('details','kg-index');
    const inspector = element('aside','kg-inspector');
    inspector.setAttribute('aria-label','节点或连线详情');
    const insights = element('section','kg-insights');
    const emptyCanvas = element('div','kg-canvas-empty');
    emptyCanvas.hidden = true;
    const legend = buildLegend(api);
    canvas.append(graph, legend, emptyCanvas);
    visual.append(canvas, statusLine, insights, index);
    statusLine.append(resultsMessage, feedback);
    body.append(visual, inspector);
    root.append(toolbar, body);
    let result;
    let drawing;
    let camera;
    let cameraId;
    let selected = state.selected;
    let detailTab = state.detailTab || 'knowledge';
    let drag;
    let suppressClick = false;
    const pickedNodes = new Map();
    const pickedEdges = new Map();
    const zoomText = element('output','kg-zoom','100%');

    function save(push = false) {
      const params = new URLSearchParams();
      for (const key of KNOWN_PARAMS) {
        const value = key === 'selected' ? selected : key === 'detailTab' ? detailTab : state[key];
        if (key === 'strict' && !value) params.set(key,'context');
        else if (Array.isArray(value)) value.forEach(item => params.append(key,item));
        else if (value && value !== true && !(key === 'direction' && value === 'both') && !(key === 'depth' && value === 1)) params.set(key,value);
      }
      const next = '#graphs?' + params.toString();
      lastGraphHash = next;
      if (location.hash !== next) history[push ? 'pushState' : 'replaceState'](null,'',next);
    }

    function set(key, value, push = true) {
      state[key] = value;
      if (key === 'mode') {
        state.viewId = '';
        if (['trace','impact'].includes(value) && model.nodes.has(selected)) state.focusId = selected;
        detailTab = value === 'impact' ? 'impact' : 'knowledge';
      }
      if (key !== 'expandedGroup') state.expandedGroup = '';
      render();
      save(push);
      if (key === 'mode') modes.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    }

    function select(key, tab = 'knowledge', reveal = false) {
      selected = key;
      detailTab = state.mode === 'impact' && result.impactPaths?.has(key) ? 'impact' : tab;
      showSelection();
      showInspector();
      save();
      if (reveal && matchMedia('(max-width: 1040px)').matches) inspector.scrollIntoView({block:'start'});
    }

    function graphAction(title, action) {
      return button(title, action, 'kg-action');
    }

    function focusObject(id, mode = state.mode) {
      state.focusId = id;
      state.expandedGroup = '';
      if (state.mode !== mode) state.viewId = '';
      state.mode = mode;
      selected = id;
      detailTab = 'knowledge';
      render(true);
      save(true);
    }

    function renderControls() {
      modes.replaceChildren(...MODES.map(([mode, label, glyph]) => {
        const control = button(glyph + ' ' + label, () => set('mode',mode),'kg-mode');
        control.dataset.mode = mode;
        control.setAttribute('aria-pressed',String(state.mode === mode));
        return control;
      }));
      const relationTypes = Array.from(model.relationTypes, type => [type,api.relationLabel(type)]);
      const relation = state.relationType[0] || '';
      const chosen = state.relationType.length > 1 ? '__multiple__' : relation;
      const relationOptions = [['','全部'],...relationTypes];
      if (chosen === '__multiple__') relationOptions.splice(1, 0, [chosen,'已多选']);
      const statuses = Object.entries(STATUS);
      primaryFilters.replaceChildren(
        labeledSelect('关系类型',relationOptions,chosen,value => {
          if (value !== '__multiple__') set('relationType',value ? [value] : []);
        }),
        labeledSelect('关系状态',[['','全部'],...statuses],state.evidenceStatus,value => set('evidenceStatus',value))
      );
      const tools = [
        labeledSelect('方向',[['both','双向'],['incoming','上游'],['outgoing','下游']],state.direction,value => set('direction',value)),
        labeledSelect('邻域',[['1','一跳'],['2','二跳']],String(state.depth),value => set('depth',Number(value))),
        labeledSelect('对象状态',[['','全部'],...statuses],state.nodeStatus,value => set('nodeStatus',value)),
        labeledSelect('匹配方式',[['matching','仅匹配对象'],['context','保留路径上下文']],state.strict ? 'matching' : 'context',value => set('strict',value === 'matching'))
      ];
      const types = Array.from(new Set(data.objects.map(node => node.type)),type => [type,api.nodePresentation(type).label]);
      if (types.length) tools.push(labeledSelect('对象类型（可多选）',types,state.nodeType,value => set('nodeType',value),true));
      if (relationTypes.length) tools.push(labeledSelect('关系类型（可多选）',relationTypes,state.relationType,value => set('relationType',value),true));
      const views = (result.views || []).filter(view => view.mode === state.mode);
      if (views.length > 1) tools.push(labeledSelect('图谱方案',views.map(view => [view.id,view.title]),
        result.view?.id,value => set('viewId',value)));
      tools.push(button('清除筛选',() => {
        Object.assign(state,{nodeType:[],relationType:[],evidenceStatus:'',nodeStatus:'',query:'',direction:'both',strict:true});
        searchInput.value = '';
        set('expandedGroup','');
      },'kg-action'));
      advancedFields.replaceChildren(...tools);
    }

    function showSelection() {
      const selectedEdge = model.edges.get(selected);
      const linkedIds = new Set(selectedEdge ? [selectedEdge.from, selectedEdge.to] : []);
      for (const [key, node] of pickedNodes) {
        node.classList.toggle('is-selected',key === selected);
        node.classList.toggle('is-related',linkedIds.has(key));
        node.setAttribute('aria-pressed',String(key === selected));
      }
      for (const [key, edge] of pickedEdges) {
        edge.classList.toggle('is-selected',key === selected);
        edge.setAttribute('aria-pressed',String(key === selected));
      }
      graph.classList.toggle('has-selected-edge',Boolean(selectedEdge));
    }

    function fit(reset = false) {
      if (reset || !camera) camera = {zoom:1,x:0,y:0};
      cameraByView.set(cameraId,{...camera});
      if (!drawing) return;
      const width = drawing.width / camera.zoom;
      const height = drawing.height / camera.zoom;
      graph.setAttribute('viewBox',[camera.x, camera.y, width,height].join(' '));
      graph.classList.toggle('kg-zoomed-out',camera.zoom < .78);
      zoomText.textContent = Math.round(camera.zoom * 100) + '%';
    }

    function zoom(factor, anchorX = .5, anchorY = .5) {
      if (!drawing) return;
      const next = Math.max(.52,Math.min(4,camera.zoom*factor));
      const difference = 1/camera.zoom - 1/next;
      camera.x += drawing.width * difference * anchorX;
      camera.y += drawing.height * difference * anchorY;
      camera.zoom = next;
      fit();
    }

    function activate(group, handler) {
      group.setAttribute('role','button');
      group.setAttribute('tabindex','0');
      group.onclick = event => {
        if (suppressClick) return;
        event.stopPropagation();
        handler();
      };
      group.onkeydown = event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        handler();
      };
    }

    function renderEdges() {
      const layer = graphic('g',{class:'kg-edges'});
      const defs = graphic('defs',{});
      const marker = graphic('marker',{id:'kg-arrow', viewBox:'0 0 8 8',markerWidth:7,markerHeight:7,refX:7,refY:4,
        orient:'auto',markerUnits:'userSpaceOnUse'});
      marker.append(graphic('path',{d:'M0 0L8 4L0 8z',fill:'context-stroke'}));
      defs.append(marker);
      layer.append(defs);
      for (const edge of drawing.edges) {
        const type = edge.semanticType || api.normalizeType(edge.type);
        const label = edge.label || api.relationLabel(type);
        const group = graphic('g',{class:'kg-edge','data-type':type,'data-status':edge.status || 'unmarked',
          'aria-label':(model.nodes.get(edge.from)?.name || edge.from)+' → '+(model.nodes.get(edge.to)?.name || edge.to)+'，'+label});
        if (edge.primary) group.classList.add('is-primary');
        if (edge.dimmed) group.classList.add('is-dimmed');
        const points = {d:edge.d};
        group.append(graphic('title',{},label),graphic('path',{...points,class:'kg-edge-path','marker-end':'url(#kg-arrow)'}),
          graphic('path',{...points,class:'kg-edge-hit'}));
        if (!edge.hideLabel && Number.isFinite(edge.labelX) && Number.isFinite(edge.labelY)) {
          const shortLabel = Array.from(label).slice(0,12).join('')+(Array.from(label).length > 12 ? '…' : '');
          group.append(graphic('text',{class:'kg-edge-label',x:edge.labelX,y:edge.labelY,'text-anchor':'middle'},shortLabel));
        }
        activate(group,() => select(edge.key,'knowledge',true));
        layer.append(group);
        pickedEdges.set(edge.key,group);
      }
      return layer;
    }

    function renderNodes() {
      const layer = graphic('g',{class:'kg-nodes'});
      for (const node of drawing.nodes) {
        const {kind,label} = node.aggregate ? {kind:'aggregate',label:'对象分组'} : api.nodePresentation(node.type);
        const group = graphic('g',{class:'kg-node','data-kind':kind,transform:'translate('+node.x+' '+node.y+')',
          'aria-label':node.name+'，'+label});
        if (node.level === 'primary') group.classList.add('is-primary');
        if (node.dimmed) group.classList.add('is-dimmed');
        if (node.id === result.focusId) group.classList.add('is-focused');
        const left = -node.width/2;
        const top = -node.height/2;
        group.append(graphic('title',{},node.name),
          graphic('rect',{class:'kg-node-box',x:left,y:top,width:node.width,height:node.height,rx:node.radius}),
          symbol(kind,left+10,-10));
        const textX = left+38;
        const codeName = node.name.match(/^(.+?) · ([\x21-\x7e]+)$/);
        const lines = wrapName(codeName ? codeName[1] : node.name,Math.max(5,(node.width-48)/14));
        for (const [index,line] of lines.entries()) {
          group.append(graphic('text',{class:'kg-node-label',x:textX,y:lines.length === 2 ? -11+14*index : -2},line));
        }
        const subtitle = codeName ? wrapName(codeName[2],(node.width-48)/10.5,1)[0] :
          (node.aggregate ? node.count+' 个对象' : label);
        group.append(graphic('text',{class:'kg-node-type',x:textX,y:lines.length === 2 ? 20 : 15},subtitle));
        activate(group,() => node.aggregate ? set('expandedGroup',node.groupId) : select(node.id,'knowledge',true));
        layer.append(group);
        pickedNodes.set(node.id,group);
      }
      return layer;
    }

    function renderCanvas(reset) {
      const previous = cameraId;
      cameraId = [state.mode,result.view?.id || '',result.focusId || ''].join('/');
      const newDrawing = api.layout(result,{width:1000,height:560});
      if (reset || previous !== cameraId || !camera) {
        camera = cameraByView.get(cameraId);
        if (!camera) {
          const narrow = matchMedia('(max-width: 600px)').matches;
          const zoom = narrow ? 1.6 : 1;
          const center = (dimension, offset = .5) => dimension * (1-1/zoom) * offset;
          camera = {zoom,x:center(newDrawing.width,state.mode === 'main_chain' ? 0 : .5),y:center(newDrawing.height)};
        }
      }
      drawing = newDrawing;
      pickedNodes.clear();
      pickedEdges.clear();
      const guides = graphic('g',{class:'kg-guides','aria-hidden':'true'});
      for (const ring of drawing.rings || []) {
        guides.append(graphic('ellipse',{cx:ring.x,cy:ring.y,rx:ring.rx,ry:ring.ry,'data-depth':ring.depth}));
      }
      graph.replaceChildren(guides,renderEdges(),renderNodes());
      const note = result.message || (!drawing.nodes.length ? '当前筛选没有匹配对象。' : '');
      emptyCanvas.hidden = !note;
      emptyCanvas.textContent = note;
      emptyCanvas.classList.toggle('is-notice',Boolean(drawing.nodes.length));
      fit();
      showSelection();
    }

    function relationButton(edge, around) {
      const outward = edge.from === around;
      const other = model.nodes.get(outward ? edge.to : edge.from);
      const item = graphAction((outward ? '→ ' : '← ') + (other?.name || '') + ' · ' + (edge.label || api.relationLabel(edge.type)),
        () => select(edge.key,'knowledge'));
      item.classList.add('kg-relation-row');
      item.append(element('small','',STATUS[edge.status || 'unmarked']));
      return item;
    }

    function showEvidence(evidence) {
      return evidence.length ? evidence.map(evidenceCard) : [element('p','kg-note','当前记录未提供证据。')];
    }

    function nodeKnowledge(node) {
      const relations = new Map();
      for (const edge of [...(model.incoming.get(node.id) || []),...(model.outgoing.get(node.id) || [])]) {
        relations.set(edge.key,edge);
      }
      const groups = new Map();
      for (const edge of relations.values()) {
        const other = model.nodes.get(edge.from === node.id ? edge.to : edge.from);
        const kind = other ? api.nodePresentation(other.type).label : '其他对象';
        if (!groups.has(kind)) groups.set(kind,[]);
        groups.get(kind).push(edge);
      }
      if (!groups.size) return [element('p','kg-note','该对象暂无核心关系。')];
      return Array.from(groups,([label,edges],index) => {
        const group = element('details','kg-related-group');
        if (!index) group.open = true;
        group.append(element('summary','',label+'（'+edges.length+'）'),...edges.map(edge => relationButton(edge,node.id)));
        return group;
      });
    }

    function impactDetails(node) {
      const candidates = result.impactPaths instanceof Map ? result.impactPaths.get(node.id) : null;
      if (state.mode !== 'impact') {
        return [element('p','kg-note','从此对象查看显式影响和有规则支持的候选路径。'),
          graphAction('以此对象分析影响',() => focusObject(node.id,'impact'))];
      }
      if (node.id === result.focusId && result.impactPaths.size) {
        const paths = [...result.impactPaths];
        const proposalCount = paths.filter(([,path]) => path.candidate).length;
        return [element('p','kg-note','显式影响 '+(paths.length-proposalCount)+' · 候选影响 '+proposalCount),
          ...paths.map(([id,path]) => graphAction((path.candidate ? '候选 · ' : '显式 · ')+model.nodes.get(id).name,
            () => select(id,'impact',true)))];
      }
      if (!candidates) return [element('p','kg-note','当前范围没有可追溯的影响路径。')];
      const chain = candidates.nodeIds.map(id => model.nodes.get(id)?.name || id).join(' → ');
      const explanation = candidates.candidate ? '按配置传播的候选影响，需复核' : '沿显式影响关系追溯';
      return [element('p','kg-note',explanation),element('p','kg-path',chain),...candidates.relations.map(edge => {
        const line = element('p','kg-note',(edge.pathDirection === 'reverse' ? '逆向 ' : '正向 ') +
          (edge.label || api.relationLabel(edge.type)) + ' · ' + STATUS[edge.status || 'unmarked']);
        if (edge.rationale) line.append(document.createTextNode(' · '+edge.rationale));
        return line;
      })];
    }

    function createTabs(spec, content) {
      const tabs = element('div','kg-tabs');
      tabs.setAttribute('role','group');
      tabs.setAttribute('aria-label','详情内容');
      if (!spec.some(([id]) => id === detailTab)) detailTab = spec[0][0];
      for (const [id,label,items] of spec) {
        const control = button(label,() => {
          detailTab = id;
          showInspector();
          save();
          inspector.querySelector('[data-detail-tab="'+id+'"]')?.focus();
        });
        control.dataset.detailTab = id;
        control.setAttribute('aria-pressed',String(id === detailTab));
        tabs.append(control);
        if (id === detailTab) content.append(...items());
      }
      return tabs;
    }

    function smallStatus(status) {
      const chip = element('span','kg-chip',STATUS[status || 'unmarked']);
      chip.dataset.status = status || 'unmarked';
      return chip;
    }

    function stat(label, number, total) {
      const tile = element('div','kg-stat');
      tile.append(element('span','',label),element('strong','',number),element('small','','全局 '+total));
      return tile;
    }

    function showInspector() {
      const node = model.nodes.get(selected);
      const edge = result.allEdges.find(item => item.key === selected) || model.edges.get(selected);
      const top = element('div','kg-inspector-head');
      const topic = node ? '节点详情' : edge ? '关系详情' : '图谱详情';
      top.append(element('h2','',topic),element('span','','DETAILS'));
      if (node || edge) top.append(button('×',() => select(''),'kg-close','清除选择'));
      inspector.replaceChildren(top);
      inspector.hidden = !node && !edge;
      if (!node && !edge) {
        return;
      }
      const content = element('div','kg-inspector-content');
      const chips = element('div','kg-chips');
      const actions = element('div','kg-actions');
      if (node) {
        const {label,kind} = api.nodePresentation(node.type);
        const heading = element('div','kg-inspector-title');
        const icon = graphic('svg',{viewBox:'0 0 24 24',width:23,height:23,class:'kg-inspector-icon','data-kind':kind,'aria-hidden':'true'});
        icon.append(graphic('path',{d:icons[kind] || icons.default,fill:'none',stroke:'currentColor','stroke-width':1.5,'stroke-linecap':'round','stroke-linejoin':'round'}));
        heading.append(icon,element('h3','',node.name));
        chips.append(element('span','kg-chip',label),smallStatus(node.status),element('code','kg-chip',node.id));
        if (result.focusId === node.id) chips.append(element('span','kg-chip','探索焦点'));
        inspector.append(heading,chips,element('p','kg-summary',node.summary));
        const stats = element('div','kg-stats');
        stats.append(
          stat('↑ 可见入边',result.edges.filter(edge => edge.to === node.id).length,(model.incoming.get(node.id) || []).length),
          stat('↓ 可见出边',result.edges.filter(edge => edge.from === node.id).length,(model.outgoing.get(node.id) || []).length)
        );
        inspector.append(stats,createTabs([
          ['knowledge','关联知识',() => nodeKnowledge(node)],
          ['evidence','证据详情',() => showEvidence(node.evidence)],
          ['impact','影响分析',() => impactDetails(node)]
        ],content),content);
        actions.append(graphAction('聚焦邻域',() => focusObject(node.id,state.mode === 'main_chain' ? 'trace' : state.mode)),
          actionLink(documentHref(node.id),'打开文档 ↗','kg-action'));
        if (result.focusId && state.focusId) actions.append(graphAction('清除焦点',() => set('focusId','')));
      } else {
        const rawType = edge.type;
        const detail = findInspection(edge);
        inspector.append(element('h3','kg-inspector-title',edge.label || api.relationLabel(rawType)));
        chips.append(element('span','kg-chip',api.relationLabel(rawType)),element('code','kg-chip',rawType),smallStatus(edge.status));
        inspector.append(chips);
        const endpoints = element('div','kg-endpoints');
        for (const key of [edge.from,edge.to]) {
          if (endpoints.childElementCount) endpoints.append(element('span','','↓'));
          endpoints.append(graphAction(model.nodes.get(key)?.name || key,() => select(key)));
        }
        inspector.append(endpoints);
        function explainEdge() {
          const candidate = edge.candidate ? [element('p','kg-note','候选影响 · '+(edge.rationale || '依据配置的传播规则。'))] : [];
          if (!detail) return [...candidate,element('p','kg-note','箭头遵循知识数据中的起点到终点。')];
          const fields = element('dl','kg-fields');
          for (const field of detail.fields) fields.append(element('dt','',field.name),element('dd','',field.meaning));
          return [...candidate,element('h4','','匹配条件'),element('p','kg-note',detail.condition),
            element('h4','','关联字段'),fields];
        }
        function edgeEvidence() {
          const evidence = new Map();
          for (const source of [...(edge.evidence || []),...(detail?.evidence || [])]) {
            const key = JSON.stringify([source.kind,source.path,source.symbol,source.startLine,source.endLine,source.revision,source.note]);
            evidence.set(key,source);
          }
          return showEvidence(Array.from(evidence.values()));
        }
        inspector.append(createTabs([['knowledge',detail ? '匹配条件' : '关系说明',explainEdge],
          ['evidence','证据详情',edgeEvidence]],content),content);
      }
      if (actions.childElementCount) inspector.append(actions);
    }

    function showInsights() {
      const cards = element('div','kg-insight-cards');
      const buildCard = (name, content, kind = '') => {
        const card = element('article','kg-insight');
        card.dataset.kind = kind;
        card.append(element('h3','',name),...content);
        return card;
      };
      const paths = result.paths || [];
      const describePath = path => element('p','kg-note',
        path.title+' · '+(path.nodeIds || []).map(id => model.nodes.get(id)?.name || id).join(' → '));
      const pathContent = paths.length ? paths.slice(0,2).map(describePath) :
        [element('p','kg-note','当前视图暂无已声明的业务主链。')];
      if (paths.length > 2) {
        const morePaths = element('details','kg-insight-note');
        morePaths.append(element('summary','','其余 '+(paths.length-2)+' 条主链分支'),...paths.slice(2).map(describePath));
        pathContent.push(morePaths);
      }
      const risk = result.allNodes.filter(node => node.type === 'risk');
      const warnings = (result.view?.insights || []).filter(item => item.kind === 'risk');
      const riskContent = warnings.map(item => {
        const box = element('details','kg-insight-note');
        box.append(element('summary','',STATUS[item.status || 'unmarked']+' · '+item.text),
          ...(item.evidence || []).map(evidenceCard));
        return box;
      });
      if (!riskContent.length) {
        riskContent.push(...risk.slice(0,3).map(node => graphAction(node.name,() => select(node.id))));
      }
      if (!riskContent.length) riskContent.push(element('p','kg-note','当前范围未提供风险分析。'));
      const evidence = api.evidenceStatistics(result.edges);
      const evidenceContent = [element('strong','kg-evidence-percent',evidence.total ? String(Math.round(evidence.percent*10)/10)+'%' : '不适用'),
        element('p','kg-note',evidence.confirmed+' / '+evidence.total+' 条可见关系已确认')];
      if (evidence.total) {
        const meter = element('progress','kg-evidence-meter');
        meter.max = evidence.total;
        meter.value = evidence.confirmed;
        meter.setAttribute('aria-label','可见关系已确认数量');
        evidenceContent.push(meter);
      }
      cards.append(buildCard('主链路径',pathContent,'main'),buildCard('风险提示',riskContent,'risk'),
        buildCard('证据概况',evidenceContent,'evidence'));
      insights.replaceChildren(element('h2','','关键洞察'),cards);
    }

    function showIndex() {
      const open = index.open;
      const heading = element('summary','','对象与关系列表 · '+result.allNodes.length+' 个对象');
      const search = element('input','kg-search');
      search.type = 'search';
      search.placeholder = '搜索全部对象、规则与接口';
      search.setAttribute('aria-label','搜索全部对象');
      const list = element('div','kg-index-list');
      const table = element('div','kg-table-wrap');
      const controls = element('div','kg-index-controls');
      const clear = button('返回分组',() => set('expandedGroup',''),'kg-action');
      clear.hidden = !state.expandedGroup;
      controls.append(search, clear, actionLink('#graph-gallery','专题图集 ↗','kg-action'));
      const status = {nodes:true, all:false};
      const all = button('查看项目全部对象',() => {
        status.all = !status.all;
        all.textContent = status.all ? '查看当前范围' : '查看项目全部对象';
        indexRows();
      },'kg-action');
      const exact = new Set(result.allNodes.map(node => node.id));
      const rest = data.objects.filter(node => !exact.has(node.id));
      function indexRows() {
        const query = search.value.trim().toLowerCase();
        const hits = query ? [...result.allNodes,...rest].filter(node =>
          [node.id,node.name,node.summary,node.type].some(value => String(value).toLowerCase().includes(query)))
          : status.all ? [...result.allNodes,...rest] : result.allNodes;
        if (!status.nodes) {
          const htmlTable = element('table');
          const header = htmlTable.createTHead().insertRow();
          for (const name of ['起点','关系','终点','证据状态']) header.append(element('th','',name));
          const content = htmlTable.createTBody();
          const names = id => model.nodes.get(id)?.name || id;
          for (const edge of result.allEdges) {
            const figures = [names(edge.from),edge.label || api.relationLabel(edge.type),names(edge.to),STATUS[edge.status || 'unmarked']];
            if (query && !figures.join(' ').toLowerCase().includes(query)) continue;
            const row = content.insertRow();
            for (const [position,value] of figures.entries()) {
              const cell = row.insertCell();
              if (position === 1) cell.append(graphAction(value,() => select(edge.key,'knowledge',true)));
              else cell.textContent = value;
            }
          }
          table.replaceChildren(htmlTable);
          return;
        }
        list.replaceChildren(...hits.map(node => graphAction(node.name+' · '+api.nodePresentation(node.type).label,
          () => focusObject(node.id,state.mode === 'main_chain' ? 'trace' : state.mode))));
        if (!hits.length) list.append(element('p','kg-note','没有匹配的对象。'));
      }
      const toggle = button('查看关系表',() => {
        status.nodes = !status.nodes;
        all.hidden = !status.nodes;
        list.hidden = !status.nodes;
        table.hidden = status.nodes;
        toggle.textContent = status.nodes ? '查看关系表' : '查看对象列表';
        indexRows();
      },'kg-action');
      table.hidden = true;
      controls.append(toggle,all);
      search.oninput = indexRows;
      index.replaceChildren(heading,controls,list,table);
      if (open) index.open = true;
      indexRows();
    }

    function render(reset = false) {
      feedback.textContent = '';
      result = model.project(state);
      if (!selected && !state.selected && !location.hash.includes('selected=')) {
        selected = result.focusId || result.rootId || result.nodes.find(node => !node.aggregate)?.id || '';
      }
      renderControls();
      renderCanvas(reset);
      showInspector();
      showInsights();
      if (index.open) showIndex();
      else index.replaceChildren(element('summary','','对象与关系列表 · '+result.allNodes.length+' 个对象'));
      const visible = result.nodes.filter(node => !node.aggregate).length;
      const matching = result.matchedCount ?? result.allNodes.length;
      const omitted = result.hiddenCount || 0;
      const info = ['显示 '+visible+' / '+matching+' 个对象',result.edges.length+' 条连线'];
      if (omitted) info.push(omitted+' 个对象未展开');
      if (result.groupedCount) info.push(result.groupedCount+' 个对象已分组');
      if (result.hiddenEdgeCount) info.push(result.hiddenEdgeCount+' 条关系见列表');
      if (result.disconnected) info.push('筛选后部分主链断开');
      if (state.query) info.push('搜索 '+state.query);
      resultsMessage.textContent = info.join(' · ');
    }

    const zoomGroup = element('div','kg-zoom-controls');
    zoomGroup.append(button('−',() => zoom(.8),'','缩小图谱'),zoomText,button('+',() => zoom(1.25),'','放大图谱'));
    const searchInput = element('input','kg-search kg-workspace-search');
    searchInput.type = 'search';
    searchInput.placeholder = '筛选图谱';
    searchInput.value = state.query;
    searchInput.setAttribute('aria-label','筛选图谱对象');
    searchInput.oninput = () => set('query',searchInput.value,false);
    const exports = element('details','kg-export');
    exports.append(element('summary','','导出'),button('SVG',() => exportCurrent('svg')),button('PNG',() => exportCurrent('png')));
    viewportControls.append(searchInput,zoomGroup,button('重置',() => fit(true),'','适应画布并重置视口'));
    if (root.requestFullscreen && document.fullscreenEnabled) {
      viewportControls.append(button('全屏',async () => {
        try {
          if (document.fullscreenElement) await document.exitFullscreen();
          else await root.requestFullscreen();
        } catch {
          feedback.textContent = '当前浏览器无法进入全屏。';
        }
      },'','全屏图谱'));
    }
    const jumpIndex = button('对象列表',() => {
      index.open = true;
      index.scrollIntoView({block:'start'});
    },'kg-index-jump');
    viewportControls.append(exports,actionLink('#graph-gallery','专题图集','kg-action'),jumpIndex);
    index.ontoggle = () => { if (index.open && !index.querySelector('.kg-index-list')) showIndex(); };
    graph.addEventListener('wheel',event => {
      event.preventDefault();
      const box = graph.getBoundingClientRect();
      zoom(event.deltaY < 0 ? 1.12 : 1/1.12,(event.clientX-box.left)/box.width,(event.clientY-box.top)/box.height);
    },{passive:false});
    graph.onpointerdown = event => {
      if (event.button !== 0 || event.target.closest('[role=button]')) return;
      drag = {pointer:event.pointerId,x:event.clientX,y:event.clientY,cameraX:camera.x,cameraY:camera.y};
      suppressClick = false;
      graph.setPointerCapture(event.pointerId);
    };
    graph.onpointermove = event => {
      if (!drag || event.pointerId !== drag.pointer) return;
      const dx = event.clientX-drag.x;
      const dy = event.clientY-drag.y;
      if (!suppressClick && Math.hypot(dx,dy)<3) return;
      suppressClick = true;
      canvas.classList.add('is-dragging');
      const bounds = graph.getBoundingClientRect();
      const scale = Math.max(drawing.width/bounds.width,drawing.height/bounds.height)/camera.zoom;
      camera.x = drag.cameraX-dx*scale;
      camera.y = drag.cameraY-dy*scale;
      fit();
    };
    graph.onpointerup = graph.onpointercancel = () => {
      drag = null;
      canvas.classList.remove('is-dragging');
      setTimeout(() => { suppressClick = false; },0);
    };
    graph.onclick = event => {
      if (!suppressClick && !event.target.closest('[role=button]')) select('');
    };
    root.onkeydown = event => {
      if (event.key === 'Escape' && selected && !document.fullscreenElement) select('');
    };

    async function exportCurrent(format) {
      try {
        if (!drawing.nodes.length) throw new Error('empty graph');
        const svg = exportDrawing(graph, result, drawing, data.project, MODES.find(([mode]) => mode === state.mode)[1]);
        const drawingBlob = new Blob([svg],{type:'image/svg+xml;charset=utf-8'});
        const filename = 'atlas-graph-'+state.mode+'.'+format;
        if (format === 'svg') download(drawingBlob,filename);
        else {
          const url = URL.createObjectURL(drawingBlob);
          try {
            const image = new Image();
            image.src = url;
            await image.decode();
            const bitmap = document.createElement('canvas');
            bitmap.width = image.naturalWidth;
            bitmap.height = image.naturalHeight;
            bitmap.getContext('2d').drawImage(image,0,0);
            const png = await new Promise(resolve => bitmap.toBlob(resolve,'image/png'));
            if (!png) throw new Error('PNG export failed');
            download(png,filename);
          } finally {
            URL.revokeObjectURL(url);
          }
        }
        exports.open = false;
        feedback.textContent = '已导出当前图谱。';
      } catch {
        feedback.textContent = '图谱导出失败。请确认当前筛选有可见对象。';
      }
    }

    render();
    save();
  }

  function buildLegend(api) {
    const legend = element('details','kg-legend');
    if (matchMedia('(min-width: 1200px)').matches) legend.open = true;
    const legendBody = element('div','kg-legend-body');
    const initial = ['module','workflow','rule','table','api','risk'];
    const nodeList = element('ul','kg-legend-nodes');
    for (const type of initial) {
      const {kind,label} = api.nodePresentation(type);
      const item = element('li','kg-legend-item');
      item.dataset.kind = kind;
      const icon = graphic('svg',{viewBox:'0 0 24 24',width:18,height:18,'aria-hidden':'true'});
      icon.append(graphic('path',{d:icons[kind] || icons.default,fill:'none',stroke:'currentColor','stroke-width':1.5}));
      item.append(icon,element('span','',label));
      nodeList.append(item);
    }
    const edgeList = element('ul','kg-legend-edges');
    for (const [status,label] of [['primary','主链高亮'],['confirmed','已确认关系'],['inferred','推断关系'],['unknown','待确认 / 未标注'],['proposed','优化建议']]) {
      const item = element('li','kg-legend-item');
      const sample = element('i','kg-line-sample');
      sample.dataset.status = status;
      item.append(sample,element('span','',label));
      edgeList.append(item);
    }
    legendBody.append(nodeList,element('h3','','连线图例'),edgeList);
    legend.append(element('summary','','图例'),legendBody);
    return legend;
  }

  function mountGallery(root, diagrams, renderDiagram) {
    const gallery = element('section','kg-gallery');
    const filters = element('div','kg-toolbar kg-gallery-tools');
    const cards = element('div','kg-gallery-cards');
    const preview = element('div','kg-gallery-preview');
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const chosen = diagrams.find(item => item.id === params.get('diagram'));
    const search = element('input','kg-search');
    search.type = 'search';
    search.placeholder = '搜索专题图';
    search.setAttribute('aria-label','搜索专题图');
    let type = '';
    function populate() {
      const query = search.value.trim().toLowerCase();
      const matches = diagrams.filter(diagram => (!type || diagram.kind === type) &&
        [diagram.title,diagram.id,diagram.description || ''].some(text => text.toLowerCase().includes(query)));
      cards.replaceChildren(...matches.map(diagram => {
        const href = '#graph-gallery?'+new URLSearchParams({diagram:diagram.id});
        const card = actionLink(href,'','kg-gallery-card');
        card.append(element('span','kg-chip',DIAGRAMS[diagram.kind] || diagram.kind),element('strong','',diagram.title),
          element('small','',diagram.nodes.length+' 个节点 · '+diagram.edges.length+' 条连线'));
        if (diagram === chosen) card.setAttribute('aria-current','page');
        return card;
      }));
      if (!matches.length) cards.append(element('p','kg-note',diagrams.length ? '没有匹配的专题图。' : '当前项目未提供专题图。'));
    }
    filters.append(actionLink(lastGraphHash,'← 关系图谱','kg-action'),search,
      labeledSelect('专题类型',[['','全部'],...Object.entries(DIAGRAMS)],'',value => { type = value; populate(); }));
    search.oninput = populate;
    if (chosen) {
      preview.append(renderDiagram(chosen));
      const note = element('p','kg-note','专题图保留作者定义的说明、坐标和关系。');
      preview.prepend(note);
    }
    gallery.append(filters,preview,cards);
    root.append(gallery);
    populate();
  }

  function exportDrawing(source, result, drawing, project, modeLabel) {
    const size = Math.min(1,2400/Math.max(drawing.width,drawing.height));
    const svg = graphic('svg',{});
    const content = graphic('g',{transform:'translate(0 47)'});
    const copy = source.cloneNode(true);
    const styles = ['color','fill','stroke','stroke-width','stroke-dasharray','opacity','font-family','font-size',
      'font-weight','paint-order','stroke-linecap','stroke-linejoin'];
    const originals = source.querySelectorAll('path,rect,text,ellipse,g');
    const replicas = copy.querySelectorAll('path,rect,text,ellipse,g');
    for (const [index,original] of originals.entries()) {
      if (original.closest('defs') && original.tagName === 'path') continue;
      const computed = getComputedStyle(original);
      for (const name of styles) replicas[index].style.setProperty(name,computed.getPropertyValue(name));
    }
    copy.querySelectorAll('.kg-edge-hit').forEach(node => node.remove());
    content.append(...copy.children);
    const workbench = source.closest('.kg-page');
    const colors = getComputedStyle(workbench);
    const background = colors.getPropertyValue('--kg-surface').trim() || (document.documentElement.dataset.theme === 'black-gold' ? '#101318' : '#fafafa');
    const foreground = colors.getPropertyValue('--kg-text').trim() || (document.documentElement.dataset.theme === 'black-gold' ? '#f2f0ec' : '#182739');
    const drawText = (y,text,weight='400') => graphic('text',{x:20,y,fill:foreground,'font-size':13,'font-weight':weight,
      'font-family':'"Microsoft YaHei", "PingFang SC", sans-serif'},text);
    const caption = project.name+' · '+modeLabel+' · '+result.nodes.filter(node => !node.aggregate).length+' 个对象 / '+result.edges.length+' 条关系';
    const active = new URLSearchParams(location.hash.split('?')[1] || '');
    const scope = [['query','检索'],['relationType','关系'],['evidenceStatus','关系状态'],['nodeType','对象类型'],
      ['nodeStatus','对象状态'],['direction','方向'],['viewId','图谱方案']].map(([key,label]) => {
      const values = active.getAll(key);
      return values.length ? label+' '+values.join('/') : '';
    }).filter(Boolean).join(' · ');
    const sourceVersion = project.commit || project.version || '版本未记录';
    const copyLines = [];
    const lines = ['范围 '+(scope || '当前视图')+' · '+sourceVersion,
      '图例  粗线 主链 · 实线 已确认 · 虚线 推断 · 点线 待确认/未标注 · 点划线 建议'];
    const lineLength = Math.floor((drawing.width - 42)/13);
    for (const line of lines) {
      const characters = Array.from(line);
      for (let start=0; start<characters.length; start+=lineLength) {
        copyLines.push(characters.slice(start,start+lineLength).join(''));
      }
    }
    const height = drawing.height+69+copyLines.length*19;
    svg.setAttribute('width',Math.round(drawing.width*size));
    svg.setAttribute('height',Math.round(height*size));
    svg.setAttribute('viewBox',[0,0,drawing.width,height].join(' '));
    svg.append(graphic('rect',{width:drawing.width,height,fill:background}),drawText(29,caption,'700'),content,
      ...copyLines.map((line,index) => drawText(drawing.height+62+index*19,line)));
    return new XMLSerializer().serializeToString(svg);
  }

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = actionLink(url,'');
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  }

  window.AtlasGraphWorkbench = {mount};
})();
