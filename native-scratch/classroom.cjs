// Scratch VM built-ins. Both the editor and the second VM use exactly these opcodes.
const number = defaultValue => ({type:'number',defaultValue});
const string = defaultValue => ({type:'string',defaultValue});
const command = (opcode,text,args) => ({opcode,text,blockType:'command',arguments:args || {}});
const event = (opcode,text) => ({opcode,text,blockType:'event',isEdgeActivated:false,shouldRestartExistingThreads:false});
const reporter = (opcode,text) => ({opcode,text,blockType:'reporter'});
class Radio {
    constructor(runtime) { this.runtime = runtime; }
    getInfo() {
        return {id:'b2sradio',name:'無線',color1:'#D90078',color2:'#B60064',color3:'#940051',blocks:[
            command('setGroup','無線のグループを [GROUP] にする',{GROUP:number(1)}),
            command('setPower','送信の強さを [POWER] にする（0～7）',{POWER:number(6)}),
            '---',
            command('sendNumber','無線で数値 [VALUE] を送る',{VALUE:number(42)}),
            command('sendString','無線で文字列 [TEXT] を送る',{TEXT:string('Hello')}),
            command('sendValue','無線で [NAME] ＝ [VALUE] を送る',{NAME:string('score'),VALUE:number(1)}),
            '---',
            event('whenNumber','無線で数値を受け取ったとき'),
            reporter('number','受け取った数値'),
            event('whenString','無線で文字列を受け取ったとき'),
            reporter('text','受け取った文字列'),
            event('whenValue','無線で名前と数値を受け取ったとき'),
            reporter('name','受け取った名前'),
            reporter('value','名前と一緒に受け取った数値'),
            reporter('strength','受信した電波の強さ（dBm）')
        ]};
    }
    setGroup(a) { return this.runtime.b2s.setGroup(a.GROUP); }
    setPower(a) { return this.runtime.b2s.setPower(a.POWER); }
    sendNumber(a) { return this.runtime.b2s.send('Number',a.VALUE); }
    sendString(a) { return this.runtime.b2s.send('String',a.TEXT); }
    sendValue(a) { return this.runtime.b2s.send('Value',a.VALUE,a.NAME); }
    number(a,u) { return this.runtime.b2s.read('Number',u.thread).data || 0; }
    text(a,u) { return this.runtime.b2s.read('String',u.thread).data || ''; }
    name(a,u) { return this.runtime.b2s.read('Value',u.thread).name || ''; }
    value(a,u) { return this.runtime.b2s.read('Value',u.thread).data || 0; }
    strength(a,u) { return this.runtime.b2s.read('last',u.thread).rssi || 0; }
}
class Scale {
    constructor(runtime) { this.runtime = runtime; }
    getInfo() {
        return {id:'b2sscale',name:'重量センサ',color1:'#C66A09',color2:'#A65506',color3:'#904706',blocks:[
            reporter('weight','重さ（g）'),
            command('tare','今の重さを 0 g にする'),
            {opcode:'connected',text:'重量センサがつながっている',blockType:'Boolean'}
        ]};
    }
    weight() { return this.runtime.b2s.weight(); }
    connected() { return this.runtime.b2s.scaleConnected(); }
    tare() { return this.runtime.b2s.tare(); }
}
// Legacy Scratch microbit_* opcodes use the same V3 device as Microbit More.
// Keep the stock block definitions, menus, LED encoding and timing in the VM.
class ScratchMicroBit {
    constructor(runtime) {
        this.runtime=runtime;
        this.ledMatrixState=new Uint8Array(5);
        this.events={};
        this.pulses={};
    }
    get device() { return this.runtime.peripheralExtensions.microbitMore; }
    get buttonA() { return Number(this.device.isButtonPressed('A')); }
    get buttonB() { return Number(this.device.isButtonPressed('B')); }
    get tiltX() { return this.device.readRoll()*10; }
    get tiltY() { return this.device.readPitch()*10; }
    get gestureState() {
        // The old extension exposes three bits. Keep a pulse visible to all
        // hats in one VM step, including duplicate hats across sprites.
        const step=this.runtime.currentMSecs;
        let bits=0;
        for(const name of ['SHAKE','FREEFALL','G3','G6','G8','TILT_RIGHT','TILT_LEFT','TILT_UP','TILT_DOWN']) {
            const time=this.device.getGestureEventTimestamp(name);
            if(time && this.events[name]!==time) this.pulses[name]=step;
            this.events[name]=time;
            if(time && this.pulses[name]===step) bits|=name==='SHAKE'?5:name.startsWith('TILT')?4:6;
        }
        return bits;
    }
    _checkPinState(pin) {
        if(this.device.isConnected() && !this.device.isPinTouchMode(pin) && !this.device.bleBusy) {
            this.device.configTouchPin(pin);
        }
        return this.device.isTouched('P'+pin);
    }
    displayMatrix(rows,util) {
        const matrix=Array.from(rows,row=>Array.from({length:5},(_,i)=>row&(1<<i)?255:0));
        return this.device.displayPixels(matrix,util);
    }
    displayText(text,util) { return this.device.displayText(text,120,util); }
}
module.exports = {Radio,Scale,ScratchMicroBit};

class Sonar {
    constructor(runtime) { this.runtime=runtime; }
    getInfo() {
        const pin=defaultValue=>({type:'string',menu:'pins',defaultValue});
        const condition=(opcode,text,args)=>({...command(opcode,text,args),blockType:'Boolean'});
        return {id:'b2ssonar',name:'超音波距離センサ',color1:'#05799A',color2:'#076784',color3:'#095775',
            menus:{pins:{items:['P0','P1','P2']}},
            blocks:[
                command('start','Trig [TRIG] Echo [ECHO] で測定を開始する',{TRIG:pin('P0'),ECHO:pin('P1')}),
                reporter('distance','距離（cm）'),
                condition('near','距離が [CM] cm より近い',{CM:number(20)}),
                condition('far','距離が [CM] cm より遠い',{CM:number(20)}),
                condition('valid','距離を測定できている'),
                command('stop','測定を停止する')
            ]};
    }
    start(a) { this.runtime.b2s.sonar.start(a.TRIG,a.ECHO); }
    distance() { return this.runtime.b2s.sonar.read(); }
    near(a) { const cm=this.distance(); return cm>0 && cm<Number(a.CM); }
    far(a) { const cm=this.distance(); return cm>0 && cm>Number(a.CM); }
    valid() { return this.distance()>0; }
    stop() { this.runtime.b2s.sonar.stop(); }
}
module.exports.Sonar=Sonar;
