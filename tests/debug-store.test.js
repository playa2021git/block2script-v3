import test from 'node:test';
import assert from 'node:assert/strict';
import {createTrace} from '../native-scratch/debug-store.js';

function setup(){
    const blocks={_blocks:{}};
    for(const [id,opcode] of Object.entries({flag:'event_whenflagclicked',pin:'microbitMore_getAnalogValue',
        branch:'control_if_else',led:'microbitMore_displayMatrix',note:'text'})) {
        blocks._blocks[id]={id,opcode,shadow:id==='note'};
    }
    const target={isOriginal:true,blocks,getName:()=>'ロボット'};
    const runtime={targets:[target],getIsHat:op=>op.startsWith('event_')};
    const trace=createTrace(runtime);
    const reset=()=>trace.reset(()=>'',true);
    reset();
    const thread={target};
    const run=(id,...args)=>runtime.b2sTrace(thread,id,blocks._blocks[id].opcode,...args);
    return {runtime,trace,thread,run,reset};
}

test('counts events, sensor results, decisions and commands independently',()=>{
    const {trace,thread,run}=setup();
    assert.equal(trace.rows.length,4);
    const [flag,pin,branch,led]=trace.rows;
    thread.stackClick=true;
    run('flag');
    thread.stackClick=false;
    run('flag');
    assert.deepEqual([flag.count,flag.clicks],[1,1]);
    run('pin',81.8);
    assert.equal(pin.value,'81.8');
    for(const v of [0,'0','false','FALSE','',false,true,1,'1']) run('branch',undefined,v);
    assert.deepEqual([branch.count,branch.yes],[9,3]);
    assert.equal(led.count,0);
    run('led',null,null,true);
    assert.equal(led.errors,1);
    assert.equal(led.count,0);
    run('led');
    assert.equal(led.count,1);
});

test('bounded history, session isolation, clone grouping and cleanup',()=>{
    const {runtime,trace,thread,run,reset}=setup();
    thread.target={...thread.target,isOriginal:false};
    for(let n=0;n<340;n++) run('flag');
    assert.equal(trace.rows[0].count,340);
    assert.equal(trace.history.length,300);
    const observer=runtime.b2sTrace;
    trace.listen(false);
    assert.equal(runtime.b2sTrace,undefined);
    reset();
    assert.notEqual(runtime.b2sTrace,observer);
    assert.equal(trace.rows[0].count,0);
    assert.equal(trace.history.length,0);
});
