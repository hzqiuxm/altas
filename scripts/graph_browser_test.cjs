#!/usr/bin/env node
'use strict';

// Node 22+, a local Chromium executable and a built M1/M3 graph HTML.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {pathToFileURL} = require('node:url');
const {parseArgs} = require('node:util');

const {values, positionals} = parseArgs({
  allowPositionals:true,
  options:{
    chromium:{type:'string'},
    pilot:{type:'string'},
    legacy:{type:'string'}
  }
});
const executable = values.chromium || process.env.CHROMIUM_PATH;
if (!executable || positionals.length !== 1) {
  console.error('Usage: node scripts/graph_browser_test.cjs [--chromium <executable>] [--pilot <file>] [--legacy <file>] <M1/M3 HTML>');
  console.error('CHROMIUM_PATH supplies the executable when --chromium is omitted.');
  process.exit(2);
}

const delay = milliseconds => new Promise(resolve => setTimeout(resolve,milliseconds));
const temporaryRoot = fs.realpathSync(os.tmpdir());
const temporary = fs.mkdtempSync(path.join(temporaryRoot,'atlas-graph-test-'));
const browser = spawn(executable, [
  '--headless', '--no-first-run', '--disable-background-networking', '--remote-debugging-port=0',
  '--user-data-dir='+path.join(temporary,'profile'), 'about:blank'
], {stdio:['ignore','ignore','pipe'], windowsHide:true});
const stopped = new Promise(resolve => browser.once('close',resolve));

