const names={off:'OFF',auto:'自動',analog:'アナログ',digital:'デジタル',touch:'タッチ'};
const colors=['#ff9287','#5ddfc2','#94baff'];
const format=(mode,n)=>mode==='touch'?(n?'ON':'OFF'):String(n);

export function virtualPin(board,pin,request) {
    if(request==='off') return {};
    const state=board.signal(pin), port=board.ports[pin];
    if(state.level!=null || state.angle!=null) return {status:'出力中'};
    if(['distance','echo'].includes(port.part)) return {status:'距離計測中'};
    const pressed=board.pressed.has('P'+pin);
    let mode=request;
    if(request==='auto') {
        mode='touch';
        if(port.part==='pir' || (state.input!=null && !pressed) || state.pull || state.watch) mode='digital';
        if(port.part==='soil' || performance.now()-state.analogAt<500) mode='analog';
    }
    return {mode,value:mode==='touch'?Number(pressed):mode==='analog'?board.analog(pin):Number(board.high(pin))};
}

export function axis(rows,zoom) {
    let low=1023, high=0;
    if(zoom) for(const row of rows) {
        if(row.mode!=='analog' && row.points.length) return [0,1023];
        for(const [,v] of row.points) {
            low=Math.min(low,Math.round(v*1023));
            high=Math.max(high,Math.round(v*1023));
        }
    }
    if(low>high) return [0,1023];
    const padding=Math.max(8,Math.ceil((high-low)/10));
    return [Math.max(0,low-padding),Math.min(1023,high+padding)];
}

function plot(canvas,rows,now,zoom) {
    const width=canvas.clientWidth, height=canvas.clientHeight;
    if(!width || !height) return;
    const ratio=Math.min(2,window.devicePixelRatio);
    if(canvas.width!==Math.round(width*ratio) || canvas.height!==Math.round(height*ratio)) {
        canvas.width=Math.round(width*ratio);
        canvas.height=Math.round(height*ratio);
    }
    const ctx=canvas.getContext('2d');
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,width,height);
    const x=t=>32+(width-40)*(1-(now-t)/30000);
    const [low,high]=axis(rows,zoom);
    const y=v=>9+(height-37)*(high-v*1023)/(high-low);
    ctx.font='10px system-ui';
    ctx.fillStyle='#b3c5dc';
    ctx.strokeStyle='#334860';
    ctx.beginPath();
    for(const n of [low,Math.round((low+high)/2),high]) {
        ctx.fillText(String(n),2,y(n/1023)+3);
        ctx.moveTo(32,y(n/1023));ctx.lineTo(width-8,y(n/1023));
    }
    for(const s of [30,20,10,0]) {
        const left=x(now-s*1000);
        ctx.moveTo(left,y(0));ctx.lineTo(left,y(1));
        ctx.fillText(s?s+'秒前':'現在',left-(s?16:20),height-8);
    }
    ctx.stroke();
    for(const row of rows) {
        ctx.strokeStyle=row.color;
        ctx.lineWidth=2;
        ctx.beginPath();
        let last;
        for(const [time,n] of row.points) {
            const px=x(time), py=y(n);
            if(!last || time-last>350) ctx.moveTo(px-1,py);
            ctx.lineTo(px,py);
            last=time;
        }
        ctx.stroke();
    }
}

export function inputMonitor(pcb,board,device) {
    const panel=document.createElement('details');
    panel.id='input-monitor';
    panel.innerHTML='<summary>入力モニター</summary><div class="pin-traces"></div>'+
        '<canvas aria-label="直近30秒の入力値"></canvas>'+
        '<label><input type="checkbox"> アナログの変化を拡大</label>'+
        '<small>アナログ 0〜1023（ブロックは %）<br>デジタル・タッチは下端が0、上端が1</small>'+
        '<div><button type="button">一時停止</button> <button type="button">リセット</button></div>'+
        '<small>P0をアナログにして、金色の端子に指で触れてみよう。未接続でも値は揺れます。確実な接触判定にはタッチを選びます。</small>';
    pcb.after(panel);
    const canvas=panel.querySelector('canvas');
    const zoom=panel.querySelector('input');
    let plottedAt=0;
    zoom.onchange=()=>plot(canvas,rows,plottedAt,zoom.checked);
    const [pause,reset]=panel.querySelectorAll('button');
    function clear(row) {
        row.points=[];
        row.mode=null;
        row.min=Infinity;
        row.max=-Infinity;
        row.current.textContent='—';
        row.range.textContent='';
    }
    const rows=colors.map((color,pin)=>{
        const line=document.createElement('div');
        line.style.setProperty('--trace',color);
        line.innerHTML='<b>P'+pin+'</b><select aria-label="P'+pin+' 計測方法"></select><output></output><small></small>';
        panel.querySelector('.pin-traces').append(line);
        const [,select,current,range]=line.children;
        for(const [key,name] of Object.entries(names)) select.add(new Option(name,key));
        const row={select,current,range,color,pin};
        clear(row);
        select.onchange=()=>{
            link?.resetMonitor(pin,select.value);
            clear(row);
            refresh();
        };
        return row;
    });
    let link,source,active=false,paused=false;
    function release() {
        if(active) for(const row of rows) link?.releaseTouch(row.pin);
        active=false;
    }
    function refresh() {
        const next=board.mode==='sync'?device._ble:null;
        if(source!==board.mode || link!==next) {
            release();
            source=board.mode;
            link=next;
            rows.forEach(clear);
            for(const row of rows) {
                row.select.disabled=false;
                row.select.value='off';
            }
            paused=false;
            pause.textContent='一時停止';
        }
        if(!panel.open || !panel.getClientRects().length || document.hidden || paused) {
            release();
            return;
        }
        active=true;
        const now=performance.now();
        for(const row of rows) {
            const {pin,select,current,range,points}=row;
            const request=select.value;
            if(request==='off') continue;
            const {mode,value,status}=source==='virtual'?virtualPin(board,pin,request):
                link?.monitorPin(pin,request) ?? {status:'未接続'};
            while(points.length && now-points[0][0]>30000) points.shift();
            if(!Number.isFinite(value)) {
                current.textContent=status || '—';
                continue;
            }
            if(mode!==row.mode) clear(row);
            row.mode=mode;
            row.points.push([now,value/(mode==='analog'?1023:1)]);
            row.min=Math.min(row.min,value);
            row.max=Math.max(row.max,value);
            current.textContent=format(mode,value);
            const label=mode==='analog'?'アナログ '+Math.round(value*1000/1024)/10+'%':names[mode];
            range.textContent=label+'　最小 '+format(mode,row.min)+'　最大 '+format(mode,row.max);
        }
        plottedAt=now;
        plot(canvas,rows,now,zoom.checked);
    }
    refresh();
    panel.ontoggle=refresh;
    document.addEventListener('visibilitychange',refresh);
    pause.onclick=()=>{
        paused=!paused;
        pause.textContent=paused?'再開':'一時停止';
        for(const row of rows) row.select.disabled=paused;
        refresh();
    };
    reset.onclick=()=>{
        for(const {pin,select} of rows) link?.resetMonitor(pin,select.value);
        rows.forEach(clear);
        plot(canvas,rows,performance.now());
        refresh();
    };
    return refresh;
}
