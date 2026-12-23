// Original 5×5 glyphs. Each column is a five-bit value, top pixel first (LSB).
const glyphs = {
    ' ':[0,0,0,0,0], '!':[0,0,23,0,0], '?':[2,1,21,5,2], '.':[0,0,16,0,0],
    ',':[0,16,8,0,0], ':':[0,0,10,0,0], ';':[0,16,10,0,0], '-':[4,4,4,4,4],
    '+':[4,4,31,4,4], '/':[16,8,4,2,1], '=':[10,10,10,10,10], '_':[16,16,16,16,16],
    '%':[19,11,4,26,25], '(':[0,14,17,0,0], ')':[0,0,17,14,0], '*':[10,4,31,4,10],
    '"':[0,3,0,3,0], "'":[0,0,3,0,0], '#':[10,31,10,31,10], '&':[10,21,21,8,20],
    '<':[4,10,17,0,0], '>':[0,0,17,10,4], '@':[14,17,21,23,6], '$':[18,21,31,21,9],
    '[':[0,31,17,0,0], ']':[0,0,17,31,0], '^':[4,2,1,2,4], '|':[0,0,31,0,0],
    '{':[4,14,17,0,0], '}':[0,0,17,14,4], '~':[4,2,4,8,4],  '\\':[1,2,4,8,16],
    '`':[0,1,2,0,0],
    0:[14,17,17,17,14], 1:[0,18,31,16,0], 2:[18,25,21,21,18], 3:[17,21,21,21,10],
    4:[7,4,4,31,4], 5:[23,21,21,21,9], 6:[14,21,21,21,8], 7:[1,17,9,5,3],
    8:[10,21,21,21,10], 9:[2,21,21,21,14],
    A:[30,5,5,5,30], B:[31,21,21,21,10], C:[14,17,17,17,10], D:[31,17,17,17,14],
    E:[31,21,21,21,17], F:[31,5,5,5,1], G:[14,17,21,21,12], H:[31,4,4,4,31],
    I:[0,17,31,17,0], J:[8,16,16,16,15], K:[31,4,4,10,17], L:[31,16,16,16,16],
    M:[31,2,4,2,31], N:[31,2,4,8,31], O:[14,17,17,17,14], P:[31,5,5,5,2],
    Q:[14,17,21,9,22], R:[31,5,5,13,18], S:[18,21,21,21,9], T:[1,1,31,1,1],
    U:[15,16,16,16,15], V:[7,8,16,8,7], W:[31,8,4,8,31], X:[17,10,4,10,17],
    Y:[1,2,28,2,1], Z:[17,25,21,19,17],
    a:[8,22,22,22,28], b:[31,20,20,20,8], c:[12,18,18,18,0], d:[8,20,20,20,31],
    e:[12,22,22,22,4], f:[4,30,5,1,0], g:[2,21,21,21,15], h:[31,4,4,4,24],
    i:[0,0,29,0,0], j:[0,16,16,13,0], k:[31,8,8,20,0], l:[0,1,31,16,0],
    m:[30,2,12,2,28], n:[30,2,2,2,28], o:[12,18,18,18,12], p:[31,5,5,5,2],
    q:[2,5,5,5,31], r:[30,4,2,2,0], s:[0,20,22,10,0], t:[2,15,18,16,0],
    u:[14,16,16,16,30], v:[6,8,16,8,6], w:[14,16,12,16,14], x:[18,12,12,18,0],
    y:[3,20,20,20,15], z:[18,26,22,18,0]
};

// Keep the upstream block parser, event timestamps and percentage conversion.
const tmHats = new Set(['tm2scratch_whenReceived','tm2scratch_whenReceivedSoundLabel']);
export const isTMHat = opcode => tmHats.has(opcode);

// Reset only the relevant hats even if the VM skips the empty frame.
export function resetTMHats(runtime, opcode) {
    if (!isTMHat(opcode)) return;
    for (const target of runtime.targets) {
        for (const id of target.blocks.getScripts()) {
            if (target.blocks.getBlock(id)?.opcode === opcode) target.updateEdgeActivatedValue(id,false);
        }
    }
}