function devtoolsAddress() {
  return new Promise((resolve,reject) => {
    const timer = setTimeout(() => reject(new Error('Chromium DevTools did not start.')),7500);
    let stderr = '';
    browser.once('error',error => {clearTimeout(timer); reject(error);});
    browser.once('exit',code => {clearTimeout(timer); reject(new Error('Chromium exited with code '+code+'\n'+stderr));});
    browser.stderr.on('data',chunk => {
      stderr += chunk;
      const match = stderr.match(/DevTools listening on ws:\/\/([^/]+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
  });
}

async function run() {
  const endpoint = await devtoolsAddress();
  const targets = await (await fetch('http://'+endpoint+'/json/list')).json();
  const tab = targets.find(target => target.type === 'page');
  assert.ok(tab,'No Chromium page target');
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve,reject) => {
    socket.addEventListener('open',resolve,{once:true});
    socket.addEventListener('error',reject,{once:true});
  });
  let requestId = 0;
  const pending = new Map();
  const exceptions = [];
  const externalRequests = [];
  const downloads = [];
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') {
      const issue = message.params.exceptionDetails;
      exceptions.push(issue.exception?.description || issue.text);
    }
    if (message.method === 'Network.requestWillBeSent' && /^https?:/.test(message.params.request.url)) {
      externalRequests.push(message.params.request.url);
    }
    if (message.method === 'Browser.downloadProgress' && message.params.state === 'completed') {
      downloads.push(message.params);
    }
    const callbacks = pending.get(message.id);
    if (!callbacks) return;
    pending.delete(message.id);
    clearTimeout(callbacks.timer);
    if (message.error) callbacks.reject(new Error(message.error.message));
    else callbacks.resolve(message.result);
  };
  const send = (method,params = {}) => new Promise((resolve,reject) => {
    const id = ++requestId;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('Chromium did not respond to '+method));
    },8000);
    pending.set(id,{resolve,reject,timer});
    socket.send(JSON.stringify({id,method,params}));
  });
  async function evaluate(runInPage,...args) {
    const expression = '('+runInPage.toString()+')('+args.map(arg => JSON.stringify(arg)).join(',')+')';
    const response = await send('Runtime.evaluate',{expression,returnByValue:true});
    assert.equal(response.exceptionDetails,undefined,JSON.stringify(response.exceptionDetails));
    return response.result.value;
  }
  async function until(check,description) {
    for (let retry = 0; retry < 60; retry++) {
      if (await check()) return;
      await delay(75);
    }
    assert.fail('Timed out waiting for '+description);
  }
  const viewport = (width,height,mobile = false) => send('Emulation.setDeviceMetricsOverride',{
    width,height,deviceScaleFactor:1,mobile
  });
  const count = selector => evaluate(selector => document.querySelectorAll(selector).length,selector);
  const text = selector => evaluate(selector => document.querySelector(selector)?.textContent,selector);
  const hash = () => evaluate(() => location.hash);
  const click = selector => evaluate(selector => {
    const control = document.querySelector(selector);
    if (!control) throw new Error('Missing control '+selector);
    control.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
  },selector);
  const file = async (filename,fragment = '') => {
    const url = pathToFileURL(path.resolve(filename)).href;
    const navigation = await send('Page.navigate',{url:url+fragment});
    assert.equal(navigation.errorText,undefined);
    await until(() => evaluate(url => location.href.startsWith(url) && document.readyState === 'complete',url),'local HTML');
  };
  const mode = async id => {
    const selector = '[data-mode="'+id+'"]';
    await click(selector);
    await until(() => count(selector+'[aria-pressed="true"]'),'mode '+id);
  };

  try {
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await viewport(1440,900);
    await file(positionals[0],'#graphs');
    await until(() => count('.kg-node'),'M1/M3 graph');
    assert.equal(await count('.kg-node'),7);
    assert.equal(await count('.kg-edge'),7);
    const initialNode = new URLSearchParams((await hash()).split('?')[1]).get('selected');
    for (const value of ['main_chain','trace','impact','overview']) {
      await mode(value);
      assert.ok(await count('.kg-node'),'Expected a graph focus in '+value);
      if (['trace','impact'].includes(value)) {
        const focus = new URLSearchParams((await hash()).split('?')[1]).get('focusId');
        assert.equal(focus,initialNode,'Selected object should carry into '+value);
      }
    }
    await file(positionals[0],'#graphs');
    await until(async () => await count('.kg-edge') === 7,'unfocused graph with all example edges');

    const labels = await evaluate(() => JSON.parse(document.querySelector('#atlas-data').textContent).relations.map(edge => edge.label));
    for (const label of labels) {
      await evaluate(label => {
        const edge = Array.from(document.querySelectorAll('.kg-edge'))
          .find(item => item.getAttribute('aria-label').endsWith('，'+label));
        if (!edge) throw new Error('Missing edge '+label);
        edge.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
      },label);
      const content = await text('.kg-inspector-content');
      assert.match(content,/匹配条件/);
      assert.match(content,/关联字段/);
      await click('[data-detail-tab="evidence"]');
      assert.ok(await count('.kg-inspector-content .evidence'));
    }
    await evaluate(() => {
      const node = Array.from(document.querySelectorAll('.kg-node'))
        .find(item => item.getAttribute('aria-label').includes('甲的任务实例'));
      node.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    });
    assert.match(await text('.kg-inspector-title'),/甲的任务实例/);
    const selectedLink = await hash();
    await click('.kg-actions a[href^="#object/"]');
    await until(async () => (await hash()).startsWith('#object/'),'linked document');
    await evaluate(() => history.back());
    await until(async () => await hash() === selectedLink && await count('.kg-page'),'restored graph');
    assert.match(await text('.kg-inspector-title'),/甲的任务实例/);

    const viewBox = () => evaluate(() => document.querySelector('.kg-svg').getAttribute('viewBox'));
    const initialViewBox = await viewBox();
    await click('button[aria-label="放大图谱"]');
    assert.notEqual(await viewBox(),initialViewBox);
    await click('button[aria-label="适应画布并重置视口"]');
    assert.equal(await viewBox(),initialViewBox);

    await click('.kg-viewport-controls a[href="#graph-gallery"]');
    await until(() => count('.kg-gallery-card'),'original diagrams');
    await click('.kg-gallery-card');
    await until(() => count('.trace-edge'),'original branch diagram');
    assert.equal(await count('.trace-edge'),7);

    await file(values.pilot || positionals[0],'#graphs');
    for (const width of [1440,1280,768,390]) {
      await viewport(width,900,width === 390);
      const overflow = await evaluate(() => document.documentElement.scrollWidth > innerWidth+1);
      assert.equal(overflow,false,'Page overflow at '+width+'px');
    }
    await viewport(1440,900);
    if (values.pilot) {
      await mode('impact');
      const ringFill = await evaluate(() => getComputedStyle(document.querySelector('.kg-guides ellipse')).fill);
      assert.equal(ringFill,'none','Impact guides remain transparent');
      assert.match(await evaluate(() => document.querySelector('.kg-inspector').textContent),/候选影响 3/);
      await evaluate(() => Array.from(document.querySelectorAll('.kg-inspector button'))
        .find(control => control.textContent.startsWith('候选 · ')).click());
      assert.match(await evaluate(() => document.querySelector('.kg-inspector').textContent),/按配置传播的候选影响，需复核/);
      await mode('overview');
    }
    const directory = path.join(temporary,'downloads');
    fs.mkdirSync(directory);
    await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:directory,eventsEnabled:true});
    for (const [index,format] of ['SVG','PNG'].entries()) {
      await click('.kg-export summary');
      await evaluate(format => {
        const control = Array.from(document.querySelectorAll('.kg-export button'))
          .find(button => button.textContent === format);
        control.click();
      },format);
      await until(() => downloads.length > index,format+' file download');
    }
    const names = fs.readdirSync(directory);
    const svg = names.find(name => name.endsWith('.svg'));
    const png = names.find(name => name.endsWith('.png'));
    assert.ok(svg && png);
    assert.match(fs.readFileSync(path.join(directory,svg),'utf8'),/<svg/);
    assert.deepEqual(Array.from(fs.readFileSync(path.join(directory,png)).subarray(0,8)),[137,80,78,71,13,10,26,10]);

    if (values.legacy) {
      await file(values.legacy,'#graphs');
      await click('.kg-index summary');
      const graphObjects = await evaluate(() => JSON.parse(document.querySelector('#atlas-data').textContent).objects.length);
      assert.equal(await count('.kg-index-list button'),graphObjects);
      if (graphObjects > 24) assert.ok(await count('.kg-node[data-kind="aggregate"]'));
    }

    assert.deepEqual(exceptions,[]);
    assert.deepEqual(externalRequests,[]);
    console.log('PASS: Chromium file://, four modes, seven edge details, keyboard, document history, gallery, viewport, SVG/PNG, four screen widths, no JS/HTTP errors.');
    if (values.legacy) console.log('PASS: Legacy knowledge with no profile exposes its complete object index.');
  } finally {
    socket.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  browser.kill();
  await stopped;
  const resolved = fs.realpathSync(temporary);
  if (path.dirname(resolved) === temporaryRoot && path.basename(resolved).startsWith('atlas-graph-test-')) {
    fs.rmSync(resolved,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  }
});
