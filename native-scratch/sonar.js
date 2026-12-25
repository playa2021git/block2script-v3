// The existing HEX timestamps the Echo pulse on the board, not in the browser.
export function sonar(runtime,device,board,log) {
    let session;
    function stop() {
        const s=session;
        if(!s) return;
        session=null;
        clearInterval(s.timer);
        if(s.link) {
            s.link.sonar=null;
            s.link.command([37,s.echo,0]);
            s.link.command([33,s.trig,0]);
        }
    }
    for(const event of ['PROJECT_STOP_ALL','PROJECT_LOADED','RUNTIME_DISPOSED']) runtime.on(event,stop);
    function current(s) {
        return s.link ? board.mode==='sync' && device._ble===s.link && s.link.isConnected() :
            board.mode==='virtual' && board.ports[0].part==='distance';
    }
    function start(trig,echo) {
        stop();
        if(![trig,echo].every(p=>/^P[012]$/.test(p)) || trig===echo) {
            log('Trig と Echo は別の端子にしてください。',false);
            return;
        }
        if(board.mode==='virtual') {
            if(trig!=='P0'||echo!=='P1') {
                log('仮想基板では Trig P0・Echo P1 を使います。',false);
                return;
            }
            if(['auto','none'].includes(board.ports[0].part) && board.ports[0].angle===null)
                board.selectPart(0,'distance');
            if(board.ports[0].part!=='distance') {
                log('仮想基板の P0・P1 を空けてください。',false);
                return;
            }
            session={};
            return;
        }
        const link=device._ble;
        if(board.mode!=='sync' || !link?.isConnected()) {
            log('USBで接続するか、仮想基板を選んでください。',false);
            return;
        }
        const s={link,trig:Number(trig[1]),echo:Number(echo[1]),cm:0};
        s.receive=bytes=>{
            if(!s.waiting || bytes[0]!==s.echo || bytes[1]!==4 || performance.now()-s.sent>110) return;
            s.waiting=false;
            const us=new DataView(bytes.buffer,bytes.byteOffset).getUint32(2,true);
            s.cm=us>=116 && us<=23200 ? Math.round(us/5.8)/10 : 0;
        };
        s.stop=stop;
        session=link.sonar=s;
        s.configuring=true;
        link.command([36,s.echo,0]);
        link.command([37,s.echo,2]);
        link.command([33,s.trig,0]);
        s.configuring=false;
        // Never accumulate triggers when USB is slow or the tab is suspended.
        s.timer=setInterval(async()=>{
            if(!current(s)) return stop();
            if(s.waiting) s.cm=0;
            if(s.busy) return;
            s.busy=s.waiting=true;
            s.sent=performance.now();
            await link.trigger(s.trig);
            s.busy=false;
        },125);
    }
    function read() {
        const s=session;
        if(!s || !current(s)) return 0;
        if(s.link) return performance.now()-s.sent<240 ? s.cm : 0;
        const cm=Number(board.ports[0].value);
        return cm>=2 && cm<=400 ? cm : 0;
    }
    return {start,stop,read};
}
