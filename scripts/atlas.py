#!/usr/bin/env python3
"""Atlas v1.1.0 — offline, deterministic portal builder (stdlib only)."""
import argparse, json, sys, hashlib, re, html
from pathlib import Path
from datetime import datetime, timezone
ROOT = Path(__file__).resolve().parents[1]
VERSION = '1.1.0'
GRAPH_RENDERER_VERSION = '2.0.0'
THEMES = ['blue-tech','orange-energy','black-gold']

def read_json(p):
    def unique(pairs):
        d = {}
        for k,v in pairs:
            if k in d: raise ValueError('duplicate JSON key: '+k)
            d[k]=v
        return d
    return json.loads(Path(p).read_text(encoding='utf-8-sig'), object_pairs_hook=unique, parse_constant=lambda x: (_ for _ in ()).throw(ValueError('non-finite JSON number: '+x)))

def schema_errors(value, schema, root, path='$'):
    # Implements the subset used by the bundled schema, not a general JSON Schema engine.
    if '$ref' in schema:
        target=root
        for key in schema['$ref'][2:].split('/'): target=target[key]
        return schema_errors(value,target,root,path)
    if 'oneOf' in schema:
        matches=[not schema_errors(value,s,root,path) for s in schema['oneOf']]
        return [] if sum(matches)==1 else [path+': does not match exactly one allowed shape']
    kinds={'object':lambda x:isinstance(x,dict),'array':lambda x:isinstance(x,list),'string':lambda x:isinstance(x,str),'integer':lambda x:type(x) is int,'number':lambda x:type(x) in (int,float),'boolean':lambda x:type(x) is bool,'null':lambda x:x is None}
    t=schema.get('type'); errors=[]
    if t and not any(kinds[k](value) for k in ([t] if isinstance(t,str) else t)): return [path+': expected '+str(t)]
    if 'const' in schema and value!=schema['const']: errors.append(path+': wrong constant')
    if 'enum' in schema and value not in schema['enum']: errors.append(path+': invalid enum value')
    if isinstance(value,str):
        if len(value)<schema.get('minLength',0): errors.append(path+': empty/short string')
        if 'pattern' in schema and not re.search(schema['pattern'],value): errors.append(path+': invalid format')
    if type(value) in (int,float):
        if value<schema.get('minimum',float('-inf')) or value>schema.get('maximum',float('inf')): errors.append(path+': out of range')
    if isinstance(value,list):
        if len(value)<schema.get('minItems',0): errors.append(path+': too few items')
        for i,v in enumerate(value):
            if 'items' in schema: errors+=schema_errors(v,schema['items'],root,f'{path}[{i}]')
    if isinstance(value,dict):
        for k in schema.get('required',[]):
            if k not in value: errors.append(path+': missing '+k)
        for k,v in value.items():
            props=schema.get('properties',{}); extra=schema.get('additionalProperties',True)
            if k in props: errors+=schema_errors(v,props[k],root,path+'.'+k)
            elif extra is False: errors.append(path+': unexpected '+k)
            elif isinstance(extra,dict): errors+=schema_errors(v,extra,root,path+'.'+k)
    return errors

def evidence_errors(entries, label, source_root=None):
    errors = []
    root = Path(source_root).resolve() if source_root else None
    for evidence in entries:
        start, end = evidence.get('startLine'), evidence.get('endLine')
        if (start is None) != (end is None) or (start is not None and end is not None and start > end):
            errors.append(label + ': invalid line range')
        if evidence['kind'] == 'git':
            continue
        path = evidence['path']
        parts = re.split(r'[/\\]', path)
        if path.startswith(('/', '\\')) or '..' in parts or re.match(r'^[A-Za-z]:', path):
            errors.append(label + ': evidence must use a safe relative path')
            continue
        if root is None:
            continue
        try:
            file = root.joinpath(*parts).resolve()
            if not file.is_relative_to(root) or not file.is_file():
                errors.append(label + ': missing/unsafe evidence ' + path)
            elif end is not None:
                with file.open('r', encoding='utf-8', errors='replace') as handle:
                    if end > sum(1 for _ in handle):
                        errors.append(label + ': line range exceeds file ' + path)
        except (OSError, ValueError) as error:
            errors.append(label + ': ' + str(error))
    return errors


