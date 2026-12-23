import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {classroom} from '../native-scratch/radio.js';
import {attachMore} from '../native-scratch/more.js';

test('a synchronized stack click runs only that stack, preserving stops and session isolation',async()=>{
    const runtime = new EventEmitter();
    let stops = 0;
    const writes = [];
    const device = {
        buttonEvents:{A:{},B:{},LOGO:{}}, gestureEvents:{},
        configMic:async()=>false, readSoundLevel:()=>17, readMagneticForce:()=>18,
        readCompassHeading:()=>19, playTone:()=>writes.push('tone'), stopTone:()=>writes.push('stop'),
        getButtonEventTimestamp(name,event){return this.buttonEvents[name][event];},
        getGestureEventTimestamp(name){return this.gestureEvents[name];},
        isTouched:()=>false, readPitch:()=>0, readRoll:()=>0, readAcceleration:()=>0,
        readAnalogIn(){},setPinOutput(){},setPinPWM(){},sendData(){},
        setPinServo(){writes.push("servo");}, readDigitalLevel:()=>1,
        readLightLevel:()=>255, readTemperature:()=>20, isButtonPressed:()=>false,
        scan(){this._ble = {};},
        isConnected(){return !!this._ble;},
        disconnect(){this._ble = null;},
        async updateState(){this.buttonState = {};},
        displayText(){return this.sendCommandSet([{}]);},
        displayPixels(){return this.sendCommandSet([{}]);},
        sendCommandSet(batch){return this.sendCommand(batch[0]);},
        sendCommand(command){writes.push(command);}
    };
    const board = attachMore({runtime,stopAll(){stops++;}},device,()=>{});
    board.simulate();
    await device.setPinServo(0,180);
    assert.equal(board.ports[0].angle,180);
    board.selectPart(0,'pir');
    board.ports[0].motion = true;
    assert.equal(device.readDigitalLevel(0),1);
    assert.equal(device.readDigitalLevel(1),0);
    board.selectPart(0,'none');
    assert.equal(device.readDigitalLevel(0),0);
    assert.equal(await device.configMic(true),true);
    await device.playTone(440,50);
    await device.stopTone();
    board.press('B',true);
    assert.ok(device.isButtonPressed('B'));
    board.press('B',false);
    assert.ok(device.getButtonEventTimestamp('B','CLICK'));
    runtime.emit('PROJECT_START');
    device.sendCommandSet([{}]);
    board.press('LOGO',true);
    assert.equal(device.isTouched('LOGO'),true);
    board.shake();
    const shake = device.getGestureEventTimestamp('SHAKE');
    assert.ok(shake);
    board.shake();
    assert.equal(device.getGestureEventTimestamp('SHAKE'),shake);
    board.tilt(0,-45);
    const left = device.getGestureEventTimestamp('TILT_LEFT');
    assert.ok(left);
    board.tilt(0,-60);
    assert.equal(device.getGestureEventTimestamp('TILT_LEFT'),left);
    device.scan();
    assert.equal(await device.configMic(true),false);
    assert.equal(device.readSoundLevel(),17);
    assert.equal(device.readMagneticForce('x'),18);
    assert.equal(device.readCompassHeading(),19);
    board.shake();
    assert.equal(device.getGestureEventTimestamp('SHAKE'),undefined);
    board.tilt(60,0);
    assert.equal(device.isTouched('LOGO'),false);
    assert.equal(device.readPitch(),0);
    assert.equal(device.readRoll(),0);
    assert.deepEqual(device.gestureEvents,{});
    assert.deepEqual(device.buttonEvents.LOGO,{});
    runtime.emit('PROJECT_START');
    const thread = {
        topBlock:'flag',stackClick:true,
        target:{blocks:{getBlock:()=>({opcode:'event_whenflagclicked'})}}
    };
    device.sendCommandSet([{id:34}],{thread}); // Not synchronized yet.
    await device.updateState();
    device.sendCommandSet([{}]);
    assert.equal(writes.length,0);
    const clickBatch=[{id:34}];
    device.sendCommandSet(clickBatch,{thread});
    device.sendCommandSet([{id:35}],{thread:{...thread,updateMonitor:true}});
    thread.stackClick=false;
    device.sendCommandSet([{id:35}],{thread}); // Click did not arm other scripts.
    assert.deepEqual(writes.splice(0),[{id:34}]);
    const edges=new Map([['tm2scratch_whenReceived',true],['tm2scratch_whenReceivedSoundLabel',true],['other',true]]);
    const target={blocks:{getScripts:()=>Array.from(edges.keys()),getBlock:opcode=>({opcode})},
        updateEdgeActivatedValue:(id,value)=>edges.set(id,value)};
    runtime.targets=[target];
    const send=topBlock=>device.sendCommandSet([{id:65}],{thread:{target,topBlock}});
    send('tm2scratch_whenReceived');
    assert.equal(writes.length,0);
    board.startTM();
    assert.deepEqual([...edges.values()],[false,false,true]);
    for(const id of edges.keys()){send(id);edges.set(id,true);}
    assert.deepEqual(writes.splice(0),[{id:65},{id:65}]);
    runtime.emit('B2S_TM_RESET','tm2scratch_whenReceived');
    assert.deepEqual([...edges.values()],[false,true,true]);
    runtime.emit('PROJECT_STOP_ALL');
    send('tm2scratch_whenReceivedSoundLabel');
    assert.equal(writes.length,0);
    // Start only radio reception after USB sync, without a green flag.
    const unit=classroom({runtime},device,board,()=>{});
    unit.setGroup(77);
    const packet=new Uint8Array(10);
    new DataView(packet.buffer).setFloat64(2,42,true);
    const hats=[];
    runtime.startHats=opcode=>{
        const started={...thread};
        hats.push([opcode,started]);
        return [started];
    };
    unit.receiveUSB(52,Uint8Array.of(77,6,0,0,1,0,200));
    unit.receiveUSB(49,packet);
    assert.equal(unit.stats.rx,1);
    assert.equal(hats.length,0);
    unit.startListening();
    assert.equal(unit.group,77);
    unit.receiveUSB(49,packet);
    unit.receiveUSB(49,packet);
    assert.deepEqual(hats.map(([op])=>op),['b2sradio_whenNumber','b2sradio_whenNumber']);
    const radioThread=hats[0][1];
    assert.equal(unit.read('Number',radioThread).data,42);
    device.sendCommandSet([{id:65}],{thread:radioThread});
    device.sendCommandSet([{id:65}],{thread});
    assert.deepEqual(writes.splice(0),[{id:65}]);
    runtime.emit('PROJECT_STOP_ALL');
    unit.receiveUSB(49,packet);
    assert.equal(hats.length,2);
    unit.startListening();
    assert.equal(unit.isRadioThread(radioThread),false);
    runtime.emit('PROJECT_STOP_ALL');
    device.sendCommand(clickBatch[0]);
    thread.stackClick=true;
    device.sendCommandSet(clickBatch,{thread}); // Never replay an old command.
    device.sendCommandSet([{id:65}],{thread}); // A new click works after stop.
    assert.deepEqual(writes.splice(0),[{id:65}]);
    thread.stackClick=false;
    thread.target.blocks.getBlock=()=>({opcode:'microbitMore_whenButtonEvent'});
    device.sendCommandSet([{id:97}],{thread});
    device.sendCommandSet([{id:34}]);
    device.sendCommandSet([{id:96}]); // VM stop-all has no thread.
    assert.deepEqual(writes.splice(0),[{id:97},{id:96}]);
    for (const [opcode,field,value,granted] of [
        ['microbitMore_whenTouchEvent','NAME','LOGO',true],
        ['microbitMore_whenTouchEvent','NAME','P0',false],
        ['microbitMore_whenGesture','GESTURE','SHAKE',true],
        ['microbitMore_whenGesture','GESTURE','FACE_UP',false]
    ]) {
        thread.target.blocks.getBlock=()=>({opcode,fields:{[field]:{value}}});
        thread.stackClick = true;
        device.sendCommandSet([{id:65}],{thread});
        assert.deepEqual(writes.splice(0),[{id:65}]);
        thread.stackClick = false;
        device.sendCommandSet([{id:34}],{thread});
        device.sendCommandSet([{id:35}],{thread});
        device.sendCommandSet([{id:65}],{thread});
        device.sendCommandSet([{id:97}],{thread});
        device.sendCommandSet([{id:96}],{thread});
        assert.deepEqual(writes.splice(0),granted ? [{id:65},{id:97},{id:96}] : []);
    }
    device.gestureEvents.SHAKE=123;
    runtime.emit('PROJECT_LOADED');
    assert.deepEqual(device.gestureEvents,{});
    runtime.emit('PROJECT_START');
    const old = [{}];
    device.sendCommandSet(old);
    assert.equal(writes.length,1);
    runtime.emit('PROJECT_STOP_ALL');
    device.sendCommand(old[0]);
    device.sendCommandSet([{}]);
    runtime.emit('PROJECT_START');
    device.sendCommandSet(old);
    assert.equal(writes.length,1);
    const before = stops;
    device.disconnect();
    board.poll();
    assert.equal(board.mode,'lost');
    assert.ok(stops > before);
    device.scan();
    await device.updateState();
    runtime.emit('PROJECT_START');
    device.sendCommand(old[0]);
    device.sendCommandSet(old);
    board.simulate();
    device.sendCommandSet([{}]);
    assert.equal(writes.length,1);
});

