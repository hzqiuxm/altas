"""Optional Chromium smoke tests (in-memory default; ATLAS_FILE_TEST=1 for file navigation); pip install playwright, install Chromium or set CHROMIUM_PATH."""
from pathlib import Path
import os, tempfile, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from atlas import ROOT, read_json, validate, build, THEMES
from playwright.sync_api import sync_playwright
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
with tempfile.TemporaryDirectory() as tmp:
    base=Path(tmp); data=read_json(ROOT/'examples/project-knowledge.json'); errors,warnings=validate(data,ROOT)
    for theme in THEMES: build(data,base/theme/'project-atlas.html',theme,errors,warnings)
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=tmp));threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            options={'headless':True}; path=os.environ.get('CHROMIUM_PATH');
            if path: options['executable_path']=path
            browser=p.chromium.launch(**options)
            for theme in THEMES:
                page=browser.new_page(viewport={'width':1440,'height':960}); errors=[]; external=[]
                page.on('pageerror',lambda e: errors.append(str(e))); page.on('request',lambda r: external.append(r.url) if r.url.startswith(('https://','http://')) and not r.url.startswith('http://127.0.0.1:') else None)
                page.goto((base/theme/'project-atlas.html').as_uri()) if os.environ.get('ATLAS_FILE_TEST')=='1' else page.set_content((base/theme/'project-atlas.html').read_text(encoding='utf-8')); page.locator('h1').wait_for(); assert theme==page.locator('html').get_attribute('data-theme'); assert page.locator('.metric').count()==8
                if os.environ.get('PREVIEW_DIR'): page.screenshot(path=str(Path(os.environ['PREVIEW_DIR'])/theme/'preview.png'))
                page.locator('#searchOpen').click();page.locator('#searchInput').fill('demo_order');page.locator('#searchResults a[href="#object/DB-order"]').click();page.wait_for_url('**/#object/DB-order');assert page.locator('table').count()==1
                page.locator('.relation a').filter(has_text='订单应收金额计算').click();page.wait_for_url('**/#object/BR-amount');assert page.locator('h1').inner_text()=='订单应收金额计算';page.locator('#level-3 summary').click();assert page.locator('#level-3').get_attribute('open') is not None
                page.locator('.relation a[href="#object/DB-order"]').click();page.wait_for_url('**/#object/DB-order');page.locator('.diagram-toolbar button',has_text='+').click();page.locator('.diagram a[href="#object/DB-payment"]').click();page.wait_for_url('**/#object/DB-payment');page.locator('#theme').select_option('orange-energy' if theme!='orange-energy' else 'black-gold');assert page.locator('html').get_attribute('data-theme')!=theme
                page.set_viewport_size({'width':390,'height':844});page.locator('#menu').click();assert page.locator('#sidebar').is_visible();page.locator('#nav a[href="#home"]').click();page.wait_for_url('**/#home');assert not page.locator('#sidebar').is_visible();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors, errors;assert not external,external;print(theme,'PASS');page.close()
            browser.close()
    finally: server.shutdown()
