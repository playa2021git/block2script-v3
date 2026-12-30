import {chromium} from './qa/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
const browser = await chromium.launch({executablePath:process.env.BLOCK2SCRIPT_BROWSER});
try {
    const page = await browser.newPage({viewport:{width:1366,height:768}});
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(10000);
    await page.goto(process.env.BLOCK2SCRIPT_TEST_URL || 'http://127.0.0.1:5175/block2script-v3/');
    await page.waitForSelector('#choose');
    const pick = async id=>{
        await page.click('#choose');
        await page.locator('#layouts div button').nth(id-1).click();
        await page.waitForSelector('body[data-view="'+id+'"]');
    };
    assert.equal(await page.locator("#layouts div button:not([hidden])").count(),10);
    await pick(3);
    await page.evaluate(async ()=>{
        const native = document.querySelector('iframe').contentWindow.scratchNative;
        window.runtime = native.vm.runtime;
        await native.stretch.load('microbitMore');
    });
    await page.waitForSelector('#link');
    await pick(5);
    await page.click('#link');
    await page.click('#simulate');
    await page.waitForFunction(()=>document.querySelector('#signal').textContent.includes('仮想'));
    for (const angle of [0,90,180]) {
        await page.evaluate(ANGLE=>runtime._primitives.microbitMore_setServo({PIN:'0',ANGLE},{}),angle);
        await page.waitForFunction(value=>document.querySelector('#port0 .servo output').textContent === value,angle+'°');
        assert.ok(await page.locator('#port0 .servo').isVisible());
    }
    // Feed deterministic nose positions to PoseNet2Scratch without camera permission or a model download.
    await page.evaluate(async ()=>{
        const native = document.querySelector('#scratch-frame').contentWindow.scratchNative;
        const manager = native.vm.extensionManager;
        const register = manager._registerInternalExtension;
        const video = runtime.ioDevices.video;
        const enable = video.enableVideo;
        try {
            video.enableVideo = ()=>new Promise(()=>{});
            manager._registerInternalExtension = function(instance) {
                window.pose = instance;
                return register.call(this,instance);
            };
            await native.stretch.load('posenet2scratch');
        } finally {
            manager._registerInternalExtension = register;
            video.enableVideo = enable;
        }
        window.stageCanvas = runtime.renderer.canvas;
        const {blocks} = runtime.getEditingTarget();
        const add = (id,opcode,parent,next,children={})=>{
            const inputs = {};
            for (const [name,block] of Object.entries(children)) inputs[name]={name,block,shadow:null};
            blocks.createBlock({id,opcode,parent,next,inputs,fields:{},shadow:false,topLevel:!parent,x:20,y:20});
        };
        add('track','event_whenflagclicked',null,'loop');
        add('loop','control_forever','track',null,{SUBSTACK:'servo'});
        add('servo','microbitMore_setServo','loop',null,{PIN:'pin',ANGLE:'nose'});
        add('nose','posenet2scratch_getNoseX','servo',null);
        blocks.createBlock({id:'pin',opcode:'text',parent:'servo',next:null,inputs:{},
            fields:{TEXT:{name:'TEXT',value:'0'}},shadow:true,topLevel:false});
        native.vm.emitWorkspaceUpdate();
    });
    for (const [id,angle] of [[7,40],[8,140],[10,80]]) {
        await pick(id);
        await page.evaluate(value=>{
            const x = 240+(runtime.ioDevices.video.mirror===false ? value : -value);
            pose.keypoints = [{position:{x,y:180}}];
        },angle);
        if (id===7) await page.click('#run');
        await page.waitForFunction(value=>document.querySelector('#port0 .servo output')?.value===value,angle+'°');
        assert.equal(await page.locator('#panel').isVisible(),id!==7);
        assert.equal(await page.frameLocator('#scratch-frame').locator('[class*="gui_editor-wrapper_"]').isVisible(),id!==8);
        if (id===10) {
            assert.ok(await page.locator('#resize').isVisible());
            await page.waitForFunction(()=>{
                const doc=document.querySelector('#scratch-frame').contentDocument;
                const workspace=doc.querySelector('.injectionDiv').getBoundingClientRect();
                const flyout=doc.querySelector('.blocklyFlyout');
                return workspace.left<0 && doc.defaultView.getComputedStyle(flyout).visibility==='hidden' &&
                    doc.querySelector('[class*="stage-header_stage-size-toggle-group_"] button')?.getAttribute('aria-pressed')==='true';
            });
            await page.click('#palette');
            await page.waitForFunction(()=>document.querySelector('#scratch-frame').contentDocument
                .querySelector('.injectionDiv').getBoundingClientRect().left>=0);
            await page.click('#palette');
            await page.click('#debug-toggle');
            await page.waitForSelector('body[data-view="9"]');
            await page.click('#debug-toggle');
            await page.waitForSelector('body[data-view="10"]');
        }
        if (id!==7) await page.waitForFunction(()=>document.querySelector('#panel .cm-content')?.textContent.includes('getNoseX'));
        for (const size of ['小','中','大']) {
            await page.locator('#sizes button').getByText(size,{exact:true}).click();
            await page.waitForFunction(()=>{
                const frame = document.querySelector('#scratch-frame');
                const rect = stageCanvas.getBoundingClientRect();
                const servo = document.querySelector('#port0 .servo').getBoundingClientRect();
                return stageCanvas===runtime.renderer.canvas && rect.width>=240 && rect.left>=0 &&
                    rect.right<=frame.clientWidth && servo.width>0 && servo.bottom<=innerHeight &&
                    document.body.scrollWidth===innerWidth;
            });
        }
    }
    await page.click('#halt');
    await page.locator('#sizes button').getByText('中',{exact:true}).click();
    await pick(5);
    await page.selectOption('#part0','pir');
    const high = ()=>page.evaluate(()=>runtime._primitives.microbitMore_isPinHigh({PIN:'0'},{}));
    assert.equal(await high(),false);
    await page.click('#port0 .pir');
    assert.equal(await high(),true);
    await page.evaluate(async()=>{
        const ops = runtime._primitives;
        if (ops.microbitMore_isPinHigh({PIN:'0'},{})) {
            await ops.microbitMore_setServo({PIN:'1',ANGLE:30},{});
            await ops.microbitMore_setServo({PIN:'2',ANGLE:150},{});
        }
    });
    await page.waitForFunction(()=>document.querySelector('#port2 .servo output').value === '150°');
    assert.equal(await page.locator('#port1 .servo output').innerText(),'30°');
    assert.equal(await page.locator('#wiring path').count(),9);
    await page.selectOption('#part0','none');
    assert.equal(await page.locator('#port2 .servo output').innerText(),'150°');
    await page.selectOption('#part1','none');
    await page.selectOption('#part2','none');
    assert.equal(await high(),false);
    await page.waitForSelector('#wiring',{state:'hidden'});
    const call = (name,args)=>page.evaluate(([name,args])=>
        runtime._primitives['microbitMore_'+name](args,{}),[name,args]);
    assert.equal(await call('whenConnectionChanged',{STATE:'connected'}),false);
    await page.selectOption('#part0','soil');
    await page.locator('#parts input').first().fill('322');
    assert.equal(await call('getAnalogValue',{PIN:'0'}),31.4);
    const monitor=page.locator('#input-monitor');
    await monitor.locator('summary').click();
    assert.deepEqual(await monitor.locator('select').evaluateAll(items=>items.map(el=>el.value)),['off','off','off']);
    await monitor.locator('select').first().selectOption('analog');
    await page.waitForFunction(()=>document.querySelector('#input-monitor output').value==='322');
    assert.match(await monitor.innerText(),/31\.4%/);
    await monitor.getByText('一時停止',{exact:true}).click();
    await page.locator('#parts input').first().fill('600');
    await page.waitForTimeout(250);
    assert.equal(await monitor.locator('output').first().innerText(),'322');
    await monitor.getByText('再開',{exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#input-monitor output').value==='600');
    await monitor.locator('summary').click();
    await page.selectOption('#part1','pump');
    await page.waitForSelector('#shield');
    await page.selectOption('#part2','vibrator');
    await call('setDigitalOut',{PIN:'1',LEVEL:'true'});
    await call('setAnalogOut',{PIN:'2',LEVEL:60});
    await page.waitForFunction(()=>document.querySelector('#port1 .module output').value === 'ON' &&
        document.querySelector('#port2 .module output')?.value === '60%');
    assert.equal(await page.locator('#port2 .module output').innerText(),'60%');
    await page.check('#scaleToggle');
    await page.locator('#mass').fill('320');
    assert.equal(await call('getDataLabeled',{LABEL:'weight'}),320);
    assert.equal(await call('whenDataReceived',{LABEL:'weight'}),true);
    await call('sendData',{LABEL:'cmd',DATA:'tare'});
    await page.locator('#mass').fill('450');
    assert.equal(await call('getDataLabeled',{LABEL:'weight'}),130);
    await page.uncheck('#shieldToggle');
    await page.waitForSelector('#shield',{state:'hidden'});
    await page.selectOption('#part0','distance');
    await page.locator('#parts input').first().fill('75');
    assert.equal(await call('getDataLabeled',{LABEL:'distance'}),75);
    assert.equal(await call('whenPinEvent',{PIN:'1',EVENT:'PULSE_HIGH'}),true);
    assert.equal(await call('getPinEventValue',{PIN:'1',EVENT:'PULSE_HIGH'}),4350);
    await page.selectOption('#part0','none');
    for (const size of ['大','中','小']) {
        await page.getByRole('button',{name:size,exact:true}).click();
        assert.ok(await page.locator('#signal').isVisible());
        assert.equal(await page.locator('.pins b:visible').count(),5);
        assert.equal(await page.locator('#leds i:visible').count(),25);
        await page.locator('.pcb button').last().hover();
        await page.mouse.down();
        assert.equal(await call('isButtonPressed',{NAME:'B'}),true);
        await page.mouse.up();
        assert.ok(await page.evaluate(()=>runtime.peripheralExtensions.microbitMore.getButtonEventTimestamp('B','CLICK')));
    }
    await page.locator('#board > label input').first().fill('255');
    assert.equal(await page.evaluate(()=>runtime._primitives.microbitMore_getLightLevel({},{})),100);
    await page.evaluate(()=>{
        const {blocks} = runtime.getEditingTarget();
        function block(id,opcode,parent,next,values) {
            const inputs = {};
            for (const [name,value] of Object.entries(values)) {
                if (typeof value === 'object') {
                    inputs[name] = {name,block:value.id,shadow:null};
                    continue;
                }
                const child = id+name;
                blocks.createBlock({id:child,opcode:'text',parent:id,next:null,inputs:{},
                    fields:{TEXT:{name:'TEXT',value}},shadow:true,topLevel:false});
                inputs[name] = {name,block:child,shadow:child};
            }
            blocks.createBlock({id,opcode,parent,next,inputs,fields:{},shadow:false,topLevel:!parent,x:10,y:10});
        }
        for (const name of ['A','B']) {
            const hat = 'physical'+name;
            block(hat,'microbitMore_whenButtonEvent',null,hat+'PWM',{NAME:name,EVENT:'DOWN'});
            block(hat+'PWM','microbitMore_setAnalogOut',hat,hat+'Tone',{PIN:'0',LEVEL:name==='B'?'100':'0'});
            block(hat+'Tone',name==='B'?'microbitMore_playTone':'microbitMore_stopTone',hat+'PWM',null,
                name==='B'?{FREQ:'440',VOL:'100'}:{});
        }
        block('logo','microbitMore_whenTouchEvent',null,'logoLed',{NAME:'LOGO',EVENT:'DOWN'});
        block('logoLed','microbitMore_displayText','logo',null,{TEXT:'Hello!',DELAY:'120'});
        block('shake','microbitMore_whenGesture',null,'shakeLed',{GESTURE:'SHAKE'});
        block('shakeLed','microbitMore_displayText','shake',null,{TEXT:{id:'ax'},DELAY:'120'});
        block('ax','microbitMore_getAcceleration','shakeLed',null,{AXIS:'x'});
        block('soundHat','microbitMore_whenGesture',null,'tone',{GESTURE:'SHAKE'});
        block('tone','microbitMore_playTone','soundHat','wait',{FREQ:'440',VOL:'100'});
        block('wait','control_wait','tone','quiet',{DURATION:'1'});
        block('quiet','microbitMore_stopTone','wait',null,{});
        block('right','microbitMore_whenGesture',null,'rightLed',{GESTURE:'TILT_RIGHT'});
        block('rightLed','microbitMore_displayMatrix','right',null,{MATRIX:'0010000000000000000000000'});
        block('hat','microbitMore_whenButtonEvent',null,'led',{NAME:'A',EVENT:'DOWN'});
        block('led','microbitMore_displayMatrix','hat',null,{MATRIX:'0101011111111110111000100'});
        document.querySelector('iframe').contentWindow.scratchNative.vm.emitWorkspaceUpdate();
    });
    await page.getByRole('button',{name:'大',exact:true}).click();
    await page.click('#run');
    await page.locator('.pcb button').first().click();
    await page.waitForFunction(()=>document.querySelectorAll('#leds i')[1].style.opacity === '1');
    assert.ok(await page.evaluate(()=>runtime.peripheralExtensions.microbitMore.getButtonEventTimestamp('A','CLICK')));
    assert.equal(await page.locator('#leds i').nth(1).evaluate(el=>el.style.opacity),'1');
    assert.equal(await page.evaluate(()=>runtime._primitives.microbitMore_getTemperature({},{})),24);
    await page.locator('.touch-pad').hover();
    await page.mouse.down();
    assert.equal(await call('isPinTouched',{NAME:'LOGO'}),true);
    const waitMatrix = pattern=>page.waitForFunction(expected=>
        [...document.querySelectorAll('#leds i')].map(i=>i.style.opacity).join('')===expected,pattern);
    await waitMatrix('1000110001111111000110001'); // H
    await waitMatrix('0000001110111111000001110'); // e
    await page.mouse.up();
    await page.locator('.pcb button').first().click();
    await page.waitForTimeout(250);
    await waitMatrix('0101011111111110111000100');
    assert.equal(await call('isPinTouched',{NAME:'LOGO'}),false);
    const pcb = page.locator('.pcb');
    const {x,y,width,height} = await pcb.boundingBox();
    await page.mouse.move(x+width/2,y+height/2);
    await page.mouse.down();
    await page.mouse.move(x+width*.9,y+height/2);
    assert.equal(await call('getRoll',{}),60);
    assert.equal(await call('getAcceleration',{AXIS:'x'}),866);
    assert.ok(await pcb.evaluate(el=>el.style.transform.includes('rotateY')));
    await page.waitForFunction(()=>document.querySelectorAll('#leds i')[2].style.opacity==='1');
    await page.mouse.up();
    assert.equal(await call('getAcceleration',{AXIS:'z'}),-1000);
    assert.equal(await page.evaluate(()=>runtime.peripheralExtensions.microbitMore.getGestureEventTimestamp('SHAKE')),null);
    await page.mouse.move(x+width/2,y+height/2);
    await page.mouse.down();
    for (const offset of [.65,.35,.65]) await page.mouse.move(x+width*offset,y+height/2,{steps:3});
    await page.mouse.up();
    await page.waitForFunction(()=>!document.querySelector('#speaker').hidden);
    await page.waitForFunction(()=>document.querySelector('#speaker').hidden);
    await call('displayClear',{});
    await page.waitForTimeout(180);
    await waitMatrix('0'.repeat(25));
    const shakeTime = ()=>page.evaluate(()=>runtime.peripheralExtensions.microbitMore.getGestureEventTimestamp('SHAKE'));
    const firstShake = await shakeTime();
    await page.waitForTimeout(3500); // Let the previous Scratch displayText thread finish.
    await page.mouse.move(x+width/2,y+height/2);
    await page.mouse.down();
    for (const offset of [.68,.32,.68]) await page.mouse.move(x+width/2,y+height*offset);
    await page.mouse.up();
    await waitMatrix('0111010001100011000101110'); // Vertical shake: X = 0
    assert.ok(await shakeTime()>firstShake);
    await pcb.focus();
    await page.keyboard.down('ArrowUp');
    assert.equal(await call('getPitch',{}),60);
    await page.keyboard.up('ArrowUp');
    assert.equal(await call('getPitch',{}),0);
    await page.click('#sensors summary');
    await page.fill('#heading','271');
    await page.fill('#sound','73');
    assert.equal(await page.locator('#sensors input').count(),3);
    await page.fill('#magnetic','130');
    assert.equal(await call('getCompassHeading',{}),271);
    assert.equal(await call('getSoundLevel',{}),73);
    assert.equal(await call('getMagneticForce',{}),130);
    assert.equal(await call('getMagneticForce',{AXIS:'absolute'}),130);
    await page.evaluate(()=>{
        const engine = runtime.audioEngine;
        const meter = engine.audioContext.createAnalyser();
        engine.inputNode.connect(meter);
        window.peakHz = ()=>{
            const bins = new Uint8Array(meter.frequencyBinCount);
            meter.getByteFrequencyData(bins);
            return bins.indexOf(Math.max(...bins))*meter.context.sampleRate/meter.fftSize;
        };
        meter.smoothingTimeConstant = 0;
    });
    await call('playTone',{FREQ:440,VOL:50});
    await page.waitForFunction(()=>Math.abs(peakHz()-440)<15);
    await page.waitForFunction(()=>document.querySelector('#speaker').value.includes('440 Hz'));
    await call('stopTone',{});
    await page.waitForFunction(()=>peakHz()===0);
    await call('playTone',{FREQ:880,VOL:30});
    await page.waitForFunction(()=>Math.abs(peakHz()-880)<15);
    await page.click('#halt');
    await page.waitForFunction(()=>peakHz()===0);
    for (const id of [6,4,2,3,1]) {
        await pick(id);
        assert.equal(await page.evaluate(()=>document.body.scrollWidth),1366);
        if (id === 3) assert.equal(await page.evaluate(()=>document.querySelector('iframe').contentDocument
            .querySelector('[class*="gui_editor-wrapper_"]').offsetWidth),683);
    }
    await call('playTone',{FREQ:440,VOL:25});
    await page.waitForFunction(()=>Math.abs(peakHz()-440)<15);
    await page.click('#link');
    await page.click('#disconnect');
    await page.waitForFunction(()=>peakHz()===0);
    // Exercise real upstream packet encoding without opening Bluetooth or USB.
    await page.evaluate(async ()=>{
        const device = runtime.peripheralExtensions.microbitMore;
        window.packets = [];
        device.scanBLE = device.scanSerial = ()=>{
            device._ble = {
                isConnected:()=>true,
                read:async()=>({message:btoa(String.fromCharCode(0,0,0,0,255,152,0))}),
                write:(_service,_channel,data)=>packets.push([...atob(data)].map(c=>c.charCodeAt(0))),
                disconnect:()=>{}
            };
            device.sendCommandInterval = 1;
            device.bleBusy = false;
        };
        device.scan();
        await device.updateState();
    });
    assert.equal(await call('whenConnectionChanged',{STATE:'connected'}),true);
    assert.equal(await call('getLightLevel',{}),100);
    assert.equal(await call('getTemperature',{}),24);
    await call('setServo',{PIN:'0',ANGLE:90});
    assert.deepEqual(await page.evaluate(()=>packets),[]);
    // A paired board can run button scripts without first pressing the flag.
    await page.evaluate(()=>{
        window.notifyButton = id=>{
            const bytes = new Uint8Array(20);
            bytes.set([1,id,0,1,42]);
            bytes[19] = 0x12;
            runtime.peripheralExtensions.microbitMore.onNotify(btoa(String.fromCharCode(...bytes)));
        };
        notifyButton(2);
    });
    await page.waitForFunction(()=>packets.some(p=>p[0]===97));
    await page.evaluate(()=>notifyButton(1));
    // The existing A hat also writes two LED matrix packets. Wait for both stacks.
    await page.waitForFunction(()=>[96,66,67].every(id=>packets.some(p=>p[0]===id)));
    await page.waitForFunction(()=>!runtime.peripheralExtensions.microbitMore.bleBusy);
    assert.deepEqual(await page.evaluate(()=>packets.filter(p=>[34,97,96].includes(p[0]))),
        [[34,0,0,4],[97,225,8,0,0,255],[34,0,0,0],[96]]);
    await page.evaluate(()=>{packets.length = 0;});
    await call('setServo',{PIN:'0',ANGLE:90});
    assert.deepEqual(await page.evaluate(()=>packets),[]);
    await page.evaluate(()=>runtime.emit('PROJECT_START'));
    const text = call('displayText',{TEXT:'Hello!',DELAY:120});
    await page.waitForFunction(()=>packets.length>0);

    await page.waitForFunction(()=>!runtime.peripheralExtensions.microbitMore.bleBusy);
    await call('displayMatrix',{MATRIX:'1'.repeat(25)});
    await call('displayClear',{});
    await call('playTone',{FREQ:440,VOL:100});
    await call('stopTone',{});
    await call('setDigitalOut',{PIN:'0',LEVEL:'true'});
    await call('setAnalogOut',{PIN:'1',LEVEL:50});
    await call('setServo',{PIN:'2',ANGLE:90});
    await call('setPullMode',{PIN:'0',MODE:'UP'});
    await call('listenPinEventType',{PIN:'1',EVENT_TYPE:'ON_PULSE'});
    await call('sendData',{LABEL:'cmd',DATA:'tare'});
    const packets = await page.evaluate(()=>window.packets);
    assert.deepEqual(packets[0],[65,12,72,101,108,108,111,33,0]);
    assert.deepEqual(packets.map(p=>p[0]),[65,66,67,66,67,97,96,33,34,35,36,37,130]);
    assert.deepEqual(packets[7],[33,0,1]);
    assert.deepEqual(packets[8],[34,1,0,2]);
    assert.deepEqual(packets[9].slice(0,4),[35,2,90,0]);
    // Maintain the mock link while Scratch waits for the entire scroll.
    await page.evaluate(()=>runtime.peripheralExtensions.microbitMore.updateState());
    await page.waitForTimeout(1700);
    await page.evaluate(()=>runtime.peripheralExtensions.microbitMore.updateState());
    await text;
    assert.deepEqual(errors,[]);
} finally {
    await browser.close();
}
