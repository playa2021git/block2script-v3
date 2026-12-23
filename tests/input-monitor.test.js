import test from 'node:test';
import assert from 'node:assert/strict';
import {Link} from '../native-scratch/usb.js';
import {virtualPin,axis} from '../native-scratch/input-monitor.js';

function serial() {
    const writes=[];
    const link=new Link({},()=>{},()=>{},()=>{});
    link.verified=true;
    link.writer={write:b=>writes.push([...b.slice(5,-1)])};
    link.accept(1,Uint8Array.of(5,0,0,2,0,0,0));
    return {link,writes};
}

test('passive state and temporary touch never reconfigure program-owned pins',async()=>{
    const {link,writes}=serial();
    assert.deepEqual([0,1,2].map(pin=>link.monitorPin(pin,'auto').value),[1,0,1]);
    assert.equal(writes.length,0);
    link.monitorPin(1,'touch');
    link.accept(1,Uint8Array.of(5,0,0,2,0,0,0));
    assert.equal(link.monitorPin(1,'touch').value,1);
    link.digitalRead(1);
    link.monitorPin(1,'touch');
    assert.deepEqual(writes,[[2,1,1],[2,1,0]]);
    await link.command([2,1,1]);
    const count=writes.length;
    assert.equal(link.monitorPin(1,'analog').mode,'touch');
    link.releaseTouch(1);
    assert.equal(writes.length,count);
    await link.command([37,2,1]);
    assert.equal(link.monitorPin(2,'analog').status,'イベント中');
    await link.command([36,0,2]);
    assert.equal(link.monitorPin(0,'touch').status,'使用中');
    assert.equal(writes.length,count+2);
});

test('ADC reads are shared, isolated by channel and blocked for outputs even after Stop',async()=>{
    const {link,writes}=serial();
    for(const pin of [0,1,2]) link.monitorPin(pin,'analog');
    const read=link.readADC(1);
    assert.deepEqual(writes,[[224],[225],[226]]);
    for(const pin of [2,1,0]) link.accept(32+pin,Uint8Array.of(pin,3));
    assert.ok((await read).message);
    assert.equal(link.monitorPin(1,'auto').value,769);
    for(const pin of [0,1,2]) await link.command([33+pin,pin,1]);
    for(const mode of ['analog','touch']) {
        for(const pin of [0,1,2]) assert.equal(link.monitorPin(pin,mode).status,'出力中');
        await link.command([241]);
    }
    assert.equal(writes.length,8);
    const next=link.readADC(0);
    link.accept(32,Uint8Array.of(0,2));
    await next;
    assert.equal(link.monitorPin(0,'auto').value,512);
});

test('virtual sensor, contact and output use independent values',()=>{
    const board={ports:[{part:'soil'},{part:'pir'},{}],pressed:new Set(['P2']),
        signal:()=>({}),analog:()=>741,high:p=>p===1};
    assert.deepEqual([0,1,2].map(pin=>virtualPin(board,pin,'auto')),[
        {mode:'analog',value:741},{mode:'digital',value:1},{mode:'touch',value:1}]);
    board.signal=()=>({level:0});
    assert.equal(virtualPin(board,0,'analog').status,'出力中');
    assert.deepEqual(virtualPin(board,1,'off'),{});
});

test('switching away and back drops old USB replies and the first conversion',()=>{
    const {link,writes}=serial();
    const analog=()=>link.monitorPin(0,'analog');
    const reply=n=>link.accept(32,Uint8Array.of(n&255,n>>8));
    link.resetMonitor(0,'off');
    link.monitorPin(0,'off');
    assert.equal(writes.length,0);
    link.resetMonitor(0,'analog');
    analog();
    assert.deepEqual(writes,[[36,0,0],[224]]);
    link.resetMonitor(0,'digital');
    assert.equal(link.monitorPin(0,'digital').value,undefined);
    link.resetMonitor(0,'analog');
    reply(140);
    assert.equal(analog().value,undefined);
    reply(250);
    assert.equal(analog().value,undefined);
    reply(838);
    assert.equal(analog().value,838);
    reply(840);
    assert.equal(writes.filter(([id])=>id===36).length,2);
    assert.equal(link.monitorPin(2,'digital').value,1);
});

test('initialization respects the project and does not disable outputs or touch',async()=>{
    const {link,writes}=serial();
    await link.command([33,0,1]);
    await link.command([2,1,1]);
    await link.command([37,2,2]);
    for(const pin of [0,1,2]) {
        link.resetMonitor(pin,'analog');
        link.monitorPin(pin,'analog');
    }
    assert.equal(writes.length,3);
});

test('zoom preserves raw values and keeps full scale for mixed inputs',()=>{
    const rows=[{mode:'analog',points:[[0,830/1023],[100,840/1023]]}];
    assert.deepEqual(axis(rows,true),[822,848]);
    assert.deepEqual(axis(rows,false),[0,1023]);
    rows.push({mode:'digital',points:[[0,1]]});
    assert.deepEqual(axis(rows,true),[0,1023]);
});
