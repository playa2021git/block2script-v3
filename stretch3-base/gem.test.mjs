import {chromium} from './qa/node_modules/playwright/index.mjs';
import {mockCamera} from '../tests/browser-native-ui.mjs';
import {readFile,readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {dictionary} from '../scripts/gem-dictionary.mjs';
const browser=await chromium.launch({executablePath:process.env.BLOCK2SCRIPT_BROWSER});
try {
const context=await browser.newContext({locale:'ja-JP'});
await mockCamera(context);
const page=await context.newPage();
await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort());
await page.goto(process.env.BLOCK2SCRIPT_TEST_URL || 'http://127.0.0.1:5175/block2script-v3/');
await page.waitForFunction(()=>document.querySelector('#target')?.textContent.includes('Block2Bot'));
const builtin=new Set();
for(const id of ['default','all']){
    if(id==='all') for(const id of ['pen','music','translate','text2speech','speech2scratch','tm2scratch','ml2scratch','posenet2scratch'])
        await page.evaluate(id=>document.querySelector('#scratch-frame').contentWindow.scratchNative.vm.extensionManager.loadExtensionURL(id),id);
    await page.waitForTimeout(350);
    const download=page.waitForEvent('download');
    await page.locator('#save-spec').evaluate(b=>b.click());
    const data=JSON.parse(await readFile(await (await download).path(),'utf8'));
    console.log(id,data.blocks?.length);
    if(id==='default') data.blocks.forEach(b=>builtin.add(b.opcode));
    else await dictionary(data,builtin,process.argv.includes('--write'));
}
const root='docs/gem-knowledge/';
const status=()=>page.locator('#status').textContent();
async function validate(code){
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText(code);
    await page.click('#validate');
    return page.locator('#apply').isEnabled();
}
await page.evaluate(()=>{
    window.unit=document.querySelector('#scratch-frame').contentWindow.scratchNative.vm.runtime.b2s;
    window.board=unit.board;
    window.bits=()=>[...document.querySelectorAll('#leds i')].map(i=>+i.style.opacity>0?'1':'0').join('');
});
const expectBits=bits=>page.waitForFunction(expected=>window.bits()===expected,bits,{timeout:4000});
const dark='0'.repeat(25),moon='0011001100011000110100110';
const press=async()=>{
    await page.evaluate(()=>board.press('A',true));
    await page.waitForTimeout(120);
    await page.evaluate(()=>board.press('A',false));
};
async function simulate(code){
    await page.click('#run');
    // Let flag scripts initialize the group and variables before injecting input.
    await page.waitForTimeout(300);
    if(code.includes('microbitMore_isPinHigh')){
        await page.evaluate(()=>{board.light=0;board.setInput(0,1);});
        await expectBits('1'.repeat(25));
        await page.evaluate(()=>board.setInput(0,0));
        await expectBits(dark);
        await page.evaluate(()=>{board.light=255;board.setInput(0,1);});
        await page.waitForTimeout(400);
        assert.equal(await page.evaluate(()=>bits()),dark);
    }else if(code.includes('b2sscale_tare')){
        await page.evaluate(()=>{board.mountScale(true);board.weigh(200);});
        await expectBits(moon);
        await press();
        await page.waitForFunction(()=>unit.weight()===0);
        await expectBits(dark);
        await page.evaluate(()=>board.mountScale(false));
    }else if(code.includes('playNote')){
        await press();
        await expectBits(moon);
        await page.waitForFunction(()=>board.tone.startsWith('262 Hz'));
        await page.waitForFunction(()=>board.tone.startsWith('392 Hz'));
        await expectBits(dark);
    }else if(code.includes('sendNumber')){
        await page.waitForFunction(()=>unit.peer && unit.group===2);
        await page.evaluate(async()=>{await unit.peer.setGroup(2);board.mountScale(true);board.weigh(244);});
        await press();
        await page.waitForFunction(()=>unit.peer.read('Number').data===244);
    }else{
        await page.waitForFunction(()=>unit.peer && unit.group===2);
        await page.evaluate(async()=>{await unit.peer.setGroup(2);await unit.peer.send('Number',200);});
        await expectBits('0101011111111110111000100');
        await page.evaluate(()=>unit.peer.send('Number',199));
        await expectBits(dark);
    }
    await page.click('#halt');
    const saved=await page.evaluate(async()=>{
        const vm=unit.vm;
        const Bytes=document.querySelector('#scratch-frame').contentWindow.Uint8Array;
        const signature=()=>Object.values(vm.editingTarget.blocks._blocks).map(b=>b.opcode).sort();
        const before=signature();
        const data=await (await vm.saveProjectSb3()).arrayBuffer();
        await vm.loadProject(new Bytes(data));
        vm.emitWorkspaceUpdate();
        return [before,signature()];
    });
    assert.ok(saved[0].length);
    assert.deepEqual(saved[0],saved[1]);

}
const examples=await readFile(root+"07_B2S_VERIFIED_EXAMPLES.md","utf8");
for(const op of builtin) if(op.startsWith("b2s") && !op.includes("_menu_")) assert.ok(examples.includes("scratch."+op+"("),op);
const caseFiles=(await readdir('docs/gem-kit/cases')).filter(f=>f.endsWith('.txt')).sort();
assert.equal(caseFiles.length,10);
const prompts=await Promise.all(caseFiles.map(f=>readFile('docs/gem-kit/cases/'+f,'utf8')));
assert.ok(prompts[0].includes('信号（OUT）：P0') && prompts[1].includes('信号（OUT）：未確認'));
assert.ok(prompts[2].includes('200g') && prompts[2].includes('0.25秒'));
assert.ok(prompts[3].includes('120 BPM') && prompts[3].includes('音量40%'));
assert.ok(prompts[4].includes('グループ2') && prompts[4].includes('200g'));
assert.ok(prompts[5].includes('自分で細かく決める') && prompts[6].includes('AIにおまかせ'));
assert.ok(prompts[7].includes('連続給水') && prompts[8].includes('HC-SR04'));
assert.ok(prompts[9].includes('体育館に集合です') && Buffer.byteLength('体育館に集合です')>19);
let count=0,simulations=0;
for(const f of (await readdir(root)).sort()){
    const source=await readFile(root+f,'utf8');
    for(const [,code] of source.matchAll(/^```javascript\n([\s\S]*?)^```/gm)){
        const name=f+' '+(++count);
        assert.ok(await validate(code),name+' '+await status());
        await page.click('#apply');
        await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('反映しました'),null,{timeout:5000});
        await page.click('#verify');
        assert.match(await status(),/差はありません/,name+' '+await status());
        if(f.startsWith('07') && simulations<5){await simulate(code);simulations++;}
        console.log('PASS',name);
    }
}
assert.ok(count>=25);assert.equal(simulations,5);
for(const invalid of ['scratch.b2sradio_send({VALUE:1});','scratch.microbitMore_setAnalogOut({PIN:"P0",LEVEL:60});','scratch.b2smusic_playNote({NOTE:"ド",BEATS:"1",MODE:"wait"});','scratch.b2sscale_read({});','let x=2;','scratch.b2sradio_sendNumber({});']){
    assert.ok(!await validate('scratch.script({x:20,y:20},()=>{'+invalid+'});'),invalid);
}
console.log('Rejected invalid inputs');
}finally{await browser.close();}