def validate(data, source_root=None):
    schema=read_json(ROOT/'references/knowledge.schema.json'); errors=schema_errors(data,schema,schema)
    if errors: return errors,[]
    warnings=[]; ids=set(); diagrams=set(); edges=set()
    def table_check(v,label):
        if isinstance(v,dict) and 'columns' in v and any(len(row)!=len(v['columns']) for row in v['rows']): errors.append(label+': table row width mismatch')
    for o in data['objects']:
        i=o['id']
        if i in ids: errors.append('duplicate object ID: '+i)
        ids.add(i)
        if o['status']=='confirmed' and not o['evidence']: errors.append(i+': confirmed requires evidence')
        errors.extend(evidence_errors(o['evidence'], i, source_root))
        for s in o['sections']:
            if 'table' in s: table_check(s['table'],i)
        for v in o.get('details',{}).values(): table_check(v,i)
    for r in data['relations']:
        key=(r['from'],r['to'],r['type'])
        if key in edges: errors.append('duplicate relation: '+str(key))
        edges.add(key)
        if r['from'] not in ids or r['to'] not in ids: errors.append('dangling relation: '+str(key))
        if r.get('status')=='confirmed' and not r.get('evidence'): errors.append(str(key)+': confirmed relation requires evidence')
        errors.extend(evidence_errors(r.get('evidence', []), str(key), source_root))
    for d in data['diagrams']:
        i=d['id']; nodes=set()
        if i in diagrams: errors.append('duplicate diagram ID: '+i)
        diagrams.add(i)
        if d.get('ownerId') and d['ownerId'] not in ids: errors.append(i+': unknown owner')
        for n in d['nodes']:
            if n['id'] in nodes: errors.append(i+': duplicate node '+n['id'])
            nodes.add(n['id'])
            if n.get('objectId') and n['objectId'] not in ids: errors.append(i+': unknown object '+n['objectId'])
            if ('x' in n)!=('y' in n): errors.append(i+': node coordinates must be paired')
        for e in d['edges']:
            if e['from'] not in nodes or e['to'] not in nodes: errors.append(i+': dangling diagram edge')
            if 'inspect' in e:
                edge_label = f"{i}: {e['from']} -> {e['to']}"
                errors.extend(evidence_errors(e['inspect']['evidence'], edge_label, source_root))
                if d.get('display') != 'trace':
                    errors.append(edge_label+': edge inspection requires trace display')
                if not e.get('label', '').strip():
                    errors.append(edge_label+': inspectable edge requires a label')
        if d.get('display') == 'trace':
            roots = [n['id'] for n in d['nodes'] if not n.get('group', '').strip()]
            if len(roots) != 1 or len(d['nodes']) < 2:
                errors.append(i+': trace requires one ungrouped source and grouped branch nodes')
            else:
                incoming = {e['to'] for e in d['edges']}
                if roots[0] in incoming or incoming != nodes - {roots[0]}:
                    errors.append(i+': trace edges must enter each branch node and never the source')
                ordered = {node['id']: index for index, node in enumerate(d['nodes'])}
                if any(ordered.get(e['from'], -1) >= ordered.get(e['to'], -1) for e in d['edges']):
                    errors.append(i+': trace nodes must list upstream nodes before their destinations')
    c=data['coverage']
    if 'scannedFiles' in c and 'totalFiles' in c and c['scannedFiles']>c['totalFiles']: errors.append('coverage: scannedFiles exceeds totalFiles')
    if not source_root: warnings.append('Local evidence paths and line ranges not checked (no --source-root).')
    warnings.append('Semantic accuracy, sensitive data and runtime behavior require manual review.')
    return errors,warnings

def relation_key(relation):
    return relation['from'], relation['to'], relation['type']


def validate_graph_profile(profile, data, source_root=None):
    schema = read_json(ROOT/'references/graph-profile.schema.json')
    errors = schema_errors(profile, schema, schema, 'graph profile')
    if errors:
        return errors

    if profile['knowledgeSchemaVersion'] != data['schemaVersion']:
        errors.append('graph profile: incompatible knowledge schema version')
    object_ids = {obj['id'] for obj in data['objects']}
    relations = {relation_key(relation) for relation in data['relations']}
    relation_types = {key[2] for key in relations}

    def check_duplicates(values, label):
        seen = set()
        for value in values:
            if value in seen:
                errors.append(f'{label}: duplicate {value}')
            seen.add(value)

    def check_objects(ids, label):
        check_duplicates(ids, label)
        for object_id in ids:
            if object_id not in object_ids:
                errors.append(f'{label}: unknown object {object_id}')

    def check_relation(reference, label):
        key = relation_key(reference)
        if key not in relations:
            errors.append(f'{label}: unknown relation {key}')
        return key

    check_duplicates((view['id'] for view in profile['views']), 'graph profile views')
    for view in profile['views']:
        label = f"graph view {view['id']}"
        if 'rootId' in view:
            check_objects([view['rootId']], label + ' root')
        check_objects(view.get('objectIds', []), label + ' scope')
        check_objects([hint['objectId'] for hint in view.get('nodeHints', [])], label + ' node hints')

        paths = view.get('mainPaths', [])
        check_duplicates((path['id'] for path in paths), label + ' paths')
        for path in paths:
            path_label = f"{label} path {path['id']}"
            previous_end = None
            for step in path['relations']:
                start, end, _ = check_relation(step, path_label)
                if step.get('direction') == 'reverse':
                    start, end = end, start
                if previous_end is not None and previous_end != start:
                    errors.append(f'{path_label}: discontinuous path at {previous_end} -> {start}')
                previous_end = end
            errors.extend(evidence_errors(path.get('evidence', []), path_label, source_root))

        insights = view.get('insights', [])
        check_duplicates((insight['id'] for insight in insights), label + ' insights')
        for insight in insights:
            insight_label = f"{label} insight {insight['id']}"
            check_objects(insight.get('objectIds', []), insight_label)
            for reference in insight.get('relationRefs', []):
                check_relation(reference, insight_label)
            evidence = insight.get('evidence', [])
            if insight.get('status') == 'confirmed' and not evidence:
                errors.append(insight_label + ': confirmed insight requires evidence')
            errors.extend(evidence_errors(evidence, insight_label, source_root))

    rules = profile.get('propagationRules', [])
    check_duplicates(((rule['type'], rule['direction']) for rule in rules), 'graph propagation rules')
    for rule in rules:
        if rule['type'] not in relation_types:
            errors.append(f"graph propagation rules: unknown relation type {rule['type']}")
    return errors