test('all 64 assignments isolate virtual inputs and servo angles', async()=>{
    const device = {};
    for (const method of ['configMic','readSoundLevel','readMagneticForce','readCompassHeading','playTone','stopTone',
        'getButtonEventTimestamp','getGestureEventTimestamp','isTouched','readPitch','readRoll','readAcceleration','readAnalogIn','setPinOutput','setPinPWM','sendData','readLightLevel','readTemperature','isButtonPressed','displayText','displayPixels',
        'setPinServo','readDigitalLevel','sendCommandSet','sendCommand','scan','updateState']) {
        device[method] = ()=>assert.fail('unexpected hardware access: '+method);
    }
    const board = attachMore({runtime:new EventEmitter(),stopAll(){}},device,()=>{});
    board.simulate();
    const choices = ['auto','servo','pir','none'];
    for (let combination=0; combination<64; combination++) {
        const parts = [0,1,2].map(pin=>choices[(combination >> (2*pin)) & 3]);
        parts.forEach((part,pin)=>board.selectPart(pin,part));
        await Promise.all(parts.map((_,pin)=>device.setPinServo(pin,pin*90)));
        parts.forEach((part,pin)=>{
            assert.equal(board.ports[pin].angle,['auto','servo'].includes(part) ? pin*90 : null);
            board.ports[pin].motion = true;
            for (let input=0;input<3;input++) {
                assert.equal(device.readDigitalLevel(input),Number(input===pin && part==='pir'));
            }
            board.ports[pin].motion = false;
        });
    }
});
