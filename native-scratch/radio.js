import {sonar} from './sonar.js';
import {music} from './music.js';
const kinds=['Number','String','Value'];
const encoder=new TextEncoder();
const decoder=new TextDecoder();
const bound=(n,max)=>Math.max(0,Math.min(max,Math.trunc(Number(n))||0));
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function classroom(vm,device,board,log) {
    let latest={},scaleTime=-Infinity,byThread=new WeakMap();
    const virtual=()=>board.mode==='virtual';
    const physical=()=>board.mode==='sync' && device.isConnected();
    const command=data=>device._ble?.command?.(data);
    const clearReception=()=>{
        latest={};
        unit.received=0;
        log(null);
    };
    const reset=()=>{
        unit.sonar?.stop();
        clearReception();
        unit.listening=false;
        unit.stats=null;
        byThread=new WeakMap();
        unit.group=1;
        unit.power=6;
        scaleTime=-Infinity;
        if(physical()) {command([160,1]);command([161,6]);}
    };
    const unit={
        board, vm, music:music(vm.runtime,device), listening:false, received:0, group:1, power:6, peer:null, number:1,
        setGroup(value) {
            const group=bound(value,255);
            if(group!==unit.group) clearReception();
            unit.group=group;
            if(physical()) return command([160,unit.group]);
        },
        setPower(value) {
            unit.power=bound(value,7);
            if(physical()) return command([161,unit.power]);
        },
        async send(kind,value,key='') {
            const name=String(key);
            const data=kind==='String'?String(value):Number(value);
            const text=encoder.encode(kind==='String'?data:name);
            if(text.length>(kind==='String'?19:8)) {
                log(kind==='String'?'文字列は UTF-8 で19バイト以内にしてください。':'名前は UTF-8 で8バイト以内にしてください。',false);
                return;
            }
            if(kind!=='String' && !Number.isFinite(data)) {log('数値を入力してください。',false);return;}
            const description=kind==='Value'?name+' = '+data:String(data);
            if(physical()) {
                const bytes=new Uint8Array(kind==='String'?0:8);
                if(bytes.length) new DataView(bytes.buffer).setFloat64(0,data,true);
                const link=device._ble;
                await command([162+kinds.indexOf(kind),...bytes,...text]);
                if(link!==device._ble || !physical()) return;
                log('USB → 無線　'+description+'（受信未確認）',true);
            } else if(virtual()) {
                const peer=unit.peer;
                const ok=peer?.board.mode==='virtual' && peer.group===unit.group;
                const route=unit.number+' → '+(unit.number===1?2:1)+'　'+description;
                log(route+(ok?'　受信':'　'+(peer?'グループ違い':'相手を準備中')),ok);
                if(ok) peer.receive({kind,name,data,rssi:-72+4*unit.power});
            }
            await delay(30);
        },
        startListening() {
            unit.listening=physical();
        },
        isRadioThread(thread) {
            return unit.listening && byThread.has(thread);
        },
        receive(msg) {
            if(!virtual() && !physical()) return;
            unit.received++;
            latest[msg.kind]=latest.last=msg;
            for(const thread of vm.runtime.startHats('b2sradio_when'+msg.kind)) byThread.set(thread,msg);
        },
        receiveUSB(ch,b) {
            const view=new DataView(b.buffer,b.byteOffset,b.length);
            if(ch===52 && b.length===7) {
                unit.stats={group:b[0],power:b[1],tx:view.getUint16(2,true),
                    rx:view.getUint16(4,true),rssi:view.getInt8(6),at:performance.now()};
                return;
            }
            if(ch===50 && b.length===5) {
                scaleTime=performance.now();
                board.scale.enabled=b[0]===1;
                board.scale.mass=view.getInt32(1,true);
                board.scale.offset=0;
                if(board.scale.enabled) device.receivedData.weight={content:board.scale.mass,timestamp:Date.now()};
                else delete device.receivedData.weight;
                return;
            }
            if(ch!==49 || b.length<10 || b[0]>2 || !physical() || !unit.listening) return;
            const kind=kinds[b[0]],text=decoder.decode(b.slice(10));
            const data=kind==='String'?text:view.getFloat64(2,true);
            if(kind!=='String' && !Number.isFinite(data)) return;
            const rssi=view.getInt8(1);
            unit.receive({kind,name:kind==='Value'?text:'',data,rssi});
            log('無線 → USB　'+(kind==='Value'?text+' = ':'')+data+'　'+rssi+' dBm',true);
        },
        read(kind,thread) {
            const current=byThread.get(thread);
            return (current && (current.kind===kind || kind==='last') ? current : latest[kind]) || {};
        },
        scaleConnected() {
            return !!board.scale.enabled && (virtual() || (physical() && performance.now()-scaleTime<1000));
        },
        weight() { return unit.scaleConnected()?Math.round(board.scale.mass-board.scale.offset):0; },
        async tare() {
            if(!unit.scaleConnected()) {log('重量センサが接続されていません。',false);return;}
            if(virtual()) board.weigh(board.scale.mass,true);
            else {await command([176]);await delay(400);}
        },
        reset
    };
    vm.runtime.b2s=unit;
    unit.sonar=sonar(vm.runtime,device,board,log);
    vm.runtime.on('PROJECT_LOADED',reset);
    // USB packets can arrive even after Stop. Dispatch receive hats only
    // while the same project can also drive the physical display.
    vm.runtime.on('PROJECT_STOP_ALL',()=>{
        unit.listening=false;
        byThread=new WeakMap();
        if(physical()) clearReception();
    });
    vm.runtime.on('PROJECT_START',unit.startListening);
    return unit;
}
