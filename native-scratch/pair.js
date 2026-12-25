import {attachMore,isTMHat} from './more.js';
import {classroom} from './radio.js';

export function loadStandard(vm) {
    for(const id of ['microbitMore','b2sradio','b2sscale','b2ssonar','b2smusic']) {
        if(!vm.extensionManager.isExtensionLoaded(id)) vm.extensionManager.loadExtensionIdSync(id);
    }
}

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const originals=vm=>vm.runtime.targets.filter(target=>target.isOriginal);
export function usesRadio(vm) {
    return originals(vm).some(t=>Object.values(t.blocks._blocks).some(b=>b.opcode.startsWith('b2sradio_')));
}

// Additional manual stimuli are available independently on both simulators.
export function extraInputs(container,getBoard) {
    const controls=document.createElement('details');
    controls.className='extra-inputs';
    controls.innerHTML=`<summary>動き・端子のテスト</summary>
        <label>動き <select class="gesture">
          <option value="SHAKE">ゆさぶる</option><option value="FACE_DOWN">裏返す</option>
          <option value="FACE_UP">表に戻す</option><option value="FREEFALL">自由落下</option>
          <option value="G3">3G</option><option value="G6">6G</option><option value="G8">8G</option>
        </select></label>
        <button type="button">この動きを試す</button>
        <label>端子 <select class="pin"></select></label>
        <label>外部入力 <select class="input">
          <option value="">開放</option><option value="0">LOW</option><option value="1">HIGH</option>
        </select></label>
        <output></output>
        <small>基板の金色の 0・1・2 を押すとタッチ入力になります。</small>`;
    container.append(controls);
    const pin=controls.querySelector('.pin');
    const select=controls.querySelector('.input');
    const output=controls.querySelector('output');
    controls.querySelector('button').onclick=()=>getBoard()?.gesture(controls.querySelector('.gesture').value);
    select.onchange=()=>getBoard()?.setInput(+pin.value,select.value===''?undefined:Number(select.value));
    return ()=>{
        if (!controls.open) return;
        const board=getBoard();
        if (!board) return;
        if (!pin.length) for(const n of board.pins) pin.add(new Option('P'+n,n));
        const state=board.signal(+pin.value);
        if (document.activeElement!==select) select.value=String(state.input??'');
        const text=state.angle!=null ? 'サーボ '+state.angle+'°' : state.level!=null ? '出力 '+state.level+'%' :
            '入力 '+(board.high(+pin.value)?'HIGH':'LOW')+['','（プルダウン）','（プルアップ）'][state.pull];
        if(output.value!==text) output.value=text;
    };
}

