#!/usr/bin/env python3
"""Atlas v1.1.0 — offline, deterministic portal builder (stdlib only)."""
import argparse, json, sys, hashlib, re, html
from pathlib import Path
from datetime import datetime, timezone
ROOT = Path(__file__).resolve().parents[1]
VERSION = '1.1.0'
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

def validate(data, source_root=None):
    schema=read_json(ROOT/'references/knowledge.schema.json'); errors=schema_errors(data,schema,schema)
    if errors: return errors,[]
    warnings=[]; ids=set(); diagrams=set(); edges=set()
    def evidence_checks(es, label):
        for e in es:
            start,end=e.get('startLine'),e.get('endLine')
            if (start is None)!=(end is None) or (start is not None and start>end): errors.append(label+': invalid line range')
            if e['kind']=='git': continue
            p=Path(e['path'])
            if p.is_absolute() or '..' in re.split(r'[/\\]',e['path']) or re.match(r'^[A-Za-z]:|^\\',e['path']):
                errors.append(label+': evidence must use a safe relative path'); continue
            if source_root:
                root=Path(source_root).resolve(); fp=(root/p).resolve()
                if not fp.is_relative_to(root) or not fp.is_file(): errors.append(label+': missing/unsafe evidence '+e['path']); continue
                if end is not None:
                    try:
                        with fp.open('r',encoding='utf-8',errors='replace') as f: count=sum(1 for _ in f)
                        if end>count: errors.append(label+': line range exceeds file '+e['path'])
                    except OSError as ex: errors.append(label+': '+str(ex))
    def table_check(v,label):
        if isinstance(v,dict) and 'columns' in v and any(len(row)!=len(v['columns']) for row in v['rows']): errors.append(label+': table row width mismatch')
    for o in data['objects']:
        i=o['id']
        if i in ids: errors.append('duplicate object ID: '+i)
        ids.add(i)
        if o['status']=='confirmed' and not o['evidence']: errors.append(i+': confirmed requires evidence')
        evidence_checks(o['evidence'],i)
        for s in o['sections']:
            if 'table' in s: table_check(s['table'],i)
        for v in o.get('details',{}).values(): table_check(v,i)
    for r in data['relations']:
        key=(r['from'],r['to'],r['type'])
        if key in edges: errors.append('duplicate relation: '+str(key))
        edges.add(key)
        if r['from'] not in ids or r['to'] not in ids: errors.append('dangling relation: '+str(key))
        if r.get('status')=='confirmed' and not r.get('evidence'): errors.append(str(key)+': confirmed relation requires evidence')
        evidence_checks(r.get('evidence',[]),str(key))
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
    c=data['coverage']
    if 'scannedFiles' in c and 'totalFiles' in c and c['scannedFiles']>c['totalFiles']: errors.append('coverage: scannedFiles exceeds totalFiles')
    if not source_root: warnings.append('Local evidence paths and line ranges not checked (no --source-root).')
    warnings.append('Semantic accuracy, sensitive data and runtime behavior require manual review.')
    return errors,warnings

def build(data, out, theme, errors, warnings):
    # Protect the script-data boundary: all knowledge remains text, not executable markup.
    raw=json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026').replace('\u2028','\\u2028').replace('\u2029','\\u2029')
    state=json.dumps({'theme':theme,'errors':errors,'warnings':warnings},ensure_ascii=False).replace('<','\\u003c')
    template=(ROOT/'assets/shell.html').read_text(encoding='utf-8')
    css=(ROOT/'assets/atlas.css').read_text(encoding='utf-8'); js=(ROOT/'assets/atlas.js').read_text(encoding='utf-8')
    replacements={'@@TITLE@@':html.escape(data.get('project',{}).get('name','Atlas')),'@@CSS@@':css,'@@DATA@@':raw,'@@STATE@@':state,'@@JS@@':js,'@@THEME@@':theme}
    output=re.sub(r'@@(?:TITLE|CSS|DATA|STATE|JS|THEME)@@',lambda m:replacements[m.group()],template)
    out=Path(out); out.parent.mkdir(parents=True,exist_ok=True); out.write_text(output,encoding='utf-8')
    manifest={'projectName':data.get('project',{}).get('name'),'projectVersion':data.get('project',{}).get('version'),'sourceCommit':data.get('project',{}).get('commit'),'schemaVersion':data.get('schemaVersion'),'rendererVersion':VERSION,'designSystemVersion':VERSION,'analyzerVersion':VERSION,'theme':theme,'knowledgeSha256':hashlib.sha256(json.dumps(data,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest(),'validationErrors':errors,'validationWarnings':warnings,'builtAt':datetime.now(timezone.utc).isoformat(),'html':out.name}
    (out.parent/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print('Built:',out)

def main():
    p=argparse.ArgumentParser(description=__doc__); sub=p.add_subparsers(dest='cmd',required=True)
    for name in ['validate','build']:
        s=sub.add_parser(name); s.add_argument('knowledge'); s.add_argument('--source-root');
        if name=='build': s.add_argument('--theme',choices=THEMES,default=THEMES[0]); s.add_argument('--out',default='atlas-output/project-atlas.html'); s.add_argument('--allow-invalid',action='store_true')
    args=p.parse_args()
    try:
        data=read_json(args.knowledge); errors,warnings=validate(data,args.source_root)
        for w in warnings: print('WARNING:',w)
        for e in errors: print('ERROR:',e,file=sys.stderr)
        if args.cmd=='validate': print('Validation:', 'FAILED' if errors else 'PASSED'); return 1 if errors else 0
        if errors:
            if not args.allow_invalid: return 1
            schema=read_json(ROOT/'references/knowledge.schema.json')
            if schema_errors(data,schema,schema): print('Cannot render structurally invalid JSON.',file=sys.stderr); return 1
        build(data,args.out,args.theme,errors,warnings); return 0
    except (ValueError,OSError,TypeError) as e: print('ERROR:',e,file=sys.stderr); return 1
if __name__=='__main__': sys.exit(main())
