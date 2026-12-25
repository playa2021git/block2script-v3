// Runtime observations only. Never evaluate a reporter to populate the panel.
const checks=new Set(['control_if','control_if_else','control_wait_until','control_repeat_until','control_while']);
const inputs=/^(sensing_|microbitMore_(get|is)|microbit_(get|is)|b2ssonar_(near|far|valid|distance)|b2sscale_(weight|connected)|b2sradio_(number|text|name|value|strength)|tm2scratch_(get|is|image|sound)|data_(variable|itemoflist))/;
const outputs=/^(microbitMore_(setDigitalOut|setAnalogOut|setServo|display|play|stop|send)|microbit_display|b2sradio_send|b2smusic_|sound_(play|stop)|looks_(say|think)|music_play)/;
const names={
    event_whenflagclicked:'緑の旗が押されたとき',control_if:'もし',control_if_else:'もし／でなければ',
    control_forever:'ずっと',control_repeat:'繰り返す',control_wait_until:'まで待つ',
    control_repeat_until:'まで繰り返す',control_wait:'秒待つ',data_setvariableto:'変数を設定',
    data_changevariableby:'変数を変更',looks_say:'言う',looks_sayforsecs:'秒言う',
    operator_gt:'＞',operator_lt:'＜',operator_equals:'＝',operator_and:'かつ',operator_or:'または',
    operator_not:'ではない',microbitMore_getAnalogValue:'アナログレベル',microbitMore_displayMatrix:'パターンを表示',
    microbitMore_playTone:'音を鳴らす',b2sradio_whenNumber:'数値を受信',b2sradio_whenValue:'名前と数値を受信',
    b2sradio_whenString:'文字列を受信',b2sradio_sendNumber:'数値を送信',tm2scratch_whenReceived:'画像ラベルを受信'
};
const truth=v=>typeof v==='string'?v!=='' && v!=='0' && v.toLowerCase()!=='false':!!v;
const display=v=>typeof v==='boolean'?(v?'真':'偽'):typeof v==='number'||typeof v==='string'?String(v).slice(0,48):'';
export function createTrace(runtime) {
    let index,started,observer;
    const rows=[], history=[];
    const log=(text,group='event')=>{
        history.push({seconds:((performance.now()-started)/1000).toFixed(1),text,group});
        if(history.length>300) history.shift();
    };
    function scan(labelFor,reset=false) {
        const old=index;
        index=new WeakMap();
        rows.length=0;
        for(const target of runtime.targets) {
            if(!target.isOriginal) continue;
            const blocks=target.blocks, map=new Map();
            index.set(blocks,map);
            for(const block of Object.values(blocks._blocks)) {
                const {id,opcode}=block;
                if(block.shadow || !opcode || opcode==='procedures_prototype') continue;
                const group=runtime.getIsHat(opcode)?'event':checks.has(opcode)?'condition':
                    inputs.test(opcode)?'input':outputs.test(opcode)?'output':'other';
                const prev=old?.get(blocks)?.get(id);
                const row=!reset && prev?.opcode===opcode ? prev :
                    {id,opcode,group,count:0,yes:0,errors:0,clicks:0,value:''};
                row.target=target;
                row.title=labelFor(target,id) || (Object.hasOwn(names,opcode)?names[opcode]:opcode);
                map.set(id,row);
                rows.push(row);
            }
        }
    }
    function record(thread,id,opcode,value,condition,failed) {
        if(!thread.target) return;
        const row=index.get(thread.target.blocks)?.get(id);
        if(!row || row.opcode!==opcode) return;
        if(failed) {
            row.errors++;
            if(row.errors===1) log(row.title+' の処理に失敗',row.group);
            return;
        }
        if(row.group==='event' && thread.stackClick) {
            row.clicks++;
            log(row.title+' をクリック実行');
            return;
        }
        row.count++;
        const previous=row.value;
        if(row.group==='condition') {
            const pass=truth(condition);
            if(pass) row.yes++;
            row.value=pass?'成立':'不成立';
        } else row.value=display(value);
        const now=performance.now();
        if(row.group==='other') return;
        if(row.count>1 && row.group!=='event') {
            if(row.group==='condition' && previous===row.value) return;
            if(row.group==='input' && (row.logged===row.value || now-row.time<250)) return;
            if(row.group==='output' && now-row.time<1000) return;
        }
        row.time=now;
        row.logged=row.value;
        log(row.target.getName()+' · '+row.title+' '+(row.group==='event'?'起動':row.group==='output'?'実行':row.value),row.group);
    }
    function listen(on) {
        if(observer && runtime.b2sTrace===observer) delete runtime.b2sTrace;
        observer=null;
        if(on) {
            // A new identity prevents promises from an earlier session being counted.
            observer=(...args)=>record(...args);
            runtime.b2sTrace=observer;
        }
    }
    function reset(labelFor,on) {
        history.length=0;
        started=performance.now();
        scan(labelFor,true);
        listen(on);
    }
    return {rows,history,scan,reset,listen,log};
}