// The VM dispatch registry is global. Give board 2 its own realm, storage,
// event scheduler and sprites; never copy a running thread or the USB link.
export function simulator(first,dock,pcb,log,visibility) {
    const vm=first.vm;
    const banner=document.createElement('div');
    banner.id='radio-state';
    const peer=document.createElement('section');
    peer.id='peer';
    peer.hidden=banner.hidden=true;
    peer.innerHTML=`<div class="radio-label"><b>基板 2</b><output></output></div>
        <details><summary>基板 2 の入力・出力</summary>
        <label>グループ <input id="peer-group" type="number" min="0" max="255" value="1"></label>
        <button type="button">ゆさぶる</button>
        <label>明るさ<input data-field="light" type="range" min="0" max="255" value="128"></label>
        <label>温度<input data-field="temperature" type="range" min="-20" max="60" value="24"></label>
        <label><input type="checkbox"> 重量センサ</label>
        <label>荷重 <output>0 g</output><input data-field="mass" type="range" max="5000" value="0"></label>
        <output class="ports"></output></details>`;
    const copy=pcb.cloneNode(true);
    copy.querySelector('#leds').id='peer-leds';
    copy.querySelectorAll('button').forEach(b=>b.disabled=false);
    copy.setAttribute('aria-label','基板 2');
    peer.querySelector('details').before(copy);
    const diagnostics=document.createElement('div');
    diagnostics.hidden=true;
    diagnostics.id='radio-diagnostics';
    diagnostics.innerHTML='<output></output><br><button type="button">無線テスト 42 を送る</button>';
    const counters=diagnostics.querySelector('output');
    const probe=diagnostics.querySelector('button');
    const listen=document.createElement('button');
    listen.type='button';
    listen.textContent='無線の待受を開始';
    listen.onclick=first.startListening;
    probe.before(listen);
    probe.onclick=()=>{
        if(first.board.mode==='sync' && first.listening) first.send('Number',42);
    };
    const tm=document.createElement('button');
    tm.type='button';
    tm.hidden=true;
    tm.onclick=first.board.startTM;
    pcb.after(tm,banner,diagnostics);
    const dots=copy.querySelectorAll('i');
    const title=dock.querySelector('strong');
    let second,frame,opening,revision=0,saved='',busy=false,requested=false,dual=false;
    const refreshExtra=extraInputs(peer.querySelector('details'),()=>second?.board);
    let autoRun=0;
    const display=peer.querySelector('output');
    const stop=()=>{
        autoRun++;
        first.peer=null;
        second?.vm.stopAll();
        if(second) second.peer=null;
    };
    const teardown=()=>{
        stop();
        revision++;
        second?.vm.runtime.quit?.();
        second?.vm.runtime.audioEngine?.audioContext?.close().catch(()=>{});
        frame?.remove();
        opening=frame=second=null;
        saved='';
    };
    function open() {
        if(opening) return opening;
        const host=document.createElement('iframe');
        frame=host;
        host.id='simulation-vm';
        host.tabIndex=-1;
        host.setAttribute('aria-hidden','true');
        host.setAttribute('allow',"camera 'none'; microphone 'none'; serial 'none'; bluetooth 'none'");
        host.src=document.querySelector('#scratch-frame').src;
        document.body.append(host);
        opening=(async()=>{
            for(let i=0;i<300;i++) {
                if(frame!==host) return;
                const native=host.contentWindow.scratchNative;
                if(native?.vm.editingTarget?.sprite?.name==='Block2Bot') {
                    const other=native.vm;
                    loadStandard(other);
                    const device=other.runtime.peripheralExtensions.microbitMore;
                    device.scan=device.scanSerial=device.scanBLE=()=>{};
                    const board=attachMore(other,device,values=>dots.forEach((dot,i)=>dot.style.opacity=values[i]/255));
                    board.simulate();
                    second=classroom(other,device,board,log);
                    second.number=2;
                    return second;
                }
                await wait(50);
            }
            throw Error('基板 2 を読み込めませんでした。');
        })();
        return opening;
    }
    // This snapshot boundary can also accept an independent program in future.
    async function sync() {
        if(busy) {requested=true;return;}
        busy=true;
        try {
            do {
                requested=false;
                if(!dual) break;
                const stamp=revision;
                const remote=await open();
                if(stamp!==revision || !remote || !dual) continue;
                if(!usesRadio(vm)) {display.value='反映待ち';continue;}
                const source=JSON.stringify(originals(vm).map(t=>[t.id,t.blocks._blocks]));
                if(saved!==source) {
                    first.peer=null;
                    display.value='同期中…';
                    remote.vm.stopAll();
                    const data=await (await vm.saveProjectSb3()).arrayBuffer();
                    if(stamp!==revision || !dual) continue;
                    const Bytes=frame.contentWindow.Uint8Array;
                    await remote.vm.loadProject(new Bytes(data));
                    if(stamp!==revision || !dual) continue;
                    saved=source;
                }
                first.peer=remote;
                remote.peer=first;
            } while(requested);
        } catch(error) {
            log('基板 2 を準備できません。もう一度旗を押してください。',false);
            console.error(error);
            teardown();
        } finally {busy=false;}
    }
    const run=vm.greenFlag.bind(vm);
    vm.greenFlag=async()=>{
        rescan=true;
        refresh();
        if(!dual || !usesRadio(vm)) return run();
        const current=++autoRun;
        second?.vm.runtime.audioEngine?.audioContext?.resume().catch(()=>{});
        await sync();
        while(busy && autoRun===current) await wait(20);
        if(current!==autoRun || !dual || !first.peer) return;
        // Both schedulers are armed before either executes its first VM step.
        run();
        second.vm.greenFlag();
    };
    vm.runtime.on('PROJECT_STOP_ALL',()=>{
        autoRun++;
        second?.vm.stopAll();
    });
    vm.runtime.on('PROJECT_LOADED',()=>{saved='';revision++;stop();schedule();});
    let debounce,hasRadio=false,hasTM=false,rescan=true;
    function schedule() {
        rescan=true;
        if(debounce) return;
        debounce=setTimeout(()=>{debounce=null;refresh();if(dual) sync();},220);
    }
    vm.runtime.on('PROJECT_CHANGED',schedule);
    vm.on('workspaceUpdate',schedule);
    vm.on('b2s-draft',schedule);
    let lastMode='';
    function refresh() {
        if(rescan) {
            hasRadio=usesRadio(vm);
            hasTM=originals(vm).some(t=>t.blocks.getScripts().some(id=>isTMHat(t.blocks.getBlock(id)?.opcode)));
            rescan=false;
        }
        tm.hidden=!hasTM || first.board.mode!=='sync';
        if(!tm.hidden) {
            tm.disabled=first.board.tmListening;
            const label=tm.disabled?'TM2Scratch 実機出力中':'TM2Scratch 実機出力を開始';
            if(tm.textContent!==label) tm.textContent=label;
        }
        const used=hasRadio || !!vm.b2sDraftRadio;
        const next=used && first.board.mode==='virtual';
        const state=used+'-'+first.board.mode;
        if(lastMode!==state) {
            lastMode=state;
            dual=next;
            visibility(used);
            peer.hidden=!dual;
            banner.hidden=!used || (!dual && first.board.mode!=='sync');
            diagnostics.hidden=!used || first.board.mode!=='sync';
            delete banner.dataset.ok;
            dock.classList.toggle('dual',dual);
            if(dual) {
                banner.after(peer);
                display.value='準備中…';
                banner.textContent='同じグループで通信できます';
                sync();
            } else {
                peer.remove();
                if(frame) teardown();
                title.textContent='micro:bit V2';
            }
        }
        if(used && first.board.mode==='sync') {
            const stats=first.stats;
            const ready=stats && performance.now()-stats.at<1800;
            const matched=ready && stats.group===first.group && stats.power===first.power;
            const info=ready ? '基板 G'+stats.group+'　強さ '+stats.power+'\n送信処理 '+stats.tx+' 件　基板受信 '+stats.rx+' 件\n電波強度 '+(stats.rx?stats.rssi+' dBm':'未受信')+(matched?'':'\n設定の反映待ち') : '基板の無線状態を待っています';
            if(counters.value!==info) counters.value=info;
            listen.hidden=first.listening;
            probe.hidden=!first.listening;
            probe.disabled=!first.listening || !matched;
            const label='実機 1 台　グループ '+first.group;
            if(title.textContent!==label) title.textContent=label;
            const message=first.listening
                ? '無線待受中　受信 '+first.received+' 件（作品）'
                : '作品の受信は停止中です。下のボタンで待受を開始するか、緑の旗で作品を実行してください。';
            if(banner.textContent!==message) banner.textContent=message;
            return;
        }
        if(!dual) return;
        const label='基板 1　グループ '+first.group;
        if(title.textContent!==label) title.textContent=label;
        if(!second) return;
        const group='グループ '+second.group;
        if(first.peer && display.value!==group) display.value=group;
        const same=first.group===second.group;
        const message=same?'同じグループ':'グループが異なります';
        if(banner.textContent!==message) {
            banner.textContent=message;
            banner.dataset.ok=String(same);
        }
        if(document.activeElement!==groupInput && groupInput.valueAsNumber!==second.group) groupInput.value=second.group;
        const b=second.board;
        if(!peer.querySelector('details').open) return;
        refreshExtra();
        const weight=peer.querySelector('label output');
        if(weight.value!==second.weight()+' g') weight.value=second.weight()+' g';
        const ports=peer.querySelector('.ports');
        const status=b.ports.map((p,i)=>'P'+i+' '+(p.angle??p.level)+(p.angle===null?'%':'°')).join('　')+' '+(b.tone||'');
        if(ports.value!==status) ports.value=status;
    }
    const groupInput=peer.querySelector('#peer-group');
    groupInput.onchange=()=>second?.setGroup(groupInput.value);
    peer.querySelector('details button').onclick=()=>second?.board.shake();
    peer.querySelector('input[type=checkbox]').onchange=e=>second?.board.mountScale(e.target.checked);
    for(const input of peer.querySelectorAll('input[data-field]')) input.oninput=()=>{
        if(!second) return;
        const key=input.dataset.field;
        if(key==='mass') second.board.weigh(input.valueAsNumber);
        else second.board[key]=input.valueAsNumber;
    };
    for(const el of copy.querySelectorAll('button,.touch-pad,[data-touch]')) {
        const key=el.dataset.touch || el.textContent || 'LOGO';
        const press=down=>{second?.board.press(key,down);el.classList.toggle('pressed',down);};
        el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);press(true);};
        el.onlostpointercapture=el.onblur=()=>press(false);
        el.onkeydown=e=>{if([' ','Enter'].includes(e.key)) press(true);};
        el.onkeyup=()=>press(false);
    }
    copy.onkeydown=e=>{
        if(e.key.startsWith('Arrow')) second?.board.tilt(e.key==='ArrowUp'?60:e.key==='ArrowDown'?-60:0,e.key==='ArrowRight'?60:e.key==='ArrowLeft'?-60:0);
    };
    copy.onkeyup=()=>second?.board.tilt(0,0);
    return refresh;
}