def script_json(value):
    # Keep inert JSON from ending its script tag, even when knowledge contains markup.
    return (json.dumps(value, ensure_ascii=False, separators=(',', ':'))
            .replace('<', '\\u003c').replace('>', '\\u003e').replace('&', '\\u0026')
            .replace('\u2028', '\\u2028').replace('\u2029', '\\u2029'))


def json_sha256(value):
    payload = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(payload.encode('utf-8')).hexdigest()


def build(data, out, theme, errors, warnings, graph_profile=None, start_page=None):
    template=(ROOT/'assets/shell.html').read_text(encoding='utf-8')
    replacements = {
        'TITLE': html.escape(data.get('project', {}).get('name', 'Atlas')),
        'DATA': script_json(data),
        'STATE': script_json({'theme': theme, 'errors': errors, 'warnings': warnings, 'startPage': start_page}),
        'GRAPH_PROFILE': script_json(graph_profile),
        'THEME': theme,
    }
    for token, name in (
        ('CSS', 'atlas.css'), ('GRAPH_CSS', 'graph.css'), ('GRAPH_MODEL', 'graph-model.js'),
        ('GRAPH_WORKBENCH', 'graph-workbench.js'), ('JS', 'atlas.js'),
    ):
        replacements[token] = (ROOT/'assets'/name).read_text(encoding='utf-8')
    output = re.sub(r'@@([A-Z_]+)@@', lambda match: replacements[match[1]], template)
    out=Path(out); out.parent.mkdir(parents=True,exist_ok=True); out.write_text(output,encoding='utf-8')
    manifest={'projectName':data.get('project',{}).get('name'),'projectVersion':data.get('project',{}).get('version'),'sourceCommit':data.get('project',{}).get('commit'),'schemaVersion':data.get('schemaVersion'),'rendererVersion':VERSION,'designSystemVersion':VERSION,'analyzerVersion':VERSION,'graphRendererVersion':GRAPH_RENDERER_VERSION,'theme':theme,'knowledgeSha256':json_sha256(data),'validationErrors':errors,'validationWarnings':warnings,'builtAt':datetime.now(timezone.utc).isoformat(),'html':out.name}
    if graph_profile is not None:
        manifest['graphProfileVersion'] = graph_profile['graphProfileVersion']
        manifest['graphProfileSha256'] = json_sha256(graph_profile)
    (out.parent/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print('Built:',out)

def main():
    p=argparse.ArgumentParser(description=__doc__); sub=p.add_subparsers(dest='cmd',required=True)
    for name in ['validate','build']:
        s=sub.add_parser(name); s.add_argument('knowledge'); s.add_argument('--source-root');
        s.add_argument('--graph-profile', help='optional standalone graph profile JSON')
        if name=='build':
            s.add_argument('--theme',choices=THEMES,default=THEMES[0])
            s.add_argument('--out',default='atlas-output/project-atlas.html')
            s.add_argument('--start-page',choices=['home','graphs'])
            s.add_argument('--allow-invalid',action='store_true')
    args=p.parse_args()
    try:
        data=read_json(args.knowledge); errors,warnings=validate(data,args.source_root)
        profile = None
        if args.graph_profile:
            profile = read_json(args.graph_profile)
            schema = read_json(ROOT/'references/knowledge.schema.json')
            if errors and schema_errors(data, schema, schema):
                profile_errors = ['Cannot validate a graph profile against structurally invalid knowledge.']
            else:
                profile_errors = validate_graph_profile(profile, data, args.source_root)
            if profile_errors:
                errors.extend(profile_errors)
                if args.cmd == 'build' and args.allow_invalid:
                    warnings.append('Invalid graph profile omitted from the draft build.')
                    profile = None
        for w in warnings: print('WARNING:',w)
        for e in errors: print('ERROR:',e,file=sys.stderr)
        if args.cmd=='validate': print('Validation:', 'FAILED' if errors else 'PASSED'); return 1 if errors else 0
        if errors:
            if not args.allow_invalid: return 1
            schema=read_json(ROOT/'references/knowledge.schema.json')
            if schema_errors(data,schema,schema): print('Cannot render structurally invalid JSON.',file=sys.stderr); return 1
        build(data,args.out,args.theme,errors,warnings,profile,args.start_page); return 0
    except (ValueError,OSError,TypeError) as e: print('ERROR:',e,file=sys.stderr); return 1
if __name__=='__main__': sys.exit(main())
