import {chromium} from './qa/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
const url=process.env.BLOCK2SCRIPT_TEST_URL||'http://127.0.0.1:5175/block2script-v3/';
const browser=await chromium.launch({executablePath:process.env.BLOCK2SCRIPT_BROWSER});
const page=await browser.newPage({viewport:{width:1366,height:768},locale:'ja-JP'});
const errors=[];
page.on('pageerror',err=>{errors.push(err.message);console.error(err.message)});
page.setDefaultTimeout(15000);
const evaluate=(fn,arg)=>page.evaluate(fn,arg);
const wait=fn=>page.waitForFunction(fn);
const edit=async code=>{
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText(code);
};
const apply=async()=>{
    await page.click('#validate');
    assert.ok(await page.locator('#apply').isEnabled(),await page.locator('#status').textContent());
    await page.click('#apply');
    await wait(()=>document.querySelector('#status').textContent.includes('反映しました'));
    await page.click('#verify');
    assert.match(await page.locator('#status').textContent(),/差はありません/);
};
const save=async name=>{
    const bytes=Buffer.from(await evaluate(async()=>Array.from(new Uint8Array(await (await vm.saveProjectSb3()).arrayBuffer()))));
    if(name && [name,"1"].includes(process.env.WRITE_EXAMPLES)) await writeFile('examples/'+name+'.sb3',bytes);
    return bytes.toString('base64');
};
const load=async data=>evaluate(async encoded=>{
    const Bytes=document.querySelector('#scratch-frame').contentWindow.Uint8Array;
    await vm.loadProject(Bytes.from(atob(encoded),c=>c.charCodeAt(0)));
    vm.emitWorkspaceUpdate();
},data);
try {
    await page.goto(url);
    await wait(()=>document.querySelector('#target')?.textContent.includes('Block2Bot'));
    const start=await evaluate(()=>{
        const n=document.querySelector('#scratch-frame').contentWindow.scratchNative;
        window.vm=n.vm;
        window.first=vm.runtime.b2s;
        window.said=[];
        vm.runtime.on('SAY',(target,type,text)=>said.push(String(text)));
        return {modes:document.querySelectorAll('#layouts div button:not([hidden])').length,
            loaded:['microbitMore','b2sradio','b2sscale','tm2scratch','posenet2scratch'].map(id=>vm.extensionManager.isExtensionLoaded(id)),
            stored:JSON.parse(vm.toJSON()).extensions};
    });
    assert.deepEqual(start,{modes:10,loaded:[true,true,true,false,false],stored:[]});
    const blank=await save();
    const download=page.waitForEvent('download');
    await page.click('#help');
    await page.locator('#save-spec').evaluate(b=>b.click());
    const spec=JSON.parse(await readFile(await (await download).path(),'utf8'));
    if(await page.locator('#close-help').isVisible()) await page.click('#close-help');
    assert.ok(JSON.stringify(spec).includes('b2sradio_sendValue') && JSON.stringify(spec).includes('b2sscale_tare'));
    // A real workspace block must toggle the second board on delete, undo and redo.
    await evaluate(()=>{
        window.ws=document.querySelector('#scratch-frame').contentWindow.scratchNative.getController().workspace;
        ws.clearUndo();
        const block=ws.newBlock('b2sradio_whenNumber');
        block.initSvg();
        block.render();
    });
    await wait(()=>document.querySelector('#peer'));
    await evaluate(()=>ws.getAllBlocks(false).find(b=>b.type==='b2sradio_whenNumber').dispose(false));
    await wait(()=>!document.querySelector('#peer'));
    await evaluate(()=>ws.undo(false));
    await wait(()=>document.querySelector('#peer'));
    await evaluate(()=>ws.undo(true));
    await wait(()=>!document.querySelector('#peer'));
    await edit('// scratch.b2sradio_sendNumber({VALUE:42})');
    await page.waitForTimeout(600);
    assert.equal(await page.locator('#peer').count(),0);
    await edit(await readFile('examples/radio.b2s','utf8'));
    await page.waitForSelector('#peer');
    await apply();
    await wait(()=>first.peer);
    const radio=await save('radio');
    assert.deepEqual(await evaluate(()=>JSON.parse(vm.toJSON()).extensions.sort()),['b2sradio','microbitMore']);
    await page.click('#run');
    await page.locator('#board > .pcb button').first().click();
    await wait(()=>first.peer?.read('Number').data===42 && document.querySelectorAll('#peer-leds i[style*="opacity: 1"]').length===16);
    assert.equal(await page.locator('#leds i[style*="opacity: 1"]').count(),0);
    await page.locator('#peer .pcb button').first().click();
    await wait(()=>said.includes('42') && first.read('Number').data===42);
    await evaluate(async()=>{
        await first.peer.setGroup(2);
        await first.send('String','blocked');
    });
    assert.equal(await evaluate(()=>first.peer.read('String').data),undefined);
    assert.match(await page.locator('#traffic').textContent(),/グループ違い/);
    await evaluate(async()=>{
        await first.peer.setGroup(1);
        await first.send('String','文字');
        await first.peer.send('Value',3.25,'score');
    });
    assert.deepEqual(await evaluate(()=>[first.peer.read('String').data,first.read('Value').data,first.read('Value').name]),['文字',3.25,'score']);
    assert.equal(await evaluate(()=>document.body.scrollWidth),1366);
    await page.click('#undo');
    await wait(()=>!document.querySelector('#peer'));
    await load(radio);
    await wait(()=>first.peer && document.querySelector('#peer'));
    await page.click('#run');
    await page.locator('#peer .pcb button').first().click();
    await wait(()=>first.read('Number').data===42);
    await load(blank);
    await wait(()=>!document.querySelector('#peer') && document.querySelector('#target').textContent.includes('0 ブロック'));
    await edit(await readFile('examples/scale.b2s','utf8'));
    await apply();
    await save('scale');
    await page.click('#choose');
    await page.locator('#layouts div button').nth(7).click();
    await page.click('#run');
    await wait(()=>said.includes('重量センサをつないでください'));
    await page.check('#scaleToggle');
    await page.locator('#mass').fill('540');
    await wait(()=>said.includes('540 g'));
    await page.locator('#board > .pcb button').first().click();
    await wait(()=>said.at(-1)==='0 g');
    await page.locator('#mass').fill('605');
    await wait(()=>said.at(-1)==='65 g');
    await page.click('#halt');
    await load(blank);
    await wait(()=>document.querySelector('#target').textContent.includes('0 ブロック'));
    await edit(await readFile('examples/outputs.b2s','utf8'));
    await apply();
    await save('outputs');
    assert.deepEqual(await evaluate(()=>JSON.parse(vm.toJSON()).extensions),['microbitMore']);
    await load(blank);
    await wait(()=>document.querySelector('#target').textContent.includes('0 ブロック'));
    await edit(await readFile('examples/io.b2s','utf8'));
    await apply();
    await save('io');
    assert.deepEqual(await evaluate(()=>JSON.parse(vm.toJSON()).extensions),['microbitMore']);
    await page.click('#run');
    await page.locator('#board > .pcb button').last().click();
    await wait(()=>document.querySelector('#port0 .module output')?.value==='100%');
    await page.locator('#board > .pcb button').first().click();
    await wait(()=>document.querySelector('#port0 .module output')?.value==='0%');
    await page.locator('#board > .pcb .touch-pad').click();
    await wait(()=>first.board.tone.includes('440'));
    await wait(()=>!first.board.tone);
    await page.click('#halt');
    await page.locator('#board > .pcb [data-touch="P1"]').click();
    assert.ok(await evaluate(()=>vm.runtime.peripheralExtensions.microbitMore.getButtonEventTimestamp('P1','CLICK')));
    await evaluate(async()=>{
        const d=vm.runtime.peripheralExtensions.microbitMore;
        await d.setPullMode(13,2);
        await d.listenPinEventType(13,1);
    });
    await page.click('#accessory .extra-inputs summary');
    await page.selectOption('#accessory .pin','13');
    await wait(()=>document.querySelector('#accessory .extra-inputs output').value.includes('HIGH'));
    await page.selectOption('#accessory .input','0');
    assert.ok(await evaluate(()=>vm.runtime.peripheralExtensions.microbitMore.getPinEventValue(13,3)>0));
    await page.selectOption('#accessory .gesture','FREEFALL');
    await page.click('#accessory .extra-inputs button');
    assert.ok(await evaluate(()=>vm.runtime.peripheralExtensions.microbitMore.getGestureEventTimestamp('FREEFALL')));
    // The separate original Scratch extension keeps its opcodes, sharing V3 I/O.
    assert.equal(await evaluate(()=>{
        vm.extensionManager.loadExtensionIdSync('microbit');
        first.board.press('B',true);
        return vm.runtime._primitives.microbit_isButtonPressed({BTN:'B'});
    }),true);
    await evaluate(async()=>{
        first.board.press('B',false);
        await vm.runtime._primitives.microbit_displaySymbol({MATRIX:'1'.repeat(25)});
    });
    await wait(()=>document.querySelectorAll('#leds i[style*="opacity: 1"]').length===25);
    const legacy=await readFile('tests/fixtures/stretch-three.sb3');
    await load(legacy.toString('base64'));
    assert.ok(!JSON.parse(await evaluate(()=>vm.toJSON())).extensions.some(id=>id.startsWith('b2s')));
    assert.deepEqual(errors,[]);
    console.log('PASS defaults, AI specification, independent simulations, radio, scale, Script, Undo, SB3 and legacy fixture.');
}finally{await browser.close();}
