import {createTrace} from './debug-store.js';
const groups={event:'起動',input:'入力',condition:'判断',output:'出力',other:'その他の処理'};
const modes={virtual:'仮想基板',idle:'未接続',connecting:'接続中',sync:'実機同期中',lost:'接続切れ'};
const text=(node,value)=>{if(node.textContent!==value) node.textContent=value;};

export function debugPanel(native,dock,usb,toggleStage) {
    const {vm}=native, runtime=vm.runtime;
    const panel=document.createElement('section');
    panel.id='debug-panel';
    panel.hidden=true;
    panel.setAttribute('aria-label','動作チェック');
    dock.before(panel);
    panel.innerHTML=`
      <div class="debug-head">
        <div><strong>動作チェック</strong><span></span></div>
        <nav><button aria-pressed="true">診断</button><button aria-pressed="false">記録</button><button>実行画面へ</button></nav>
        <div><button>記録を一時停止</button><button>リセット</button></div>
      </div>
      <div class="debug-scroll">
        <div class="debug-status"></div>
        <div class="debug-tip"></div>
        <div class="debug-groups"></div>
        <div class="debug-history" hidden>
          <select aria-label="記録の種類"><option value="">すべて</option></select>
          <button>記録をコピー</button><ol></ol></div>
      </div>`;
    const find=s=>panel.querySelector(s);
    const [summary,history,stage,pause,reset,copy]=panel.querySelectorAll('button');
    const filter=find('select');
    const entries=()=>trace.history.filter(e=>!filter.value || filter.value===e.group);
    filter.onchange=()=>{find('ol').latest=null;render();};
    const sections={};
    for(const [key,title] of Object.entries(groups)) {
        if(key!=='other') filter.add(new Option(title,key));
        const group=document.createElement('details');
        group.open=key!=='other';
        group.innerHTML='<summary></summary><div></div>';
        group.firstChild.textContent=title;
        find('.debug-groups').append(group);
        sections[key]=group;
    }
    let trace,timer,paused=false,showStage=false,dirty=false,run='',revision=0,highlight;
    const workspace=()=>native.getController()?.workspace;
    function label(target,id) {
        if(target!==vm.editingTarget) return '';
        const block=workspace()?.getBlockById(id);
        if(!block) return '';
        // Avoid including the entire substack in the title of a condition.
        if(block.type==='event_whenflagclicked') return '';
        return block.inputList.filter(i=>!String(i.name).startsWith('SUBSTACK')).map(i=>{
            const child=i.connection?.targetBlock();
            return [...i.fieldRow.map(f=>f.getText()),child?.toString(42)].filter(Boolean).join(' ');
        }).join(' ').trim().slice(0,70);
    }
    function jump(row) {
        const token=++revision;
        if(vm.editingTarget!==row.target) vm.setEditingTarget(row.target.id);
        let tries=0;
        function focus() {
            if(!trace || token!==revision) return;
            const ws=workspace(), block=ws?.getBlockById(row.id);
            if(!block || !ws.getParentSvg().getClientRects().length) {
                if(++tries<30) requestAnimationFrame(focus);
                else text(find('.debug-tip'),'コードタブを開き、対象のブロックを確認してください。');
                return;
            }
            highlight?.classList.remove('b2s-debug-focus');
            ws.centerOnBlock(row.id);
            highlight=block.getSvgRoot();
            highlight?.classList.add('b2s-debug-focus');
            setTimeout(()=>{if(token===revision) highlight?.classList.remove('b2s-debug-focus');},2200);
        }
        requestAnimationFrame(focus);
    }
    function populate() {
        for(const group of Object.values(sections)) {
            group.lastChild.replaceChildren();
            group.hidden=true;
        }
        for(const row of trace.rows) {
            const button=document.createElement('button');
            button.className='debug-row';
            button.innerHTML='<small></small><span></span><b></b>';
            button.title='ブロックを表示';
            button.firstChild.textContent=row.target.getName();
            button.children[1].textContent=row.title;
            button.onclick=()=>jump(row);
            const section=sections[row.group];
            section.hidden=false;
            section.lastChild.append(button);
            row.button=button;
        }
        dirty=false;
    }
    function init() {
        trace.reset(label,!paused);
        populate();
        copy.textContent='記録をコピー';
    }
    function render() {
        if(!trace) return;
        if(dirty && !paused) {trace.scan(label);populate();}
        const unit=runtime.b2s, mode=unit?.board.mode;
        const running=runtime.threads.some(t=>!t.updateMonitor && t.stack.length);
        const info=[modes[mode] || '基板準備中',running?'スクリプト実行中':run];
        if(mode==='sync') info.push(usb());
        if(unit?.listening) info.push('無線待受中　作品受信 '+unit.received+' 件');
        text(find('.debug-status'),info.filter(Boolean).join('\n'));
        text(find('.debug-head span'),paused?'一時停止中':'● 記録中');
        const rows=trace.rows;
        const hint=rows.some(r=>r.errors)?'処理に失敗したブロックを確認しよう。':
            rows.some(r=>r.group==='condition' && r.count && !r.yes)?'一度も成立していない条件があります。入力値と条件を比べてみよう。':
            rows.some(r=>r.count)?'項目を押すとブロックの場所を表示します。出力回数は命令の実行回数です。':
            '緑の旗やブロックを押して試そう。ここを開いてからの実行を記録します。';
        text(find('.debug-tip'),hint);
        if(!find('.debug-history').hidden) {
            const list=find('ol');
            const latest=trace.history.at(-1);
            if(latest!==list.latest) {
                list.latest=latest;
                list.replaceChildren(...entries().reverse().map(entry=>{
                    const li=document.createElement('li');
                    li.textContent=entry.seconds+'秒　'+entry.text;
                    return li;
                }));
            }
            return;
        }
        for(const row of rows) {
            const {count,group,value,yes,button,errors,clicks}=row;
            const status=errors?'error':!count?'idle':group==='condition' && !yes?'check':'ran';
            if(button.dataset.state!==status) button.dataset.state=status;
            let result=count+'回';
            if(group==='condition' && count) result='成立 '+yes+'回 ／ 不成立 '+(count-yes)+'回　直近 '+value;
            else if(group==='event') result=(count?'起動 '+count+'回':'起動 0回')+(clicks?'　手動 '+clicks+'回':'');
            else if(count && value) result+='　直近 '+value;
            text(button.lastChild,result+(errors?'　失敗 '+errors+'回':''));
        }
    }
    function tab(show) {
        summary.setAttribute('aria-pressed',!show);
        history.setAttribute('aria-pressed',show);
        find('.debug-groups').hidden=show;
        find('.debug-history').hidden=!show;
        find('.debug-scroll').scrollTop=0;
        render();
    }
    summary.onclick=()=>tab(false);
    history.onclick=()=>tab(true);
    stage.onclick=()=>{
        showStage=!showStage;
        toggleStage(showStage);
        stage.textContent=showStage?'基板へ':'実行画面へ';
    };
    pause.onclick=()=>{
        paused=!paused;
        trace.listen(!paused);
        pause.textContent=paused?'記録を再開':'記録を一時停止';
        render();
    };
    reset.onclick=()=>{init();render();};
    copy.onclick=async()=>{
        try {
            await navigator.clipboard.writeText(entries().map(e=>e.seconds+'秒　'+e.text).join('\n'));
            copy.textContent='コピーしました';
        } catch {copy.textContent='コピーできませんでした';}
    };
    const mark=()=>{dirty=true;};
    const loaded=()=>{run='';init();};
    const start=()=>{run='緑の旗 実行済み';if(!paused) trace.log('緑の旗で開始');};
    const stop=()=>{
        run='停止操作済み';
        trace.listen(!paused);
        // Green flag synchronously stops old threads before PROJECT_START.
        const session=trace;
        queueMicrotask(()=>{
            if(trace===session && !paused && run==='停止操作済み') trace.log('全体を停止');
        });
    };
    const events=[[runtime,'PROJECT_CHANGED',mark],[vm,'workspaceUpdate',mark],
        [runtime,'PROJECT_LOADED',loaded],[runtime,'PROJECT_START',start],[runtime,'PROJECT_STOP_ALL',stop]];
    return enabled=>{
        if(enabled===!!trace) return;
        panel.hidden=!enabled;
        if(enabled) {
            filter.value='';
            trace=createTrace(runtime);
            paused=false;
            run='';
            pause.textContent='記録を一時停止';
            init();
            tab(false);
            for(const [bus,name,fn] of events) bus.on(name,fn);
            timer=setInterval(render,250);
        } else {
            for(const [bus,name,fn] of events) bus.removeListener(name,fn);
            clearInterval(timer);
            trace.listen(false);
            trace=null;
            revision++;
            highlight?.classList.remove('b2s-debug-focus');
            highlight=null;
            if(showStage) stage.click();
            for(const group of Object.values(sections)) group.lastChild.replaceChildren();
            find('ol').replaceChildren();
            find('ol').latest=null;
        }
    };
}
