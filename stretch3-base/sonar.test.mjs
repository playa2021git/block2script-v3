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
            loaded:['microbitMore','b2sradio','b2sscale','b2ssonar','tm2scratch','posenet2scratch'].map(id=>vm.extensionManager.isExtensionLoaded(id)),
            stored:JSON.parse(vm.toJSON()).extensions};
    });
    assert.deepEqual(start,{modes:10,loaded:[true,true,true,true,false,false],stored:[]});
    await evaluate(()=>first.board.simulate());
    await page.frameLocator("#scratch-frame").getByText("超音波距離センサ",{exact:true}).first().click();
    await edit(await readFile('examples/sonar.b2s','utf8'));
    await apply();
    const data=await save('sonar');
    await load(data);
    await page.click('#run');
    await wait(()=>said.includes('50 cm'));
    await wait(()=>vm.runtime.getSpriteTargetByName('Block2Bot').size===30);
    await evaluate(()=>{first.board.ports[0].value=20;first.board.measure();});
    await wait(()=>vm.runtime.getSpriteTargetByName('Block2Bot').size===40);
    await evaluate(()=>{first.board.ports[0].value=13;first.board.measure();});
    await wait(()=>said.includes('13 cm'));
    await wait(()=>vm.runtime.getSpriteTargetByName('Block2Bot').size===70);
    await page.keyboard.press('Space');
    await wait(()=>first.sonar.read()===0);
    await evaluate(()=>vm.stopAll());
    assert.equal(await evaluate(()=>first.sonar.read()),0);
    assert.deepEqual(errors,[]);
    console.log('sonar OK');
}finally{await browser.close();}
