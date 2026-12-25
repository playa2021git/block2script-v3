// Web Serial adapter for the pinned Microbit More device. No port opens on load.
const signature = [2,2,1,66,50,83,3,1,1,0,3];
export const firmwareVersion = signature.slice(-3).join('.');
const checksum = bytes => bytes.reduce((s,x)=>s+x,0)%255;
const channel = uuid => parseInt(uuid.slice(6,8),16);
const encode = bytes => btoa(String.fromCharCode(...bytes));
export function packet(data) {
    const bytes=[255,16,1,0,data.length,...data];
    return Uint8Array.from([...bytes,checksum(bytes)]);
}

export class Decoder {
    bytes=[];
    push(chunk,accept) {
        this.bytes.push(...chunk);
        const q=this.bytes;
        while (q.length>=5) {
            if(q[0]!==255 || ![1,33].includes(q[1]) || q[2]!==1 || q[4]>40) {
                q.shift();
                continue;
            }
            const end=5+q[4];
            if(q.length<=end) return;
            if(checksum(q.slice(0,end))!==q[end]) { q.shift(); continue; }
            const bytes=q.splice(0,end+1);
            accept(bytes[3],Uint8Array.from(bytes.slice(5,-1)));
        }
    }
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const mismatch='ファームウェアを確認してください。micro:bit V2 に B2SV3.hex（'+firmwareVersion+'）を書き込んでから再接続します。';
const unplug='USB 接続が切れました。ケーブルを確かめて再接続してください。';
// A matrix counts as one instruction when its second packet is sent.
const outputIds = [33,34,64,65,67,96,97];
function describeOutput([id,detail,lo,hi]) {
    const value=lo+256*hi;
    if(id===33 || id===34) return 'P'+detail+' '+value+'%';
    if(id===65) return '文字 '+value+'字';
    if(id===64 || id===67) return '画面 '+value+'点';
    return value ? '音 '+value+' Hz（'+Math.round(detail*100/255)+'%）' : '音を停止';
}
export class Link {
    values=new Map();
    listeners=new Map();
    pending=new Map();
    decoder=new Decoder();
    driven=new Set();
    pinState=[0,1,2].map(()=>({mode:'digital'}));
    closed=false;
    verified=false;
    constructor(device,report,receive,output) {
        this.device=device;
        this.report=report;
        this.receive=receive;
        this.output=output;
    }
    isConnected() { return this.verified && !this.closed; }
    async open(forceChoice,previousClose) {
        try {
            const serial=navigator.serial;
            if(!serial) return this.fail('この端末では USB 接続を使えません。Chrome の設定を先生と確認してください。');
            const filter={usbVendorId:0x0d28,usbProductId:0x0204};
            const ports=(await serial.getPorts()).filter(p=>{
                const info=p.getInfo();
                return info.usbVendorId===filter.usbVendorId && info.usbProductId===filter.usbProductId;
            });
            if(this.closed) return;
            const port=!forceChoice && ports.length===1 ? ports[0] : await serial.requestPort({filters:[filter]});
            // requestPort needs a user gesture. Only wait for the previous
            // reader, writer and exclusive port lock after choosing the port.
            await previousClose;
            if(this.closed) return;
            await port.open({baudRate:115200});
            if(this.closed) return port.close();
            this.port=port;
            this.writer=port.writable.getWriter();
            this.reader=port.readable.getReader();
            this.pump();
            this.report('基板のバージョンを確認しています…');
            for(let attempt=0;attempt<3 && !this.closed && !this.verified;attempt++) {
                await this.writer.write(Uint8Array.of(255,1,1,0));
                await delay(650);
            }
            if(!this.verified && !this.closed) this.fail(mismatch);
        } catch(error) {
            const message=error.name==='NotFoundError'?'機器が選択されませんでした。':
                error.name==='SecurityError'?'USB の利用が制限されています。先生に確認してください。':
                '接続できません。通信対応ケーブルを使い、他のタブや MakeCode の接続を閉じてください。';
            this.fail(message);
        }
    }
    async pump() {
        try {
            while(!this.closed) {
                const {value,done}=await this.reader.read();
                if(done) break;
                this.decoder.push(value,(ch,b)=>this.accept(ch,b));
            }
        } catch { /* A disconnected port rejects pending reads. */ }
        this.fail(unplug);
    }
    accept(ch,bytes) {
        if(this.closed) return;
        if(ch===0) {
            if(!signature.every((v,i)=>bytes[i]===v)) return this.fail(mismatch);
            if(this.verified) return;
            this.verified=true;
            this.output('reset');
            this.values.set(0,bytes);
            this.lastState=performance.now();
            this.timer=setInterval(()=>{
                if(performance.now()-this.lastState>1050) return this.fail(unplug);
                this.command([240]);
            },250);
            this.device._onConnect();
            this.report('専用 HEX '+firmwareVersion+' を確認。基板のデータを待っています。');
            return;
        }
        if(!this.isConnected()) return;
        if(ch===16 && bytes.length===20) this.sonar?.receive(bytes);
        if(ch===1 && bytes.length===7) {
            this.lastState=performance.now();
            this.values.set(ch,bytes);
            this.pinState.forEach((state,pin)=>{
                state.digital=(bytes[0]>>pin)&1;
                state.touch=(bytes[3]>>pin)&1;
            });
        } else if(ch===2 && bytes.length===18) this.values.set(ch,bytes);
        else if(ch>=32 && ch<=34 && bytes.length===2) this.pending.get(ch)?.finish(bytes);
        else if(ch===49 || ch===50 || ch===52) this.receive(ch,bytes);
        else if(ch===51 && bytes.length===4 && outputIds.includes(bytes[0])) this.output('reply',describeOutput(bytes));
        else if(bytes.length===20) this.listeners.get(ch)?.(encode(bytes));
    }
    startNotifications(_,id,fn) { this.listeners.set(channel(id),fn); return Promise.resolve(); }
    async read(_,id) {
        const ch=channel(id);
        if(ch>=32 && ch<=34) return this.readADC(ch-32);
        const value=this.values.get(ch);
        // Only a new state frame can keep the output guard armed.
        if(ch===1) this.values.delete(1);
        return value ? {message:encode(value)} : null;
    }
    // Share one in-flight conversion between the VM and the graph.
    readADC(pin,monitor=false) {
        const ch=32+pin, state=this.pinState[pin];
        if(!monitor) state.lastRead=performance.now();
        if(this.pending.has(ch)) return this.pending.get(ch).promise;
        const session=state.session;
        let resolve;
        const promise=new Promise(done=>{resolve=done;});
        const finish=bytes=>{
            clearTimeout(timeout);
            this.pending.delete(ch);
            // A delayed reply still belongs to the original Scratch read.
            // Never use it to seed the next graph or its extrema.
            if(bytes && session===state.session && state.warming) {
                state.warming=false;
            } else if(bytes && session===state.session) {
                state.analog=bytes[0]+256*bytes[1];
                state.sampled=performance.now();
            }
            resolve(bytes ? {message:encode(bytes)} : null);
        };
        const timeout=setTimeout(()=>finish(null),350);
        this.pending.set(ch,{finish,promise});
        this.command([224+pin],monitor);
        return promise;
    }
    digitalRead(pin) {
        const state=this.pinState[pin];
        if(!state) return;
        state.digitalAt=performance.now();
        this.releaseTouch(pin);
    }
    releaseTouch(pin) {
        if(this.pinState[pin]?.monitorTouch) this.command([2,pin,0],true);
    }
    resetMonitor(pin,request) {
        this.releaseTouch(pin);
        const state=this.pinState[pin];
        state.session=Symbol();
        state.sampled=state.digital=state.touch=undefined;
        state.initialize=request==='analog';
        state.warming=false;
    }
    monitorPin(pin,request) {
        const state=this.pinState[pin];
        if(!this.isConnected()) return {status:'未接続'};
        if(request!=='touch') this.releaseTouch(pin);
        if(request==='off') return {};
        if(this.driven.has(pin) || state.held) return {status:'出力中'};
        if(state.mode==='event') return {status:'イベント中'};
        const now=performance.now();
        const reading=now-state.lastRead<500;
        if(!reading && now-state.digitalAt<500 && state.mode!=='touch')
            return {mode:'digital',value:state.digital};
        const mode=state.mode==='touch' ? 'touch' : reading ? 'analog' :
            request==='auto' ? 'digital' : request;
        if(mode==='touch' && state.mode!=='touch') {
            if(state.mode==='pull' || this.pending.has(32+pin)) return {status:'使用中'};
            this.command([2,pin,1],true);
            return {status:'準備中'};
        }
        if(mode==='analog') {
            if(state.mode==='pull') return {status:'プル設定中'};
            if(request==='analog' && !reading) {
                if(state.initialize) {
                    if(this.pending.has(32+pin)) return {status:'準備中'};
                    // Explicit analog selection on an unclaimed input only.
                    // Clear residual pull, then discard the first conversion.
                    this.command([36,pin,0],true);
                    state.initialize=false;
                    state.warming=true;
                }
                this.readADC(pin,true);
            }
            if(!(now-state.sampled<500)) return {status:'取得中'};
        }
        return {mode,value:state[mode]};
    }
    async refreshInputs() {
        // The upstream timer skips reads while a batch holds bleBusy. Consume
        // queued USB samples in between batches, even in a tight output loop.
        if(!this.isConnected() || this.device.bleBusy || !this.values.has(1)) return;
        await this.device.updateState();
        if(this.isConnected() && !this.device.bleBusy) await this.device.updateMotion();
    }
    async trigger(pin) {
        if(!this.isConnected() || this.sonar?.trig!==pin) return;
        // Two complete packets in one write. The HEX executes both commands
        // in sequence; USB cannot guarantee an exact 10 microsecond width.
        try {
            await this.writer.write(Uint8Array.from([...packet([33,pin,1]),...packet([33,pin,0])]));
        } catch { this.fail(unplug); }
    }
    async command(data,monitor=false) {
        if(!this.isConnected()) return;
        const [id,pin,mode]=data;
        if(this.sonar) {
            const s=this.sonar;
            const p=id>=224 && id<=226 ? id-224 : id===2 || (id>=33 && id<=37) ? pin : -1;
            if(id===241) s.stop();
            else if((p===s.trig || p===s.echo) && !s.configuring) return;
        }
        if(id===33 || id===34 || id===35) this.driven.add(pin);
        if(id===36 || ((id===2 || id===37) && mode)) this.driven.delete(pin);
        if(id>=224 && id<=226) this.driven.delete(id-224);
        // STOP holds driven pins low in the firmware until an explicit
        // program read. A background ADC request must leave them alone.
        if(id===241) {
            for(const p of this.driven) if(this.pinState[p]) this.pinState[p].held=true;
            this.driven.clear();
        }
        const adc=id>=224 && id<=226;
        const state=this.pinState[adc?id-224:pin];
        if(state && (adc || id===2 || (id>=33 && id<=37))) {
            const touch=(id===2 && mode) || (id===37 && mode===3);
            state.monitorTouch=!!(monitor && touch);
            state.mode=touch?'touch':id===37 && mode?'event':id===36 && !monitor?'pull':'digital';
            if(!adc) state.lastRead=state.sampled=undefined;
            if(!monitor && (adc || id===36 || ((id===2 || id===37) && mode))) state.held=false;
        }
        try {
            await this.writer.write(packet(data));
            if(!this.closed && outputIds.includes(data[0])) this.output('sent');
        } catch { this.fail(unplug); }
    }
    write(_,id,message) { return this.command(Uint8Array.from(atob(message),c=>c.charCodeAt(0))); }
    handleDisconnectError() { this.fail(unplug); }
    fail(reason) {
        if(this.closed) return;
        this.report(reason,true);
        this.disconnect();
        this.device.onDisconnect();
    }
    disconnect() {
        if(this.closed) return this.closing;
        clearInterval(this.timer);
        const stop=this.command([241]);
        this.closed=true;
        this.closing=this.release(stop);
        return this.closing;
    }
    async release(stop) {
        for(const {finish} of this.pending.values()) finish(null);
        try {await this.reader?.cancel();} catch {}
        await stop;
        this.reader?.releaseLock();
        this.writer?.releaseLock();
        try {await this.port?.close();} catch {}
    }
}

export function installUSB(device,vm,report,output=()=>{}) {
    let choose=false;
    // Reading an ADC or configuring touch on the nRF52 switches the pin to
    // input. A monitor, reporter click or continuously polled touch hat must
    // not silently turn off a lamp. Explicit program reads still change mode.
    device.keepPinOutput=(pin,util,reporter)=>{
        const link=device._ble;
        if(!link?.isConnected() || !link.driven?.has(pin)) return false;
        if(!reporter) return true; // A touch event hat is polled in the background.
        const thread=util?.thread;
        if(thread?.updateMonitor) return true;
        if(!thread?.stackClick) return false;
        const top=thread.target.blocks.getBlock(thread.topBlock) ||
            vm.runtime.flyoutBlocks.getBlock(thread.topBlock);
        return top?.opcode===reporter;
    };
    device.scanSerial=()=>{
        const previousClose=device._ble?.disconnect();
        device.stopUpdater();
        clearTimeout(device._timeoutID);
        const link=new Link(device,report,(ch,b)=>vm.runtime.b2s?.receiveUSB(ch,b),output);
        device._ble=link;
        link.open(choose,previousClose);
        choose=false;
    };
    device.scan=()=>device.scanSerial();
    device.scanBLE=()=>device.scan();
    const heading=device.readCompassHeading.bind(device);
    device.readCompassHeading=()=>{
        const link=device._ble;
        if(link?.isConnected() && !link.heading) {
            link.heading=true;
            link.command?.([242]);
            report('方位を測るには、基板の表示に従って傾けてください。');
        }
        return heading();
    };
    const stop=()=>device._ble?.command?.([241]);
    vm.runtime.on('PROJECT_STOP_ALL',stop);
    window.addEventListener('pagehide',()=>device._ble?.disconnect());
    return force=>{choose=force;device.scan();};
}
