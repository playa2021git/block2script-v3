import {debugPanel} from './debug-panel.js';
import {inputMonitor} from './input-monitor.js';
import {installPickers} from './pickers.js';
import {loadStandard,simulator,extraInputs} from './pair.js';
import {classroom} from './radio.js';
import {firmwareVersion,installUSB} from './usb.js';
import {attachMore} from './more.js';

export function setupLayouts(native) {
    const {vm} = native;
    const $ = selector => document.querySelector(selector);
    const frame = $('#scratch-frame');
    const doc = frame.contentDocument;
    const style = doc.createElement('style');
    doc.head.append(style);
    const controls = document.createElement('div');
    controls.id = 'views';
    $('.native').replaceWith(controls);
    controls.innerHTML = `
      <button id="choose">① 標準 ▾</button>
      <button id="run" aria-label="実行">🚩</button><button id="halt" aria-label="停止">■</button>
      <select id="sprite" aria-label="編集対象"></select>
      <button id="palette" hidden>ブロック選択</button>
      <button id="compact" hidden>基板</button>
      <button id="link" hidden></button><button id="usb" title="micro:bit V2 を USB で接続">USB 接続</button>
      <dialog id="layouts"><h2>学習画面を選択</h2><div></div>
      <form method="dialog"><button>閉じる</button></form></dialog>
      <dialog id="connection"><h2>micro:bit の接続先</h2>
      <p>切り替えると実行を停止します。実機同期後はブロックの塊をクリックすると、その塊だけを実行します。実行画面の緑の旗を押すと、旗から始まるすべての塊が動きます。</p>
      <p id="usb-message" role="status">通信できる USB ケーブルで micro:bit V2 をつなぎます。</p>
      <p>HC-SR04（5V）はEchoを直結せず、電圧変換回路を通してください。GNDは共通です。</p>
      <p><a href="${import.meta.env.BASE_URL}firmware/B2SV3.hex?v=${firmwareVersion}" download>先生用・共通 HEX ${firmwareVersion} をダウンロード</a></p>
      <section id="usb-outputs" hidden>
        <strong id="output-count"></strong>
        <div id="output-log"></div>
        <small>直近の基板応答です。実際の電圧・光・音は実機で確認してください。</small>
      </section>
      <button id="simulate">仮想のみ</button> <button id="connect">USB 接続</button>
      <button id="choose-usb">機器を選び直す</button>
      <button id="disconnect">切断</button><form method="dialog"><button>閉じる</button></form></dialog>`;
    const dock = document.createElement('section');
    dock.id = 'board';
    dock.hidden = true;
    $('main').append(dock);
    dock.innerHTML = `<strong>micro:bit V2</strong>
      <div id="sizes"><button>小</button><button>中</button><button>大</button></div>
      <button id="signal"></button>
      <div class="pcb" tabindex="0" role="group" aria-label="基板をドラッグまたは矢印キーで傾ける">
        <span class="touch-pad" role="button" tabindex="0" aria-label="ロゴ"></span>
        <div class="components">
          <span class="usb"></span><span class="mic"></span>
          <div class="pins">${['0','1','2','3V','GND'].map(pin=>Number(pin)<3?'<b data-touch="P'+pin+'" tabindex="0" role="button" aria-label="P'+pin+' タッチ">'+pin+'</b>':'<b>'+pin+'</b>').join('')}</div>
        </div>
        <button>A</button><div id="leds">${'<span><i></i></span>'.repeat(25)}</div><button>B</button></div>
      <section id="accessory" hidden>
        <div id="shield" hidden><strong>Grove Shield</strong>
          <div><b>P0</b><b>P1</b><b>P2</b><b>P8</b><b>I²C</b></div>
        </div>
        <div id="assembly">
        <div id="wiring" hidden>
          <svg viewBox="0 0 400 106" aria-label="信号、3V 電源 赤、GND 青" role="img"></svg>
          <div id="devices"></div>
        </div>
        <div id="scale" hidden>
          <output id="weight"></output>
          <label>荷重（g）<input id="mass" type="range" min="0" max="5000"></label>
          <button id="tare">0 g に合わせる</button>
        </div>
        </div>
        <label><input id="shieldToggle" type="checkbox"> Grove Shield</label>
        <label><input id="scaleToggle" type="checkbox"> 重量センサ (I²C)</label>
        <div id="parts"></div>
        <small id="conflict" hidden>超音波距離センサにはP1を空けてください。</small>
      </section>
      <label>明るさ <output></output><input type="range" min="0" max="255"></label>
      <label>温度 <output></output><input type="range" min="-20" max="60"></label>
      <output id="speaker" hidden></output>
      <details id="sensors" hidden>
        <summary>方位・音の大きさ・磁力</summary>
        <label>北からの角度 <output></output><input id="heading" type="range" max="359" data-unit="°"></label>
        <label>音の大きさ <output></output><input id="sound" type="range" max="100" data-unit="%"></label>
        <small>周囲の音をスライダーで再現します</small>
        <label>磁力の大きさ <output></output>
          <input id="magnetic" type="range" min="0" max="500" data-unit=" µT"></label>
      </details>
      <small id="notice"></small>`;
    let board,connect,refreshInputs,refreshPair,radioVisible=false;
    const trace=document.createElement('output');
    trace.id='traffic';
    trace.hidden=true;
    dock.querySelector('#signal').after(trace);
    let radioTrace=false;
    const log=(message,ok)=>{
        if(message===null) {
            if(radioTrace) {
                trace.hidden=true;
                trace.value='';
                radioTrace=false;
            }
            return;
        }
        radioTrace=true;
        trace.hidden=false;
        trace.value=message;
        trace.dataset.ok=String(!!ok);
        trace.classList.remove('received');
        requestAnimationFrame(()=>trace.classList.add('received'));
    };
    const report=(message,failed)=>{
        $('#usb-message').textContent=message;
        log(message,!failed);
        radioTrace=false;
        if(failed && !$('#connection').open) $('#connection').showModal();
    };
    let sent=0, replies=0;
    const outputHistory=[];
    const output=(event,description)=>{
        if(event==='reset') {
            sent=replies=outputHistory.length=0;
            $('#usb-outputs').hidden=false;
        } else if(event==='sent') sent++;
        else {
            replies++;
            outputHistory.push(description);
            if(outputHistory.length>8) outputHistory.shift();
        }
        $('#output-count').textContent='出力命令の送信 '+sent+' 件 ／ 基板応答 '+replies+' 件';
        $('#output-log').textContent=outputHistory.join(' → ');
    };
    const showDock=show=>{
        radioVisible=show;
        dock.hidden=view<5 && !show && !document.body.classList.contains('compact');
        document.body.classList.toggle('radio-view',show);
        doc.body.classList.toggle('radio-board',show);
        doc.body.classList.toggle('combined',view===1);
        requestAnimationFrame(()=>frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('resize')));
    };
    const pins = [0,1,2,8];
    const signalPins = [22,111,200];
    const colors = ['#d1a0ff','#ffca60','#5ae4b3','#ff9980'];
    const devices = {};
    for (const pin of pins) {
        const label = document.createElement('label');
        label.innerHTML = 'P'+pin+' <select id="part'+pin+'"></select>';
        $('#parts').append(label);
        const select = label.querySelector('select');
        const choices = {auto:'自動（LED・サーボ）',led:'LED ランプ',servo:'サーボ SG90',pir:'人感センサー'};
        if (pin !== 8) choices.soil = '土壌水分';
        if (pin === 0) choices.distance = '超音波距離 P0＋P1';
        if (pin === 1) choices.echo = 'Echo（P0と使用中）';
        choices.pump = 'マイクロポンプ · Grove';
        choices.vibrator = '振動モータ · Grove';
        choices.none = '取り外す';
        for (const [key,name] of Object.entries(choices)) select.add(new Option(name,key));
        select.onchange = ()=>board.selectPart(pin,select.value);
        const item = document.createElement('div');
        item.id = 'port'+pin;
        item.hidden = true;
        item.innerHTML = '<div class="servo"><div class="motor"><div class="arm"></div></div>'+
            '<output></output></div><button class="pir" aria-label="P'+pin+' 人感センサー"><span></span><b></b></button>'+
            '<div class="module"><span></span><output></output></div>'+
            '<strong style="color:'+colors[pins.indexOf(pin)]+'">P'+pin+'</strong>';
        $('#devices').append(item);
        const pir = item.querySelector('.pir');
        pir.onclick = ()=>{
            const port = board.ports[pin];
            if (board.mode === 'virtual' && port?.part === 'pir') board.setInput(pin,Number(!port.motion));
        };
        const adjust = document.createElement('div');
        adjust.innerHTML = '<label><output></output><input type="range"></label>';
        $('#parts').append(adjust);
        const slider = adjust.querySelector('input');
        slider.oninput = ()=>{
            const port = board.ports[pin];
            port.value = slider.valueAsNumber;
            if (port.part === 'distance') board.measure();
        };
        devices[pin] = {item,select,pir,adjust,slider};
    }
    $('#shieldToggle').onchange = event=>board.setShield(event.target.checked);
    $('#scaleToggle').onchange = event=>board.mountScale(event.target.checked);
    $('#mass').oninput = event=>board.weigh(event.target.valueAsNumber);
    $('#tare').onclick = ()=>board.weigh(board.scale.mass,true);
    const refreshExtra=extraInputs($('#accessory'),()=>board);
    let connections;
    function renderPorts(virtual) {
        $('#accessory').hidden = !virtual;
        if (!virtual) return;
        refreshExtra();
        const {shield,scale,ports} = board;
        $('#shieldToggle').checked = shield;
        $('#shield').hidden = !shield;
        $('#scaleToggle').checked = !!scale.enabled;
        $('#scale').hidden = !scale.enabled;
        $('#assembly').classList.toggle('with-scale',!!scale.enabled);
        if (scale.enabled) {
            const text = (scale.mass-scale.offset)+' g';
            if ($('#weight').value !== text) $('#weight').value = text;
            $('#mass').value = scale.mass;
        }
        const active = [];
        const paired = ports[0].part === 'distance';
        const busy = ports[1].angle !== null || !['auto','none','echo'].includes(ports[1].part);
        devices[0].select.querySelector('[value=distance]').disabled = busy;
        $('#conflict').hidden = !busy;
        devices[1].select.disabled = paired;
        devices[1].select.querySelector('[value=echo]').hidden = !paired;
        for (const pin of pins) {
            const {item,select,pir,adjust,slider} = devices[pin];
            const port = ports[pin];
            select.parentElement.hidden = !port;
            const {part,angle,motion,value,level} = port || {};
            adjust.hidden = part !== 'soil' && part !== 'distance';
            if (!adjust.hidden) {
                const soil = part === 'soil';
                slider.min = soil ? 0 : 2;
                slider.max = soil ? 1023 : 400;
                slider.value = value;
                const text = soil ? '湿 → 乾　'+value+' / '+Math.round(value*1000/1024)/10+'%' : '距離 '+value+' cm';
                if (slider.previousSibling.value !== text) slider.previousSibling.value = text;
            }
            if (port && select.value !== part) select.value = part;
            item.hidden = !port || part === 'none' || part === 'echo' || (part === 'auto' && angle === null && !port.driven);
            if (item.hidden) continue;
            active.push(pin);
            const servo = part === 'servo' || (part === 'auto' && angle !== null);
            item.querySelector('.servo').hidden = !servo;
            pir.hidden = part !== 'pir';
            const module = item.querySelector('.module');
            module.hidden = servo || part === 'pir';
            if (servo) {
                const output = item.querySelector('.servo output');
                const degrees = angle ?? 90;
                if (output.value !== degrees+'°') {
                    item.querySelector('.arm').style.transform = 'rotate('+(degrees-90)+'deg)';
                    output.value = degrees+'°';
                }
            } else if (part === 'pir') {
                if (pir.getAttribute('aria-pressed') !== String(motion)) {
                    pir.setAttribute('aria-pressed',motion);
                    pir.querySelector('b').textContent = motion ? '人あり' : '人なし';
                }
            } else {
                const text = {auto:level+'%',led:level+'%',soil:value,distance:value+'cm',pump:level?'ON':'OFF',vibrator:level+'%'}[part];
                if (module.dataset.kind !== part) {
                    module.dataset.kind = part;
                    module.querySelector('span').title = {auto:'LED ランプ',led:'LED ランプ',soil:'土壌水分',distance:'距離',pump:'ポンプ',vibrator:'振動'}[part];
                }
                module.classList.toggle('running',!!level);
                module.style.setProperty('--level',level/100);
                module.style.setProperty('--speed',(0.35-level*0.003)+'s');
                const output = module.querySelector('output');
                if (output.value !== String(text)) output.value = text;
            }
        }
        const key = [shield,scale.enabled,paired,...active].join();
        if (connections === key) return;
        connections = key;
        $('#wiring').hidden = !active.length;
        $('#wiring svg').innerHTML = active.map((pin,index)=>{
            const center = (scale.enabled ? 352 : 400)*(index+0.5)/active.length;
            const slot = pins.indexOf(pin);
            const start = 40+slot*80;
            const starts = shield ? [start-10,start,start+10] : [signalPins[pin],289,378];
            const strokes = [colors[slot],'#ff636b','#55cafa'];
            if (pin===0 && paired) {
                starts.push(shield ? 120 : signalPins[1]);
                strokes.push(colors[1]);
            }
            return starts.map((x,wire)=>{
                const end = center+(wire-1)*11;
                const bend = 22+index*12+wire*5;
                return '<path fill="none" stroke="'+strokes[wire]+'" stroke-width="5" d="M'+x+
                    ' 0 V12 C'+x+' '+bend+' '+end+' '+bend+' '+end+' 92 V106"/>';
            }).join('');
        }).join('');
    }
    let view = 1, previousView=1;
    const debugButton=document.createElement('button');
    debugButton.id='debug-toggle';
    debugButton.textContent='動作チェック';
    debugButton.hidden=true;
    $('#diagnose').before(debugButton);
    debugButton.onclick=()=>layout(view===9?previousView:9);
    const resizeFrame=()=>requestAnimationFrame(()=>frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('resize')));
    const debugging=debugPanel(native,dock,()=> 'HEX '+firmwareVersion+'　送信 '+sent+'件 ／ 応答 '+replies+'件',show=>{
        document.body.classList.toggle('debug-stage',show);
        doc.body.classList.toggle('debug-stage',show);
        resizeFrame();
    });
    const names = ['① 標準','② Scratch','③ 比較','④ Script','⑤ ブロック＋基板','⑥ Script＋基板',
        '⑦ ブロック＋実行＋基板','⑧ Script＋実行＋基板','⑨ 動作チェック','⑩ 全部入り'];
    const previews = [['ブロック','実行','Script'],['ブロック','実行'],['ブロック','Script'],
        ['Script','実行'],['ブロック','基板'],['Script','基板'],
        ['ブロック','実行','基板'],['Script','実行','基板'],['ブロック','診断','基板'],
        ['ブロック','実行','Script','基板']];
    // The VM keeps Blockly's flyout gutter even with visibility:hidden.
    // Give that space back to the canvas without moving any project blocks.
    let restoreLargeStage=false;
    function stageSizes(){
        return doc.querySelectorAll('[class*="stage-header_stage-size-toggle-group_"] button');
    }
    function updatePalette(hidden){
        doc.body.classList.toggle('compare',hidden);
        const button=$('#palette');
        button.textContent=view===10 ? (hidden?'ブロック選択を表示':'ブロック選択を隠す') : 'ブロック選択';
        button.setAttribute('aria-pressed',String(!hidden));
        if(view===10)resizeFrame();
    }
    function layout(id, remember=true) {
        if (id > 4 && !board) return;
        if(id===9 && view!==9) previousView=view;
        const enteringAll=id===10 && view!==10;
        const leavingAll=view===10 && id!==10;
        view = id;
        debugButton.textContent=id===9?'診断を終了':'動作チェック';
        debugButton.setAttribute('aria-pressed',id===9);
        debugging(id===9);
        document.body.dataset.view = id;
        $('#choose').textContent = names[id-1]+' ▾';
        $('#sprite').hidden = ![3,5,6,9].includes(id);
        const code = ![2,5,7,9].includes(id);
        $('#panel').hidden = !code;
        $('#panel').style.display = code ? 'flex' : 'none';
        $('#resize').hidden = ![1,10].includes(id);
        $('#toggle').hidden = id > 2;
        $('#toggle').textContent = code ? 'パネルを隠す' : 'パネルを表示';
        dock.hidden = id < 5 && !radioVisible;
        $('#compact').hidden = id !== 3 || !board;
        document.body.classList.remove('compact');
        $('#palette').hidden = ![3,7,9,10].includes(id);
        if(enteringAll){
            const [small,large]=stageSizes();
            restoreLargeStage=large?.getAttribute('aria-pressed')==='true';
            if(restoreLargeStage)small?.click();
            const flyout=doc.querySelector('.injectionDiv > .blocklyFlyout');
            const width=flyout && flyout.getBoundingClientRect().right-flyout.parentElement.getBoundingClientRect().left;
            doc.body.style.setProperty('--b2s-gutter',Math.max(0,Math.min(280,(width||300)-32))+'px');
        }else if(leavingAll){
            if(restoreLargeStage)stageSizes()[1]?.click();
            restoreLargeStage=false;
            doc.body.style.removeProperty('--b2s-gutter');
        }
        updatePalette(id===3 || id===10);
        doc.body.classList.toggle('combined',id===1);
        style.textContent = `
            html,body,body > div[class*="index_app_"] {min-width:0!important}
            .blocklyToolboxDiv {max-height:calc(100% - 64px);overflow-y:auto;scroll-padding-bottom:12px}
            .blocklyToolboxDiv .scratchCategoryMenu {padding-bottom:64px}
            @media(max-height:810px){.blocklyToolboxDiv .scratchCategoryMenuItem{padding-block:2px}}
            .combined.radio-board [class*="gui_stage-and-target-wrapper_"] {display:none!important}
            .combined.radio-board [class*="gui_editor-wrapper_"] {flex:1 1 0!important;min-width:0}
            .compare .blocklyFlyout,.compare .blocklyToolboxDiv,
            .compare .blocklyFlyoutScrollbar {visibility:hidden}
            ${id===10 ? '.compare [class*="gui_blocks-wrapper_"] .injectionDiv{left:calc(0px - var(--b2s-gutter))!important;width:calc(100% + var(--b2s-gutter))!important}' : ''}
            .b2s-debug-focus > .blocklyPath {stroke:#ffc72c!important;stroke-width:5px!important}
            ${id===9 ? 'body:not(.debug-stage) [class*="gui_stage-and-target-wrapper_"]{display:none!important}' : ''}
            ${[7,9,10].includes(id) ? '[class*="gui_editor-wrapper_"]{flex:1 1 0!important;min-width:0}' : ''}
        ` + ([3,5].includes(id) ? '[class*="gui_stage-and-target-wrapper_"]{display:none!important}' :
            [4,8].includes(id) ? '[class*="gui_editor-wrapper_"]{display:none!important}' : '');
        requestAnimationFrame(()=>frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('resize')));
        if(remember && id!==9) try { localStorage.setItem('b2s.v3.view',id); } catch {}
    }
    names.forEach((name,index)=>{
        const button = document.createElement('button');
        button.hidden = index >= 4;
        button.innerHTML = '<span>'+previews[index].map(part=>'<b>'+part+'</b>').join('')+'</span>'+name;
        button.onclick = ()=>{
            $('#layouts').close();
            layout(index+1);
            if (index >= 4 && index !== 8 && board.mode === 'idle') $('#connection').showModal();
        };
        $('#layouts div').append(button);
    });
    $('#palette').onclick = ()=>updatePalette(!doc.body.classList.contains('compare'));
    $('#toggle').onclick = ()=>layout(view === 1 ? 2 : 1);
    $('#choose').onclick = ()=>$('#layouts').showModal();
    $('#run').onclick = ()=>{
        if (board?.mode === 'virtual') vm.runtime.audioEngine?.audioContext?.resume().catch(()=>{});
        vm.greenFlag();
    };
    $('#halt').onclick = ()=>vm.stopAll();
    $('#sprite').onchange = event=>vm.setEditingTarget(event.target.value);
    $('#link').onclick = $('#signal').onclick = ()=>$('#connection').showModal();
    $('#simulate').onclick = ()=>{
        board.simulate();
        trace.hidden=true;
        $('#connection').close();
        if (dock.hidden) layout(view === 4 ? 6 : 5);
    };
    $('#disconnect').onclick = ()=>{board.simulate();trace.hidden=true;$('#connection').close();};
    function startUSB(force) {
        if(!board || board.mode==='connecting') return;
        if($('#connection').open) $('#connection').close();
        report('接続する micro:bit を選んでください。',false);
        connect(force);
    }
    $('#usb').onclick=()=>board?.mode==='sync' ? $('#connection').showModal() : startUSB(false);
    $('#connect').onclick=()=>startUSB(false);
    $('#choose-usb').onclick=()=>startUSB(true);
    const sizes = [...dock.querySelectorAll('#sizes button')];
    sizes.forEach((button,index)=>button.onclick = ()=>{
        dock.style.width = ['180px','300px','420px'][index];
        dock.dataset.size = ['small','medium','large'][index];
        sizes.forEach(item=>item.setAttribute('aria-pressed',item===button));
        frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('resize'));
    });
    sizes[1].click();
    $('#compact').onclick = ()=>{
        dock.hidden = !dock.hidden;
        document.body.classList.toggle('compact',!dock.hidden);
        sizes[0].click();
        if (!dock.hidden && board.mode === 'idle') $('#connection').showModal();
    };
    const inputs = [...dock.querySelectorAll(':scope > label input')];
    const sensors = $('#sensors');
    const speaker = $('#speaker');
    const sensorControls = [...sensors.querySelectorAll('input')];
    for (const input of sensorControls) {
        input.oninput = ()=>{
            if (board.mode !== 'virtual') return;
            board.sensors[input.id] = input.valueAsNumber;
            input.previousElementSibling.value = input.value+input.dataset.unit;
        };
    }
    const pcb = dock.querySelector('.pcb');
    const logo = pcb.querySelector('.touch-pad');
    const contacts=[...pcb.querySelectorAll('[data-touch]')];
    const buttons = [...pcb.querySelectorAll('button'), logo,...contacts];
    let drag;
    // Track actual pointer travel even when the displayed tilt has reached its limit.
    function shakeAxis(start, distance) {
        let peak = start, direction = 0;
        const strokes = [];
        return (position,time)=>{
            const delta = position-peak;
            if (direction && direction*delta >= 0) peak = position;
            else if (Math.abs(delta) >= distance) {
                direction = Math.sign(delta);
                peak = position;
                strokes.push(time);
                if (strokes.length > 3) strokes.shift();
                return strokes.length === 3 && time-strokes[0] <= 800;
            }
            return false;
        };
    }
    function trackShake(e) {
        const distance = Math.max(12,pcb.offsetWidth*0.08);
        drag.horizontal = shakeAxis(e.clientX,distance);
        drag.vertical = shakeAxis(e.clientY,distance);
    }
    function tilt(pitch,roll) {
        board.tilt(pitch,roll);
        pcb.style.transform = pitch || roll ?
            `perspective(850px) rotateX(${pitch/2}deg) rotateY(${roll/2}deg)` : '';
    }
    pcb.onpointerdown = e=>{
        if (board.mode !== 'virtual' || drag || e.target.closest('button,.touch-pad,[data-touch]')) return;
        drag = {id:e.pointerId,x:e.clientX,y:e.clientY};
        trackShake(e);
        pcb.setPointerCapture(e.pointerId);
    };
    pcb.onpointermove = e=>{
        if (drag?.id !== e.pointerId || board.mode !== 'virtual') return;
        if (drag.horizontal(e.clientX,e.timeStamp) || drag.vertical(e.clientY,e.timeStamp)) {
            board.shake();
            trackShake(e);
        }
        const angle = delta=>Math.round(Math.max(-60,Math.min(60,delta*180/pcb.offsetWidth)));
        tilt(angle(drag.y-e.clientY),angle(e.clientX-drag.x));
    };
    function releaseTilt() {
        drag = null;
        tilt(0,0);
    }
    pcb.onlostpointercapture = e=>{if (drag?.id === e.pointerId) releaseTilt();};
    pcb.onkeydown = e=>{
        if (board.mode !== 'virtual' || e.target !== pcb || !e.key.startsWith('Arrow')) return;
        e.preventDefault();
        tilt(e.key==='ArrowUp'?60:e.key==='ArrowDown'?-60:0,
            e.key==='ArrowRight'?60:e.key==='ArrowLeft'?-60:0);
    };
    pcb.onkeyup = e=>{if (e.key.startsWith('Arrow')) releaseTilt();};
    pcb.onblur = releaseTilt;
    window.addEventListener('blur',()=>{
        if (!board || board.mode !== 'virtual') return;
        releaseTilt();
        for (const name of board.pressed) board.press(name,false);
    });
    inputs[0].oninput = e=>board.light = +e.target.value;
    inputs[1].oninput = e=>board.temperature = +e.target.value;
    buttons.forEach(button=>{
        const press = down=>board.press(button.dataset.touch || (button===logo?'LOGO':button.textContent),down);
        button.onpointerdown = e=>{button.setPointerCapture(e.pointerId);press(true);};
        button.onlostpointercapture = button.onblur = ()=>press(false);
        button.onkeydown = e=>{if ([' ','Enter'].includes(e.key)) {e.preventDefault();press(true);}};
        button.onkeyup = ()=>press(false);
    });
    const dots = [...dock.querySelectorAll('i')];
    const labels = {idle:'○ 未接続',virtual:'🔵 仮想のみ',connecting:'🟡 同期確認中',sync:'🟢 実機同期中',lost:'🔴 接続切れ'};
    let saved = 1;
    try { saved = Number(localStorage.getItem('b2s.v3.view')) || 1; } catch {}
    layout([1,2,3,4].includes(saved) ? saved : 1, false);
    let targets;
    function refreshBoard() {
        if (!controls.isConnected) {debugging(false);return clearInterval(timer);}
        const device = vm.runtime.peripheralExtensions.microbitMore;
        if (!$('#sprite').hidden && vm.editingTarget) {
            const list = vm.runtime.targets.filter(t=>t.isOriginal).map(t=>[t.getName(),t.id]);
            if (targets !== JSON.stringify(list)) {
                targets = JSON.stringify(list);
                $('#sprite').replaceChildren(...list.map(args=>new Option(...args)));
            }
            $('#sprite').value = vm.editingTarget.id;
        }
        if (!device) return;
        if (!board) {
            connect=installUSB(device,vm,report,output);
            board = attachMore(vm,device,values=>dots.forEach((dot,i)=>dot.style.opacity=(values[i]||0)/255));
            board.simulate();
            refreshPair=simulator(classroom(vm,device,board,log),dock,pcb,log,showDock);
            refreshInputs=inputMonitor(pcb,board,device);
            debugButton.hidden=false;
            $('#link').hidden = false;
            $('#compact').hidden = view !== 3;
            for (const item of document.querySelectorAll('#layouts button')) item.hidden = false;
            if ([5,6,7,8,10].includes(saved) && view === 1) layout(saved);
        }
        board.poll();
        refreshPair();
        refreshInputs();
        $('#usb').disabled=board.mode==='connecting';
        if(board.mode==='sync') {
            const value=vm.runtime.b2s.scaleConnected()?'重量 '+vm.runtime.b2s.weight()+' g':'重量センサ 未接続';
            if($('#notice').textContent!==value) $('#notice').textContent=value;
        }
        const action=board.mode==='sync'?'USB 設定':'USB 接続';
        if($('#usb').textContent!==action) $('#usb').textContent=action;
        const virtual = board.mode === 'virtual';
        renderPorts(virtual);
        const label = labels[board.mode];
        if(board.mode==='sync' && $('#signal').textContent!==label) report('USB 接続完了（HEX '+firmwareVersion+'）。ブロックの塊をクリックして試せます。',false);
        if ($('#signal').textContent !== label) {
            $('#signal').textContent = $('#link').textContent = label;
            $('#notice').textContent = board.mode === 'sync' ? '実機入力・LEDは送信指示を表示' :
                virtual ? '金色のロゴをタッチ／ドラッグ・矢印キーで傾ける／つかんで素早く往復するとゆさぶり' : '接続状態を押して選択';
            if (board.mode === 'sync') $('#usb-outputs').hidden=false;
            else if (board.mode === 'connecting' || virtual) $('#usb-outputs').hidden=true;
            if (board.mode === 'lost' && !$('#connection').open) $('#connection').showModal();
        }
        if (sensors.hidden && virtual) {
            for (const input of sensorControls) {
                input.value = board.sensors[input.id];
                input.oninput();
            }
        }
        sensors.hidden = !virtual;
        speaker.hidden = !virtual || !board.tone;
        if (!speaker.hidden) {
            const status = vm.runtime.audioEngine.audioContext.state === 'running' ?
                '♪ '+board.tone : '音声を有効にするには実行を押してください';
            if (speaker.value !== status) speaker.value = status;
        }
        if (!virtual && (drag || pcb.style.transform)) releaseTilt();
        pcb.tabIndex = logo.tabIndex = virtual ? 0 : -1;
        logo.setAttribute('aria-disabled',String(!virtual));
        buttons.forEach(button=>{
            if (button.dataset.touch) {
                button.tabIndex=virtual?0:-1;
                button.classList.toggle('pressed',board.pressed.has(button.dataset.touch));
                return;
            }
            button.disabled = !virtual;
            button.classList.toggle('pressed',button===logo ? device.isTouched('LOGO') : device.isButtonPressed(button.textContent));
        });
        inputs.forEach((input,i)=>{
            input.disabled = !virtual;
            input.value = i ? board.temperature : board.light;
            const value = i ? board.temperature+'℃' : Math.round(board.light*1000/255)/10+'%';
            if (input.previousElementSibling.value !== value) input.previousElementSibling.value = value;
        });
    }
    const timer = setInterval(refreshBoard,100);
    vm.runtime.on('EXTENSION_ADDED',refreshBoard);
    installPickers(native.getController().ScratchBlocks);
    loadStandard(vm);
    refreshBoard();
}
