(()=>{'use strict';
const D=JSON.parse(document.getElementById('atlas-data').textContent), S=JSON.parse(document.getElementById('atlas-state').textContent), P=D.project, O=D.objects, R=D.relations, G=D.diagrams, M=new Map(O.map(o=>[o.id,o]));
const $=id=>document.getElementById(id), el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=String(txt);return e}, append=(p,...items)=>{items.filter(Boolean).forEach(x=>p.append(x));return p}, link=(href,txt,cls)=>{let a=el('a',cls,txt);a.href=href;return a}, hash=id=>'#object/'+encodeURIComponent(id), groupHash=t=>'#type/'+t, title=(p,t)=>append(p,el('h2','',t)), text=(p,t)=>append(p,el('p','prose',t)), empty=t=>el('div','empty',t), statusMap={confirmed:'已确认',inferred:'合理推断',unknown:'待确认',proposed:'优化建议'};
const TYPES={business_architecture:'业务架构',domain:'业务领域',capability:'业务能力',entity:'业务对象',architecture:'系统架构',module:'功能模块',workflow:'核心业务流程',rule:'业务规则',table:'数据库表',api:'API 接口',state_machine:'状态机',implementation:'工程实现',glossary:'业务术语',metric:'数据指标',risk:'技术风险'};
const GROUPS=[['业务认知',['business_architecture','domain','capability','entity','glossary']],['技术设计',['architecture','module','workflow','rule','state_machine']],['数据与实现',['table','api','implementation','metric']],['质量与演进',['risk']]];
const F={goals:'业务目标',roles:'参与角色',valueChain:'价值链',capabilities:'业务能力',purpose:'用途与定位',boundaries:'边界与约束',objects:'核心对象',collaboration:'协作关系',actors:'参与方',inputs:'输入',outputs:'输出',constraints:'约束',attributes:'关键属性',behaviors:'业务行为',lifecycle:'生命周期',invariants:'不变量',context:'系统上下文',containers:'应用与容器',components:'组件关系',deployment:'部署架构',mechanisms:'技术机制',responsibility:'职责',upstream:'上游',downstream:'下游',functions:'功能清单',trigger:'触发条件',preconditions:'前置条件',steps:'正常流程',branches:'分支流程',exceptions:'异常流程',postconditions:'后置条件',transaction:'事务边界',idempotency:'幂等控制',conditions:'判断条件',expression:'公式 / 伪代码',output:'输出结果',priority:'优先级',examples:'典型案例',tableName:'物理表名',columns:'字段字典',indexes:'索引',method:'请求方法',path:'路径',auth:'认证授权',request:'请求参数',response:'响应结果',errors:'错误码',processing:'处理逻辑',initial:'初始状态',states:'状态集合',transitions:'状态转换',terminal:'终态',symbol:'代码符号',callChain:'调用链',definition:'定义',aliases:'别名',formula:'计算公式',dimensions:'统计维度',source:'数据来源',window:'时间窗口',deduplication:'去重规则',severity:'严重程度',impact:'影响范围',evidenceSummary:'证据摘要',recommendation:'优化建议'};
const ORDER={business_architecture:'goals roles valueChain capabilities',domain:'purpose boundaries capabilities objects collaboration',capability:'purpose actors inputs outputs constraints',entity:'attributes behaviors lifecycle invariants',architecture:'context containers components deployment mechanisms',module:'responsibility upstream downstream functions mechanisms',workflow:'trigger actors preconditions steps branches exceptions postconditions transaction idempotency',rule:'purpose trigger inputs conditions expression output priority examples boundaries',table:'tableName purpose columns indexes constraints lifecycle',api:'method path auth request response errors processing',state_machine:'initial states transitions terminal',implementation:'path symbol callChain mechanisms',glossary:'definition context aliases',metric:'definition formula dimensions source window deduplication',risk:'severity impact evidenceSummary recommendation priority'};
const status=s=>el('span','status '+(s||''),statusMap[s]||'未标注'); const panel=(t,id)=>{let p=el('section','panel');if(id)p.id=id;if(t)title(p,t);return p};
function table(v){let t=el('table'),h=el('thead'),tr=el('tr');v.columns.forEach(x=>append(tr,el('th','',x)));append(h,tr);append(t,h);let b=el('tbody');v.rows.forEach(r=>{let row=el('tr');r.forEach(x=>append(row,el('td','',x===null?'—':x)));append(b,row)});append(t,b);return append(el('div','table-wrap'),t)}
function value(v){if(Array.isArray(v)){let u=el('ul');v.forEach(x=>append(u,el('li','',x)));return u}if(v&&typeof v==='object'&&v.columns)return table(v);return el('p','prose',v??'—')}
function code(v){let w=el('div','code-wrap'),b=el('button','copy','复制');b.onclick=async()=>{try{if(navigator.clipboard)await navigator.clipboard.writeText(v);else{let a=el('textarea');a.value=v;document.body.append(a);a.select();let ok=document.execCommand('copy');a.remove();if(!ok)throw Error()}b.textContent='已复制'}catch{b.textContent='请手动选择复制'}};return append(w,b,append(el('pre'),el('code','',v)))}
function card(o){let a=link(hash(o.id),'','knowledge-card');append(a,el('div','kicker',TYPES[o.type]+' / '+o.id),el('h3','',o.name),el('p','',o.summary),status(o.status));return a}
function cards(list){if(!list.length)return empty('当前分析未提供此类知识。');let c=el('div','cards');list.forEach(o=>append(c,card(o)));return c}
function route(){
  const h = location.hash.slice(1) || S.startPage || P.startPage || 'home';
  const section = h.split('?')[0];
  if (section === 'graphs' || section === 'graph-gallery') return ['graphs',''];
  const [t,...r] = h.split('/');
  try { return [t,decodeURIComponent(r.join('/'))]; } catch { return ['home','']; }
}
const icons={home:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',graphs:'M6 6l12 6L6 18V6 M6 6h.1 M18 12h.1 M6 18h.1',domain:'M12 3 3 8l9 5 9-5-9-5 M3 12l9 5 9-5 M3 16l9 5 9-5',module:'M12 3 3 8v9l9 5 9-5V8l-9-5 M3 8l9 5 9-5 M12 13v9',workflow:'M4 5h6v5H4z M14 14h6v5h-6z M10 7.5h7V14 M7 10v6h7',rule:'M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4',table:'M4 5c0-4 16-4 16 0v14c0 4-16 4-16 0V5 M4 5c0 4 16 4 16 0 M4 12c0 4 16 4 16 0',api:'M9 6 3 12l6 6 M15 6l6 6-6 6 M13 4l-2 16',entity:'M12 3 3 8v9l9 5 9-5V8l-9-5 M3 8l9 5 9-5',risk:'M12 3 2 20h20L12 3 M12 9v5 M12 17v.5',coverage:'M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5',architecture:'M9 3h6v5H9z M3 16h6v5H3z M15 16h6v5h-6z M12 8v4H6v4 M12 12h6v4',capability:'M4 5h16v14H4z M4 10h16 M10 10v9',state_machine:'M4 5h7v5H4z M13 14h7v5h-7z M11 7h6v7',implementation:'M8 3h6l5 5v13H5V3z M14 3v6h5 M8 13l-2 2 2 2 M15 13l2 2-2 2',glossary:'M4 4h7v16H4z M13 4h7v16h-7z',metric:'M4 20V4 M4 20h17 M8 16v-4 M13 16V8 M18 16V5',business_architecture:'M3 5h18v4H3z M3 12h8v7H3z M13 12h8v7h-8z'};
function glyph(key,cls='nav-icon'){let v=svg('svg',{viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.5','stroke-linecap':'round','stroke-linejoin':'round',class:cls,'aria-hidden':'true'});append(v,svg('path',{d:icons[key]||icons.rule}));return v}
function nav(){let [t,id]=route(),n=$('nav');n.replaceChildren();append(n,el('div','side-caption','KNOWLEDGE EXPLORER'));let make=(href,label,key,active)=>append(link(href,'','nav-item'+(active?' active':'')),glyph(key),el('span','',label));append(n,make('#home','项目全景','home',t==='home'),make('#graphs','关系图谱','graphs',t==='graphs'));for(const [g,types] of GROUPS){let d=el('details','nav-group');d.open=true;append(d,el('summary','',g));for(const ty of types){let list=O.filter(o=>o.type===ty);if(!list.length)continue;let a=make(groupHash(ty),TYPES[ty],ty,t==='type'&&id===ty);append(a,el('span','nav-count',String(list.length).padStart(2,'0')));append(d,a);if((t==='type'&&id===ty)||(t==='object'&&M.get(id)?.type===ty)){list.forEach(o=>append(d,link(hash(o.id),o.name,'nav-item nav-child'+(id===o.id?' active':''))))}}append(n,d)}append(n,el('div','side-divider'),make('#coverage','分析覆盖与质量','coverage',t==='coverage'),el('div','side-meta','ATLAS / 1.1.0 · '+(P.commit||P.version||'未指定版本')))}
function crumb(m,items){let c=el('div','crumb');append(c,link('#home','项目全景'));items.forEach(([t,h])=>{append(c,document.createTextNode(' / '),h?link(h,t):el('span','',t))});append(m,c)}
function head(m,t,sub,k){let h=el('header','page-head');if(k)append(h,el('div','kicker',k));append(h,el('h1','',t),el('p','',sub||''));append(m,h);return h}
const NS='http://www.w3.org/2000/svg';function svg(tag,attrs,txt){let e=document.createElementNS(NS,tag);Object.entries(attrs||{}).forEach(([k,v])=>e.setAttribute(k,v));if(txt!==undefined)e.textContent=txt;return e}
let diagramSerial=0;
let traceLifecycle = new AbortController();

function traceInspection(edge, source, target) {
  const info = edge.inspect;
  const fields = el('dl', 'trace-fields');
  for (const field of info.fields) {
    append(fields, el('dt', '', field.name), el('dd', '', field.meaning));
  }
  const heading = append(
    el('div', 'trace-inspection-heading'),
    el('h3', '', edge.label),
    edge.status && status(edge.status)
  );
  return [
    heading,
    el('p', 'trace-endpoints', `${source.label} → ${target.label}`),
    el('h4', '', '匹配条件'),
    el('p', '', info.condition),
    el('h4', '', '关联字段'),
    fields,
    el('h4', '', '证据与来源'),
    ...info.evidence.map(ev)
  ];
}

function traceDiagram(d) {
  const panelElement = panel(d.title);
  if (d.description) append(panelElement, el('p', 'trace-description', d.description));
  const source = d.nodes.find(node => !node.group?.trim());
  if (!source) return append(panelElement, empty('缺少起始节点'));

  const nodes = new Map(d.nodes.map(node => [node.id, node]));
  const branches = new Map();
  const incoming = new Map();
  for (const node of d.nodes) {
    const group = node.group?.trim();
    if (group) {
      if (!branches.has(group)) branches.set(group, []);
      branches.get(group).push(node);
    }
  }
  for (const edge of d.edges) {
    if (!nodes.has(edge.from) || !nodes.has(edge.to)) continue;
    if (!incoming.has(edge.to)) incoming.set(edge.to, []);
    incoming.get(edge.to).push(edge);
  }
  const depth = new Map([[source.id, 0]]);
  for (const node of d.nodes) {
    if (node === source) continue;
    const levels = (incoming.get(node.id) || []).map(edge => depth.get(edge.from) || 0);
    depth.set(node.id, Math.max(0, ...levels) + 1);
  }

  const layout = el('div', 'trace-layout');
  const graph = el('div', 'trace-graph');
  const lanes = el('div', 'trace-lanes');
  const inspectionHost = el('div', 'trace-inspection-host');
  const inspection = el('section', 'trace-inspection');
  inspection.id = 'trace-inspection-' + (++diagramSerial);
  inspection.setAttribute('aria-label', '连线详情');
  inspection.setAttribute('aria-live', 'polite');
  const wide = window.matchMedia('(min-width: 1201px)');
  const buttons = [];
  const nodeCards = new Map();
  let selected;

  function showNode(node, isSource = false) {
    const card = el('div', isSource ? 'trace-node trace-source' : 'trace-node');
    const nodeLabel = node.objectId && M.has(node.objectId)
      ? link(hash(node.objectId), node.label, 'trace-node-link')
      : el('span', '', node.label);
    append(card, nodeLabel);
    nodeCards.set(node.id, card);
    return card;
  }

  function showSelection() {
    const parent = !wide.matches && selected ? selected.stage : inspectionHost;
    if (inspection.parentElement !== parent) parent.append(inspection);
    inspectionHost.hidden = !wide.matches;
    inspection.hidden = !wide.matches && !selected;
    if (!selected) {
      inspection.replaceChildren(el('p', 'trace-prompt', '选择连线，查看匹配条件、关联字段和证据。'));
      return;
    }
    const {edge} = selected;
    inspection.replaceChildren(...traceInspection(edge, nodes.get(edge.from), nodes.get(edge.to)));
  }

  function select(entry) {
    const previous = selected;
    if (previous) {
      previous.button.setAttribute('aria-pressed', 'false');
      nodeCards.get(previous.edge.from).classList.remove('is-related');
      nodeCards.get(previous.edge.to).classList.remove('is-related');
    }
    selected = entry;
    if (entry) {
      entry.button.setAttribute('aria-pressed', 'true');
      nodeCards.get(entry.edge.from).classList.add('is-related');
      nodeCards.get(entry.edge.to).classList.add('is-related');
    }
    showSelection();
  }

  append(graph, showNode(source, true), lanes);
  for (const [group, members] of branches) {
    const lane = append(el('section', 'trace-lane'), el('h3', 'trace-lane-title', group));
    const stages = new Map();
    for (const node of members) {
      const level = depth.get(node.id);
      if (!stages.has(level)) stages.set(level, []);
      stages.get(level).push(node);
    }
    let previous = [source];
    for (const level of [...stages.keys()].sort((a, b) => a - b)) {
      const membersAtLevel = stages.get(level);
      const stage = el('div', 'trace-stage');
      const grid = el('div', 'trace-stage-grid');
      for (const node of membersAtLevel) {
        const step = el('div', 'trace-step');
        const connectors = el('div', 'trace-connectors');
        for (const edge of incoming.get(node.id) || []) {
          const from = nodes.get(edge.from);
          const label = edge.label || '流向';
          const caption = el('span', 'trace-edge-label', label);
          const showOrigin = previous.length > 1 || previous[0] !== from;
          const origin = showOrigin ? el('small', 'trace-edge-origin', from.label) : null;
          if (edge.inspect) {
            const button = append(el('button', 'trace-edge'), caption, origin);
            button.setAttribute('aria-label', `${label}：${from.label} → ${node.label}`);
            button.setAttribute('aria-pressed', 'false');
            button.setAttribute('aria-controls', inspection.id);
            const entry = {edge, button, stage};
            button.onclick = () => select(!wide.matches && selected === entry ? null : entry);
            buttons.push(entry);
            append(connectors, button);
          } else {
            append(connectors, append(el('div', 'trace-edge trace-edge-static'), caption, origin));
          }
        }
        append(grid, append(step, connectors, showNode(node)));
      }
      append(lane, append(stage, grid));
      previous = membersAtLevel;
    }
    append(lanes, lane);
  }
  append(layout, graph, inspectionHost);
  append(panelElement, layout);
  if (buttons.length) {
    if (wide.matches) select(buttons[0]);
    else showSelection();
    wide.addEventListener('change', showSelection, {signal: traceLifecycle.signal});
  } else {
    inspectionHost.hidden = true;
  }
  return panelElement;
}
function diagram(d){if(d.display==='trace')return traceDiagram(d);let p=panel(d.title),w=el('div','diagram'),tb=el('div','diagram-toolbar'),sc=el('div','diagram-scroll');if(d.description)append(p,el('p','subtle',d.description));let n=d.nodes.length;if(!n){append(p,empty('未提供图表节点'));return p}let cols=Math.min(4,Math.max(1,Math.ceil(Math.sqrt(n)))),rows=Math.ceil(n/cols),W=Math.max(650,cols*195+50),H=Math.max(200,rows*105+65),bw=156,bh=52,positions=new Map();d.nodes.forEach((x,i)=>positions.set(x.id,{x:x.x===undefined?110+(i%cols)*(W-220)/Math.max(cols-1,1):95+x.x*(W-190),y:x.y===undefined?55+Math.floor(i/cols)*(H-110)/Math.max(rows-1,1):35+x.y*(H-70)}));let v=svg('svg',{viewBox:`0 0 ${W} ${H}`,width:W,height:H,role:'img','aria-label':d.title}),markerId='arrow-'+(++diagramSerial);let defs=svg('defs'),marker=svg('marker',{id:markerId,markerWidth:8,markerHeight:8,refX:7,refY:4,orient:'auto'});append(marker,svg('path',{d:'M0 0 L8 4 L0 8 z',fill:'var(--muted)'}));append(defs,marker);append(v,defs);d.edges.forEach(e=>{let a=positions.get(e.from),b=positions.get(e.to);if(!a||!b)return;let dx=b.x-a.x,dy=b.y-a.y;if(!dx&&!dy){append(v,svg('path',{d:`M${a.x+bw/2} ${a.y} c40 -50 40 50 0 10`,class:'edge','marker-end':`url(#${markerId})`}));return}let k=1/Math.max(Math.abs(dx)/(bw/2),Math.abs(dy)/(bh/2)),x1=a.x+dx*k,y1=a.y+dy*k,x2=b.x-dx*k,y2=b.y-dy*k;append(v,svg('path',{d:`M${x1} ${y1} L${x2} ${y2}`,class:'edge','marker-end':`url(#${markerId})`,'stroke-dasharray':e.status&&e.status!=='confirmed'?'5 4':'none'}));if(e.label)append(v,svg('text',{x:(x1+x2)/2,y:(y1+y2)/2-5,'text-anchor':'middle',class:'edge-label'},e.label))});d.nodes.forEach(a=>{let q=positions.get(a.id),g=svg(a.objectId&&M.has(a.objectId)?'a':'g',a.objectId&&M.has(a.objectId)?{href:hash(a.objectId),class:'node-link',tabindex:0}:{});append(g,svg('rect',{x:q.x-bw/2,y:q.y-bh/2,width:bw,height:bh,rx:8,class:'node'}));let chars=Array.from(a.label),chunks=[];while(chars.length)chunks.push(chars.splice(0,11).join(''));let lines=chunks.slice(0,2);if(chunks.length>2)lines[1]+='…';lines.forEach((s,i)=>append(g,svg('text',{x:q.x,y:q.y+(i-(lines.length-1)/2)*16+4,'text-anchor':'middle',class:'node-label'},s)));append(g,svg('title',{},a.label));append(v,g)});let z=1;function zoom(f){z=Math.max(.5,Math.min(3,z*f));v.setAttribute('width',W*z);v.setAttribute('height',H*z)}for(const [label,fn] of [['−',()=>zoom(.8)],['+',()=>zoom(1.25)],['重置',()=>{z=1;zoom(1)}],['全屏',()=>{if(document.fullscreenElement)document.exitFullscreen();else if(w.requestFullscreen)w.requestFullscreen().catch(()=>{})}]]){let b=el('button','',label);b.onclick=fn;append(tb,b)}append(sc,v);append(w,tb,sc);append(p,w);return p}
function heroArt(){let v=svg('svg',{viewBox:'0 0 420 250',preserveAspectRatio:'xMidYMid slice',class:'hero-art','aria-hidden':'true'});let g=svg('g',{fill:'none',stroke:'currentColor','stroke-width':'.85'});for(let r of [47,75,104,136])append(g,svg('circle',{cx:267,cy:124,r,opacity:r===75?.85:.38}));for(let a of [0,30,60,90,120,150]){let rad=a*Math.PI/180,dx=Math.cos(rad)*156,dy=Math.sin(rad)*156;append(g,svg('path',{d:`M${267-dx} ${124-dy} L${267+dx} ${124+dy}`,opacity:'.18'}))}let pts=[[267,30],[348,77],[348,171],[267,218],[186,171],[186,77]];append(g,svg('polygon',{points:pts.map(p=>p.join(',')).join(' '),opacity:'.8'}),svg('polygon',{points:'267,30 348,171 186,171',opacity:'.55'}),svg('polygon',{points:'267,218 186,77 348,77',opacity:'.55'}));for(let [x,y] of pts)append(g,svg('circle',{cx:x,cy:y,r:3.5,fill:'currentColor',stroke:'none'}));append(g,svg('circle',{cx:267,cy:124,r:7,fill:'currentColor',opacity:'.8'}));g.setAttribute('class','art-blue');append(v,g);let orange=svg('g',{class:'art-orange',fill:'none',stroke:'currentColor','stroke-width':'.9'});for(let r of [32,53,74,95,116,137])append(orange,svg('path',{d:`M${305-r} 210 A${r} ${r} 0 1 1 ${305+r*.707} ${210-r*.707}`,opacity:'.5'}));for(let i=0;i<5;i++)append(orange,svg('circle',{cx:305-i*15,cy:210-i*28,r:3.5,fill:'currentColor',stroke:'none'}));append(orange,svg('path',{d:'M150 235 305 80 408 130',opacity:'.7','stroke-dasharray':'4 5'}));append(v,orange);let gold=svg('g',{class:'art-gold',fill:'none',stroke:'currentColor','stroke-width':'.85'});for(let y of [35,75,115,155]){append(gold,svg('path',{d:`M255 ${y} 374 ${y+44} 255 ${y+88} 136 ${y+44} Z`,opacity:y===35?'.95':'.55'}));for(let x of [0,1,2,3]){let a=136+x*79.3/2;append(gold,svg('path',{d:`M${a} ${y+44-x*14.66} l119 44`,opacity:'.23'}))}}append(gold,svg('path',{d:'M255 35V199 M136 79V199 M374 79V199',opacity:'.6','stroke-dasharray':'3 5'}));for(let [x,y] of [[255,35],[374,79],[136,79],[255,123]])append(gold,svg('circle',{cx:x,cy:y,r:3,fill:'currentColor',stroke:'none'}));append(v,gold);return v}
function home(m){let h=el('section','hero'),hc=el('div','hero-content');append(h,heroArt());append(hc,el('div','eyebrow','PROJECT ATLAS / KNOWLEDGE OVERVIEW'),el('h1','',P.name),el('p','',P.summary));let chips=el('div','chips');(P.stack||[]).forEach(s=>append(chips,el('span','chip',s)));if(P.version)append(chips,el('span','chip','版本 '+P.version));append(hc,chips);append(h,hc);append(m,h);append(m,append(el('div','overview-label'),el('span','','知识资产概览'),el('small','','KNOWLEDGE INVENTORY')));let metrics=el('div','metrics');for(let ty of ['domain','module','workflow','rule','table','api','entity','risk']){let a=link(groupHash(ty),'','metric');append(a,el('b','',String(O.filter(o=>o.type===ty).length).padStart(2,'0')),glyph(ty,'metric-icon'),el('span','',TYPES[ty]));append(metrics,a)}append(m,metrics);let gs=G.filter(g=>!g.ownerId);if(gs.length){append(m,el('h2','section-title','项目关系地图'));gs.forEach(g=>append(m,diagram(g)))}for(const [label,types] of [['业务领域地图',['domain','business_architecture']],['核心业务链路',['workflow']],['概要设计与架构',['architecture','module']],['核心业务逻辑',['rule']],['数据与接口',['table','api']]]){let list=O.filter(o=>types.includes(o.type));if(!list.length)continue;let p=panel(label);append(p,cards(list.slice(0,6)));if(list.length>6)append(p,link(groupHash(types[0]),'查看分类详情 →'));append(m,p)}let q=panel('分析范围与可信度');append(q,el('p','subtle','已确认 '+O.filter(o=>o.status==='confirmed').length+' / 知识对象 '+O.length+' · 此计数不是源码覆盖率'),link('#coverage','查看分析覆盖与待确认事项 →'));append(m,q)}
function index(m,t){if(!TYPES[t])return notfound(m);crumb(m,[[TYPES[t]]]);head(m,TYPES[t],'按名称、标识与确认状态探索知识对象。','KNOWLEDGE INDEX');let list=O.filter(o=>o.type===t),f=el('div','filters'),input=el('input'),select=el('select'),results=el('div');input.placeholder='筛选名称、ID 或内容';input.setAttribute('aria-label','筛选知识');select.setAttribute('aria-label','确认状态');for(let [k,v] of [['','所有状态'],...Object.entries(statusMap)]){let op=el('option','',v);op.value=k;append(select,op)}function refresh(){let q=input.value.toLowerCase();results.replaceChildren(cards(list.filter(o=>(!select.value||o.status===select.value)&&JSON.stringify(o).toLowerCase().includes(q))))}input.oninput=select.onchange=refresh;append(f,input,select);append(m,f,results);refresh()}
function detail(m,o){if(!o)return notfound(m);crumb(m,[[TYPES[o.type],groupHash(o.type)],[o.name]]);let h=head(m,o.name,o.summary,TYPES[o.type]+' / '+o.id);append(h,status(o.status));let p=panel('标准设计信息','design');let d=o.details||{},keys=[...new Set([...(ORDER[o.type]||'').split(' '),...Object.keys(d)])].filter(k=>k in d);if(!keys.length)append(p,empty('当前没有结构化设计字段。'));keys.forEach(k=>append(p,append(el('div','detail-row'),el('div','detail-label',F[k]||k),value(d[k]))));append(m,p);for(let level=1;level<=3;level++){let ss=o.sections.filter(s=>s.level===level);if(!ss.length)continue;let dt=el('details','depth');dt.id='level-'+level;dt.open=level<3;append(dt,el('summary','',`L${level} · ${['','概要认知','详细设计','实现细节'][level]}`));let b=el('div','depth-body');ss.forEach(s=>{append(b,el('h3','',s.title));if(s.text)text(b,s.text);if(s.table)append(b,table(s.table));if(s.code)append(b,code(s.code))});append(dt,b);append(m,dt)}G.filter(g=>g.ownerId===o.id).forEach(g=>append(m,diagram(g)));let rel=panel('关联知识 · 双向追溯','relations'),rs=R.filter(r=>r.from===o.id||r.to===o.id);if(!rs.length)append(rel,empty('暂无关联知识'));rs.forEach(r=>{let other=M.get(r.from===o.id?r.to:r.from);if(!other)return;append(rel,append(el('div','relation'),link(hash(other.id),other.name),el('span','',(r.from===o.id?'→ ':'← ')+r.label+(r.status?' · '+statusMap[r.status]:''))));(r.evidence||[]).forEach(e=>append(rel,ev(e)))});append(m,rel);let evidence=panel('证据与来源','evidence');if(!o.evidence.length)append(evidence,empty('尚无证据，不能视为已确认事实。'));o.evidence.forEach(e=>append(evidence,ev(e)));append(m,evidence)}
function ev(e){let b=el('div','evidence');append(b,el('div','kicker',e.kind),el('code','',e.path+(e.startLine?`:${e.startLine}–${e.endLine}`:'')),el('div','subtle',[e.symbol,e.revision].filter(Boolean).join(' · ')),el('p','prose',e.note));return b}
function graphs(m) {
  const profile = JSON.parse($('atlas-graph-profile').textContent);
  window.AtlasGraphWorkbench.mount(m, {data:D, profile, documentHref:hash, renderDiagram:diagram, evidenceCard:ev});
}
function coverage(m){crumb(m,[['分析覆盖与质量']]);head(m,'分析覆盖与质量','明确分析边界、未知项、冲突与校验结果。','ANALYSIS REPORT');let p=panel('项目元数据');for(let [k,v] of Object.entries({项目:P.name,版本:P.version,分支:P.branch,Commit:P.commit,分析时间:P.analyzedAt,分析范围:P.scope}))if(v)append(p,append(el('div','detail-row'),el('div','detail-label',k),value(v)));append(m,p);let c=D.coverage;for(let [k,v] of Object.entries({included:'已覆盖范围',excluded:'排除范围',unknown:'待确认事项',conflicts:'资料冲突'})){let p=panel(v);append(p,c[k].length?value(c[k]):empty('未记录事项'));append(m,p)}if(c.scannedFiles!==undefined){let p=panel('文件扫描统计');text(p,`${c.scannedFiles} / ${c.totalFiles??'未定义总数'} · 不代表业务分析覆盖率`);append(m,p)}let q=panel('结构校验结果');text(q,S.errors.length?'校验失败：'+S.errors.join('\n'):'结构及引用校验通过');append(q,value(S.warnings));append(m,q)}
function notfound(m){head(m,'未找到知识对象','该链接可能已经变更。');append(m,link('#home','返回项目全景'))}
function toc(m){let t=$('toc'),b=el('div','toc-inner');append(b,el('h4','','ON THIS PAGE'));m.querySelectorAll('h2,details.depth>summary').forEach(h=>{let target=h.tagName==='SUMMARY'?h.parentElement:h;let a=el('button','',h.textContent);a.onclick=()=>{if(target.tagName==='DETAILS')target.open=true;target.scrollIntoView({behavior:'smooth',block:'start'})};append(b,a)});let a=el('button','','↑ 返回顶部');a.onclick=()=>window.scrollTo({top:0,behavior:'smooth'});append(b,a);t.replaceChildren(b)}
function render(){
  traceLifecycle.abort();
  traceLifecycle=new AbortController();
  const [t,id]=route();
  if (t==='graphs') document.documentElement.dataset.atlasPage='graph';
  else delete document.documentElement.dataset.atlasPage;
  nav();
  const m=$('main');
  m.replaceChildren();
  if(S.errors.length)append(m,el('div','alert','草稿：结构引用或证据校验存在 '+S.errors.length+' 项错误。'));
  if(t==='home')home(m);
  else if(t==='type')index(m,id);
  else if(t==='object')detail(m,M.get(id));
  else if(t==='graphs')graphs(m);
  else if(t==='coverage')coverage(m);
  else notfound(m);
  append(m,append(el('footer','footer'),el('span','','ATLAS · 工程知识门户 / v1.1.0'),el('span','',P.commit||P.version||'版本未记录')));
  toc(m);
  $('sidebar').classList.remove('open');
  window.scrollTo(0,0);
}
$('projectName').textContent=P.name;$('theme').value=S.theme;$('theme').onchange=e=>document.documentElement.dataset.theme=e.target.value;$('menu').onclick=()=>$('sidebar').classList.toggle('open');let dlg=$('searchDialog'),si=$('searchInput');function search(){let q=si.value.trim().toLowerCase(),r=$('searchResults');r.replaceChildren();let hits=q?O.filter(o=>JSON.stringify(o).toLowerCase().includes(q)):O.slice(0,12);if(!hits.length)append(r,empty('没有匹配结果'));hits.slice(0,80).forEach(o=>{let a=link(hash(o.id),'');append(a,el('strong','',o.name),el('small','',TYPES[o.type]+' · '+o.id+' · '+o.summary));a.onclick=()=>dlg.close();append(r,a)});if(hits.length>80)append(r,el('p','subtle','结果过多，请缩小搜索范围。'))}function openSearch(){if(!dlg.open)dlg.showModal();si.focus();search()}$('searchOpen').onclick=openSearch;$('searchClose').onclick=()=>dlg.close();si.oninput=search;document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openSearch()}});window.addEventListener('hashchange',render);render();
})();