export function attachMore(vm, device, paint) {
    const original = {};
    for (const key of ['readLightLevel','readTemperature','isButtonPressed','displayText','displayPixels',
        'setPinServo','readDigitalLevel','sendCommandSet','sendCommand','scan','updateState']) original[key] = device[key].bind(device);
    const board = {mode:'idle', light:128, temperature:24, pressed:new Set()};
    board.sensors = {heading:0, sound:0, magnetic:0};
    let oscillator, gain;
    function silence() {
        oscillator?.stop();
        oscillator?.disconnect();
        gain?.disconnect();
        oscillator = gain = null;
        board.tone = '';
    }
    const makePort = part => ({part,angle:null,motion:false,level:0,value:part==='soil'?821:50});
    board.ports = [makePort('auto'),makePort('auto'),makePort('auto')];
    const groveParts = ['pump','vibrator'];
    const scale = {mass:0,offset:0};
    board.scale = scale;
    board.shield = false;
    let previousEchoPort;
    board.setShield = enabled => {
        board.shield = enabled;
        if (enabled) {
            board.ports[8] ??= makePort('none');
            return;
        }
        if (scale.enabled) board.mountScale(false);
        for (const [pin,port] of board.ports.entries()) {
            if (port && groveParts.includes(port.part)) board.selectPart(pin,'none');
        }
        board.ports.length = 3;
    };
    board.selectPart = (pin,part) => {
        if (part === 'echo') return;
        if (part === 'distance' && (pin !== 0 || !['none','auto'].includes(board.ports[1].part)
            || board.ports[1].angle !== null)) return;
        if (pin === 1 && board.ports[0].part === 'distance') return;
        if (pin === 0 && board.ports[0].part === 'distance') {
            board.ports[1] = previousEchoPort;
            delete device._pinEvents[1]?.[4];
            delete device.receivedData.distance;
        }
        if (groveParts.includes(part)) board.setShield(true);
        signals.delete(pin);
        board.ports[pin] = makePort(part);
        if (part === 'distance') {
            previousEchoPort = board.ports[1];
            board.ports[1] = makePort('echo');
            board.measure();
        }
    };
    let stamp = 0;
    const publish = (label,content) => {
        device.receivedData[label] = {content,timestamp:++stamp};
    };
    board.measure = () => {
        const cm = board.ports[0].value;
        publish('distance',cm);
        device._pinEvents[1] ??= {};
        device._pinEvents[1][4] = {value:Math.round(cm*58),timestamp:++stamp};
    };
    board.mountScale = enabled => {
        if (enabled) board.setShield(true);
        scale.enabled = enabled;
        scale.mass = scale.offset = 0;
        if (enabled) publish('weight',0);
        else delete device.receivedData.weight;
    };
    board.weigh = (mass,tare=false) => {
        if (!scale.enabled) return;
        scale.mass = mass;
        if (tare) scale.offset = mass;
        publish('weight',mass-scale.offset);
    };
    // These signals model an unconnected pin, an external logic level or an output.
    const signals = new Map();
    function signal(pin) {
        if (!signals.has(pin)) signals.set(pin,{pull:0,watch:0,changed:performance.now()});
        return signals.get(pin);
    }
    board.pins = device.gpio || [0,1,2,8,12,13,14,15,16];
    board.signal = signal;
    board.high = pin=>!!device.readDigitalLevel(pin);
    board.setInput = (pin,value)=>{
        if (!virtual()) return;
        const state=signal(pin);
        const old=device.readDigitalLevel(pin);
        state.input=value;
        const port=board.ports[pin];
        if (port?.part==='pir') port.motion=!!value;
        const high=device.readDigitalLevel(pin);
        if (old===high || !state.watch) return;
        const now=performance.now();
        const edge=state.watch===1;
        const event=edge ? (high?2:3) : (high?5:4);
        const duration=edge ? now : (now-state.changed)*1000;
        device._pinEvents[pin] ??= {};
        device._pinEvents[pin][event]={value:Math.max(1,Math.round(duration)),timestamp:++stamp};
        state.changed=now;
    };
    function output(pin,level,angle=null) {
        const state=signal(pin);
        Object.assign(state,{watch:0,level,angle});
        const port=board.ports[pin];
        if (port && ['auto','led','pump','vibrator'].includes(port.part)) {
            port.level=level;
            port.angle=angle;
            port.driven=true;
        }
    }
    let generation = 0;
    let armed = false;
    board.tmListening = false;
    board.startTM = () => {
        if (!fresh()) return;
        board.tmListening = true;
        for (const opcode of tmHats) resetTMHats(vm.runtime,opcode);
    };
    vm.runtime.on('B2S_TM_RESET',opcode=>resetTMHats(vm.runtime,opcode));
    let toneActive = false;
    // Microbit More audio command IDs (CMD_AUDIO << 5 plus the operation).
    const STOP_TONE = 96, PLAY_TONE = 97;
    function clearInputEvents() {
        device.gestureEvents = {};
        for (const events of Object.values(device.buttonEvents || {})) {
            for (const key of Object.keys(events)) delete events[key];
        }
    }
    let transport;
    let lastState = 0;
    let sequence = 0;
    // Microbit More snapshots the event tables on a timer. Publish virtual
    // events during hat evaluation so that timer cannot consume them first.
    const pending = new Map();
    function publishOnRead(method, table) {
        const originalRead = device[method].bind(device);
        device[method] = (...args) => {
            if (virtual() && pending.size) {
                const key = args.join(':');
                const event = pending.get(key);
                if (event) {
                    pending.delete(key);
                    if (performance.now() <= event.until) {
                        table(args)[args.at(-1)] = event.id;
                    }
                }
            }
            return originalRead(...args);
        };
    }
    function queue(key) {
        pending.set(key,{id:++sequence,until:performance.now()+1000});
    }
    publishOnRead('getButtonEventTimestamp', ([name])=>device.buttonEvents[name]);
    publishOnRead('getGestureEventTimestamp', ()=>device.gestureEvents);
    const batches = new WeakMap();
    const commands = new WeakMap();
    const virtual = () => board.mode === 'virtual';
    const live = () => device.isConnected() && transport === device._ble;
    // Web Serial receives state frames independently of Microbit More's poller.
    const fresh = () => live() && board.mode === 'sync' &&
        performance.now()-(transport.lastState ?? lastState) < 2500;

    function change(mode) {
        silence();
        stopScroll();
        generation++;
        board.tmListening = false;
        armed = false;
        toneActive = false;
        clearInputEvents();
        signals.clear();
        board.mode = mode;
        vm.runtime.b2s?.reset();
        board.setShield(false);
        board.ports.forEach((_,pin)=>board.selectPart(pin,'auto'));
        if (mode === 'virtual') {
            device.receivedData = {};
            device._pinEvents = {};
        }
        pending.clear();
        nextShake = 0;
        board.pressed.clear();
        board.pitch = board.roll = 0;
        orientation = 'FACE_UP';
        paint(Array(25).fill(0));
        vm.stopAll();
    }
    board.simulate = () => {
        change('virtual');
        if (device._ble) device.disconnect();
    };
    board.disconnect = () => {
        change('idle');
        device.disconnect();
    };
    board.poll = () => {
        if (board.mode === 'sync' && !fresh()) change('lost');
        if (fresh()) {
            board.light = device.readLightLevel();
            board.temperature = device.readTemperature();
        }
    };
    vm.runtime.on('PROJECT_STOP_ALL', () => {
        // Drop any asynchronous command batch authorized before stop.
        generation++;
        board.tmListening = false;
        armed = false;
        toneActive = false;
        clearInputEvents();
        pending.clear();
    });
    vm.runtime.on('PROJECT_START', () => { board.tmListening = armed = fresh(); });
    vm.runtime.on('PROJECT_LOADED', () => { board.tmListening = armed = false; generation++; clearInputEvents(); });
    const disconnected = device.onDisconnect?.bind(device);
    device.onDisconnect = () => {
        disconnected?.();
        if (board.mode === 'sync' || board.mode === 'connecting') change('lost');
    };
    device.scan = () => {
        change('connecting');
        original.scan();
        transport = device._ble;
    };
    device.updateState = async () => {
        const before = device.buttonState;
        const version = generation;
        const result = await original.updateState();
        if (version === generation && live() && device.buttonState !== before) {
            lastState = performance.now();
            if (board.mode === 'connecting') change('sync');
        }
        return result;
    };
    // A Scratch stack click starts one thread without PROJECT_START.
    // Give only that thread access. Keep the limits on automatically polled
    // hardware events until the user starts the project with the green flag.
    function allowed(util, displayOrSound=false) {
        if (!fresh()) return false;
        if (armed) return true;
        const thread = util?.thread;
        if (!thread || thread.updateMonitor) return false;
        if (thread.stackClick) return true;
        // Radio-only listening authorizes the dispatched thread, not other scripts.
        if (vm.runtime.b2s?.isRadioThread?.(thread)) return true;
        const hat = thread.target.blocks.getBlock(thread.topBlock);
        if (board.tmListening && isTMHat(hat?.opcode)) return true;
        if (hat?.opcode === 'microbitMore_whenButtonEvent') return true;
        return displayOrSound && (
            (hat?.opcode === 'microbitMore_whenTouchEvent' && hat.fields?.NAME?.value === 'LOGO') ||
            (hat?.opcode === 'microbitMore_whenGesture' && hat.fields?.GESTURE?.value === 'SHAKE')
        );
    }
    device.sendCommandSet = (batch, util) => {
        if (!batches.has(batch)) batches.set(batch,generation);
        if (batches.get(batch) !== generation) return Promise.resolve();
        // Upstream stops audio on PROJECT_STOP_ALL without a Scratch thread.
        const stopping = toneActive && batch.length === 1 && batch[0].id === STOP_TONE;
        // Input hats configure touch as soon as a project loads, before the flag.
        const sensorSetup = batch.length === 1 && [1,2].includes(batch[0].id);
        const displayOrSound = batch.every(({id})=>[64,65,66,67,PLAY_TONE,STOP_TONE].includes(id));
        if (!allowed(util,displayOrSound) && !((stopping || sensorSetup) && fresh())) return Promise.resolve();
        for (const command of batch) commands.set(command,generation);
        const link=transport;
        const result=original.sendCommandSet(batch,util);
        // Undefined means the VM should retry once the transport is free.
        return result && link?.refreshInputs ? result.then(()=>link.refreshInputs()) : result;
    };
    device.sendCommand = command => {
        // Only batches approved above can reach the asynchronous write.
        if (!fresh() || commands.get(command) !== generation) return Promise.resolve();
        if (command.id === PLAY_TONE) toneActive = true;
        if (command.id === STOP_TONE) toneActive = false;
        return original.sendCommand(command);
    };
    function intercept(method, simulate) {
        const real = device[method].bind(device);
        device[method] = (...args) => virtual() ? simulate(...args) : real(...args);
    }
    const settle = () => new Promise(resolve=>setTimeout(resolve,30));
    let nextShake = 0;
    board.gesture = name=>{
        if (!virtual()) return;
        if (name==='SHAKE') return board.shake();
        if (name==='FACE_UP' || name==='FACE_DOWN') {
            orientation=name;
            board.pitch=0;
            board.roll=name==='FACE_UP'?0:180;
        }
        queue(name);
    };
    board.shake = ()=>{
        const now = performance.now();
        if (!virtual() || now < nextShake) return;
        nextShake = now + 500;
        queue('SHAKE');
    };
    let orientation = 'FACE_UP';
    board.pitch = board.roll = 0;
    board.tilt = (pitch, roll) => {
        if (!virtual()) return;
        board.pitch = pitch;
        board.roll = roll;
        const next = Math.max(Math.abs(pitch), Math.abs(roll)) < 35 ? 'FACE_UP' :
            Math.abs(roll) >= Math.abs(pitch) ? (roll > 0 ? 'TILT_RIGHT' : 'TILT_LEFT') :
                (pitch > 0 ? 'TILT_UP' : 'TILT_DOWN');
        if (next !== orientation) {
            queue(next);
            orientation = next;
        }
    };
    intercept('readCompassHeading', ()=>board.sensors.heading);
    intercept('configMic', async enabled=>enabled);
    intercept('readSoundLevel', ()=>board.sensors.sound * 255 / 100);
    intercept('readMagneticForce', axis=>{
        const field=board.sensors.magnetic;
        const direction=board.sensors.heading*Math.PI/180;
        if (axis==='x') return Math.round(field*Math.sin(direction));
        if (axis==='y') return Math.round(field*Math.cos(direction));
        return axis==='z' ? 0 : field;
    });
    intercept('playTone', (frequency,volume)=>{
        const engine = vm.runtime.audioEngine;
        const context = engine?.audioContext;
        if (!context || context.state === 'closed' || !Number.isFinite(frequency) ||
            frequency <= 0 || frequency >= context.sampleRate/2 || !(volume > 0)) {
            silence();
            return settle();
        }
        if (context.state === 'suspended') context.resume().catch(()=>{});
        if (!oscillator) {
            oscillator = context.createOscillator();
            gain = context.createGain();
            gain.gain.value = 0;
            oscillator.connect(gain);
            gain.connect(engine.inputNode);
            oscillator.start();
        }
        oscillator.frequency.value = frequency;
        gain.gain.setTargetAtTime(volume * 0.0015,context.currentTime,0.005);
        board.tone = frequency+' Hz · '+volume+'%';
        return settle();
    });
    intercept('stopTone', ()=>{silence();return settle();});
    vm.runtime.on('PROJECT_STOP_ALL',silence);
    vm.runtime.on('PROJECT_LOADED',silence);
    vm.runtime.on('RUNTIME_DISPOSED',silence);
    intercept('isTouched', name => board.pressed.has(name));
    intercept('readPitch', () => board.pitch);
    intercept('readRoll', () => board.roll);
    intercept('readAcceleration', axis => {
        // Project gravity onto the board axes in milli-g.
        const p = board.pitch * Math.PI / 180;
        const r = board.roll * Math.PI / 180;
        return Math.round(1000 * ({
            x: Math.sin(r) * Math.cos(p), y: -Math.sin(p),
            z: -Math.cos(r) * Math.cos(p), absolute: 1
        })[axis]);
    });
    board.analog = pin => {
        const port = board.ports[pin];
        return port?.part === 'soil' ? port.value : board.high(pin) ? 1023 : 0;
    };
    intercept('readAnalogIn', async pin => {
        signal(pin).analogAt=performance.now();
        return board.analog(pin);
    });
    if (device.setPullMode) intercept('setPullMode',(pin,pull)=>{
        Object.assign(signal(pin),{pull,level:undefined,angle:null});
        return settle();
    });
    if (device.listenPinEventType) intercept('listenPinEventType',(pin,watch)=>{
        const state=signal(pin);
        state.watch=watch;
        state.changed=performance.now();
        if (watch) state.level=undefined;
        return settle();
    });
    intercept('setPinOutput',(pin,on)=>{
        const port = board.ports[pin];
        if (port?.part === 'distance' && on) board.measure();
        output(pin,on ? 100 : 0);
        return settle();
    });
    intercept('setPinPWM',(pin,value)=>{
        output(pin,Math.round(value*100/1024));
        return settle();
    });
    intercept('sendData',(label,data)=>{
        if (scale.enabled && (label === 'tare' || (label === 'cmd' && String(data).trim().toLowerCase() === 'tare'))) {
            board.weigh(scale.mass,true);
        } else if (label && label!=='weight') {
            const n=Number(data);
            publish(label.slice(0,8),Number.isNaN(n)?String(data).slice(0,11):n);
        }
        return settle();
    });
    vm.runtime.on('PROJECT_STOP_ALL',()=>{
        if (virtual()) for (const state of signals.values()) if (state.level!==undefined) state.level=0;
        if (virtual()) board.ports.forEach(port=>{port.level = 0;});
    });
    device.setPinServo = (pin, angle, ...args) => {
        if (!virtual()) return original.setPinServo(pin, angle, ...args);
        output(pin,0,angle);
        const port = board.ports[pin];
        if (port && (port.part === 'auto' || port.part === 'servo')) {
            port.angle = angle;
        }
        return new Promise(resolve => setTimeout(resolve, 30));
    };
    device.readDigitalLevel = pin => {
        if (!virtual()) {
            device._ble?.digitalRead?.(pin);
            return original.readDigitalLevel(pin);
        }
        const port = board.ports[pin];
        if (port?.part === 'pir') return Number(port.motion);
        const state=signal(pin);
        if (state.level!==undefined) return Number(state.level>0);
        return Number(state.input ?? (state.pull===2));
    };
    let scrollTimer;
    function stopScroll() {
        clearTimeout(scrollTimer);
        scrollTimer = undefined;
    }
    vm.runtime.on('PROJECT_STOP_ALL',stopScroll);
    vm.runtime.on('PROJECT_LOADED',stopScroll);
    vm.runtime.on('RUNTIME_DISPOSED',stopScroll);
    device.displayText = (text,delay,util)=>{
        if (!virtual() && !allowed(util,true)) return Promise.resolve();
        // Upstream transmits one byte per character. Avoid NULs and truncated Unicode.
        text = String(text).replace(/[^ -~]/gu,'?').slice(0,18);
        const result = virtual() ? Promise.resolve() : original.displayText(text,delay,util);
        if (!result) return result; // Busy transport: Scratch retries this command.
        stopScroll();
        // Match the 18-character packet and 10 ms delay units of Microbit More.
        const interval = Math.max(10,Math.min(2550,Math.floor(delay/10)*10));
        const columns = [];
        for (const ch of text) columns.push(...(glyphs[ch] || glyphs['?']),0);
        const start = performance.now();
        function frame() {
            const elapsed = performance.now()-start;
            const offset = Math.floor(elapsed/interval);
            paint(Array.from({length:25},(_,i)=>{
                const column = columns[offset-4+i%5] || 0;
                return column & (1 << Math.floor(i/5)) ? 255 : 0;
            }));
            if (offset < columns.length+4) scrollTimer = setTimeout(frame,(offset+1)*interval-elapsed);
        }
        frame();
        return result;
    };
    device.displayPixels = (matrix, util) => {
        if (virtual()) {
            stopScroll();
            paint(matrix.flat());
            return new Promise(resolve => setTimeout(resolve, 30));
        }
        if (!allowed(util,true)) return Promise.resolve();
        const result = original.displayPixels(matrix,util);
        if (result) {stopScroll();paint(matrix.flat());}
        return result;
    };
    device.readLightLevel = () => virtual() ? board.light : original.readLightLevel();
    device.readTemperature = () => virtual() ? board.temperature : original.readTemperature();
    device.isButtonPressed = name => virtual() ? board.pressed.has(name) : original.isButtonPressed(name);
    board.press = (name, down) => {
        if (!virtual() || board.pressed.has(name) === down) return;
        if (/^P[012]$/.test(name)) board.setInput(Number(name.slice(1)),down ? 1 : undefined);
        if (down) {
            board.pressed.add(name);
            queue(name+':DOWN');
        } else {
            board.pressed.delete(name);
            queue(name+':UP');
            queue(name+':CLICK');
        }
    };
    return board;
}
