import {setupLayouts} from './layout.js';
import {firmwareVersion} from './usb.js';
import './style.css';
import {extensionRegistry,loadedExtensions} from './extension-registry.js';
import {buildSpecification,buildRepairRequest,diagnoseEnvironment} from './lesson-tools.js';
import {APP_NAME,DSL_NAME,EDITOR_BASE,SCRIPT_LIMITS} from './config.js';
document.title = `${APP_NAME} | Blocks ⇄ Script`;
import {exportCode,exportCodeWithMap,compileCode,applyGraph} from './bridge.js';
import {planReset,commitGraph,undoGraph,assertPreview,studentError} from './safety.js';
import {planReferences,withWorkspaceReferenceIds} from './references.js';
import {datedFilename} from './filenames.js';
import {RecoveryStore,captureDrafts,mapDrafts} from './recovery.js';
import {EditorView,keymap} from '@codemirror/view';
import {EditorState} from '@codemirror/state';
import {javascript} from '@codemirror/lang-javascript';
import {basicSetup} from 'codemirror';
import {correspondenceField,connectCorrespondence} from './correspondence.js';
import {HighlightStyle,syntaxHighlighting,foldEffect,unfoldAll} from '@codemirror/language';
import {tags} from '@lezer/highlight';
const $=s=>document.querySelector(s);
$('#app').innerHTML=`<header><span class="brand">${APP_NAME}</span><button id="independent" title="Block2ScriptはオープンソースのScratchエディターを基にした独立した教育用プロジェクトです。Scratch Foundationの公式製品・公認製品ではありません。">非公式 / Independent</button><span class="native">${EDITOR_BASE}基盤 · Blocks ⇄ Script</span><div class="actions"><button id="undo">コード反映を戻す</button><button id="recover">復旧</button><button id="toggle">パネルを隠す</button><button id="diagnose">授業前診断</button><button id="help">使い方</button></div></header><main><iframe id="scratch-frame" src="${import.meta.env.BASE_URL}stretch3-dist/index.html" title="${EDITOR_BASE}エディター" allow="microphone; camera; autoplay"></iframe><div id="resize" role="separator" aria-label="コードパネルの幅" aria-orientation="vertical" tabindex="0"></div><aside id="panel"><div class="panel-head"><b class="js">Script</b><b>${DSL_NAME}</b><button id="validate">検証</button><button id="apply" disabled>Scratchへ反映</button></div><div id="mode-controls"><label>使い方 <select id="mode"><option value="student">生徒モード</option><option value="teacher">先生・開発モード</option></select></label><label><input id="auto-sync" type="checkbox" disabled>自動反映</label></div><div id="target">Scratchを読み込み中…</div><div id="editor"></div><div id="preview" hidden></div><div id="status" role="status">本物のScratchエディターを起動しています</div><div id="backup-status" role="status">自動保存を準備しています</div><div class="panel-foot">Scratchで編集 ⇄ コードで編集<br><span id="mode-help">貼り付け → 検証 → 反映。実行は緑の旗。</span><br><button id="demo">連動サンプルを追加</button> <button id="verify">往復を検証</button> <button id="metadata">メタ情報を表示</button> <button id="save-code">コードを保存</button> <button id="load-code">コードを開く</button><input id="code-file" type="file" accept=".b2s,.txt" hidden><button id="copy-repair" hidden>AIへの修正依頼をコピー</button></div><details id="save-scope"><summary>保存されるデータ</summary><p>.sb3：反映済みのブロック、スプライト、衣装、音、変数・リスト、拡張のブロックと設定を保存します。</p><p>.b2s：「コードを保存」で現在のスプライトのScriptを保存します。未反映コードは.sb3には入りません。</p><p>自動保存：作品全体と未反映コードを、このブラウザー・このアドレスに直近10世代保存します。「復旧」で戻せます。</p><p>別途保存：ML2Scratchの学習データ、TM2Scratchなどの外部モデル本体、実機の状態。外部モデルURLはブロックに保存されます。音声合成・翻訳は実行時に外部サービスへの通信が必要です。</p></details><details id="api"><summary>AI用の命令一覧・仕様</summary><button id="copy-guide">AI用仕様をコピー</button><button id="save-spec">仕様JSONを保存</button><pre id="api-list"></pre></details></aside></main><dialog id="help-dialog"><button class="close" id="close-help">閉じる</button><h2>${EDITOR_BASE}のブロックとScriptをつなぐ</h2>${import.meta.env.VITE_PUBLIC_BUILD?'<p>Chromebook 実機テスト版 · V3 <a href="source/index.html" target="_blank" rel="noopener">対応ソース</a> · <a href="licenses/THIRD_PARTY_NOTICES.md" target="_blank" rel="noopener">第三者ライセンス</a></p>':''}<h3>画像ラベルで動かすには</h3><p>拡張機能で TM2Scratch を追加してから検証します。「画像ラベルの○○を受け取ったとき」の名前には、学習したクラス名を正確に入れます。モデルを読み込む前の名前は文字入力欄になります。緑の旗でカメラと分類を開始します。</p><h3>micro:bit V2 を使ってみよう</h3>
<p>左上の画面選択から⑤～⑧と⑩で仮想基板を表示します。⑩ 全部入りではブロック・実行・Script・基板を並べて確認できます。Scriptの左端をドラッグして幅を調整できます。画面が狭いときは横にスクロールしてください。無線の命令があるともう1台が現れます。緑の旗で両方を実行し、片方の A を押してみましょう。実機は1人1台を USB で接続します。重量センサは仮想基板のチェックを入れて荷重を調節できます。</p>
<p><a href="${import.meta.env.BASE_URL}examples/music.sb3" download>アイコンと音楽の作品</a> ／ <a href="${import.meta.env.BASE_URL}examples/radio.sb3" download>無線の作品</a> ／ <a href="${import.meta.env.BASE_URL}examples/scale.sb3" download>重量の作品</a> ／ <a href="${import.meta.env.BASE_URL}examples/io.sb3" download>LED と音の作品</a> ／ <a href="${import.meta.env.BASE_URL}examples/outputs.sb3" download>1台で出力をテスト</a> ／ <a href="${import.meta.env.BASE_URL}firmware/B2SV3.hex?v=${firmwareVersion}" download>先生用の共通 HEX ${firmwareVersion}</a></p>
<p>${DSL_NAME}は、JavaScript風の記法でブロックを表現する${APP_NAME}専用のテキスト記法です。</p><p>${APP_NAME}はScratch EditorとStretch3のオープンソース実装を基盤とする非公式プロジェクトです。各名称・商標は各権利者に帰属します。Block2ScriptはオープンソースのScratchエディターを基にした独立した教育用プロジェクトです。Scratch Foundationの公式製品・公認製品ではありません。</p><p>Block2Script is an independent educational project based on the open-source Scratch editor. It is not an official Scratch product and is not affiliated with or endorsed by the Scratch Foundation.</p><p>左は${EDITOR_BASE}のエディター・VM・ブロック・ペイントを読み込んだものです。衣装や音、複数スプライト、独自ブロック、Scratchの拡張機能もScratch自身が管理・実行します。</p><p>作品の読込・保存は左の「ファイル」メニュー、拡張追加は左下の拡張ボタンを使います。ブロックを選ぶと対応コードが青く光り、コードをクリックすると対応ブロックが光ります。未反映コードの編集中は誤対応を避けるためハイライトを解除します。</p><p>右のコードは、現在選択しているスプライトのブロックを表します。Scratchのブロックを変更するとコードが更新され、必要な変数・リストは「検証」に作成予定を表示し、「Scratchへ反映」で自動作成します。生徒モードでは「検証」で対象と変更内容を確認した後、「Scratchへ反映」を押します。先生・開発モードでは自動反映を選べます。</p><pre>scratch.script({x: 40, y: 40}, () => {\n  scratch.event_whenflagclicked({});\n  scratch.motion_movesteps({STEPS: 50});\n  scratch.control_repeat({TIMES: 10,\n    SUBSTACK: () => {\n      scratch.motion_turnright({DEGREES: 15});\n      scratch.control_wait({DURATION: 0.1});\n    }\n  });\n});</pre><p>命令名・入力名はScratch本体の定義を使います。<code>scratch.operator_add({NUM1: 10, NUM2: 20})</code> のようにレポーターを入力に入れられます。拡張機能のブロックも、読み込まれた定義を命令一覧へ追加します。</p><p>「AI用仕様をコピー」の内容をAIへ渡し、生成されたコードを右に貼り付け、「検証」で確認してから「Scratchへ反映」を押します。AIの自動呼び出しはまだ接続していません。既存の <code>/*@scratch ...*/</code> コメントはブロックIDやシャドー・独自ブロックの情報です。普段は折りたたんでいます。</p><p>貼り付け後にScript欄の行数と文字数を表示します。保存した.b2sは「コードを開く」で読み込めます。</p><p>入力途中や未対応のJavaScript構文では最後のブロックを残します。コードが不正な間はScratch側からコードを上書きしません。スプライトを切り替えても編集中のコードをスプライト別に保持します。コードを反映すると実行中のスクリプトは停止します。</p><p class="warning">Scratch全機能の双方向編集を目指す開発版です。任意のJavaScriptの関数・ライブラリ・文法をScratchへ変換するものではありません。ブロック定義に対応する呼び出し形式を使います。ハードウェア拡張や一部特殊な独自ブロックは別途実機検証が必要です。公式Scratchサイトのログイン・共有・クラウド変数サービスは接続していません。</p><details id="extension-information"><summary>拡張の保存範囲・通信・機器</summary><div id="extension-information-list"></div></details></dialog>`;
let studentMode=true,preview=null,repairText="",repairOpcodes=[];
const recoveryStore=new RecoveryStore();
let checkpointQueue=Promise.resolve(),backupTimer,revision=0,savedRevision=0,restoring=false,operationBusy=false,connectedVM;
let vm,native,controller,currentId,base={},updating=false,dirty=false,timer,changeTimer,undoStack=[],schemaCache=new Map(),drafts=new Map();
function setScriptReady(ready){
 $('#editor').inert=!ready;
 for(const control of document.querySelectorAll('#validate, #demo, #verify, #save-code, #load-code, #copy-guide, #save-spec, #mode')){
  control.disabled=!ready;
 }
}
setScriptReady(false);
const editorExtensions=[basicSetup,correspondenceField,EditorView.domEventHandlers({click:event=>{correspondence.click(event);return false;}}),javascript(),EditorView.lineWrapping,syntaxHighlighting(HighlightStyle.define([{tag:tags.keyword,color:'#c6a0f6'},{tag:tags.string,color:'#a6da95'},{tag:tags.number,color:'#f5a97f'},{tag:tags.comment,color:'#75839e'},{tag:tags.function(tags.variableName),color:'#8bd5ff'}])),EditorView.theme({'&':{backgroundColor:'#182030',color:'#e2e8f0'},'.cm-scroller':{fontFamily:'Consolas,monospace',fontSize:'14px',lineHeight:'1.75'},'.cm-gutters':{backgroundColor:'#182030',color:'#71809b',border:0},'.cm-activeLine':{backgroundColor:'#ffffff08'},'.cm-activeLineGutter':{backgroundColor:'#ffffff08'},'.cm-selectionBackground, &.cm-focused .cm-selectionBackground':{backgroundColor:'#4c4674'},'.cm-cursor':{borderLeftColor:'#c6a0f6'}},{dark:true}),keymap.of([{key:'Mod-Enter',run:()=>{studentMode?validate():apply();return true;}}]),EditorView.updateListener.of(onScriptEdit)];
const editor=new EditorView({state:EditorState.create({extensions:editorExtensions}),parent:$('#editor')});
const correspondence=connectCorrespondence({editor,getNative:()=>native,isDirty:()=>dirty,getTargetId:()=>currentId});
function withWorkspaceEventsPaused(action){
 const events=native.getController().ScratchBlocks.Events;events.disable();
 try{return action();}finally{events.enable();}
}
function generateCode(target){checkDraftRadio();const mapping=exportCodeWithMap(base,target.blocks._scripts,target.id);setCode(mapping.code);correspondence.update(mapping);}
function status(text,kind='ok'){$('#status').textContent=text;$('#status').dataset.kind=kind;}
function setCode(source){
 correspondence.clear();
 // Live drafts carry their own undo history. Recovered files contain only text.
 if(source instanceof EditorState){
  editor.setState(source);
 }else{
  editor.setState(EditorState.create({doc:source,extensions:editorExtensions}));
  foldMetadata();
 }
}
function foldMetadata(){const source=editor.state.doc.toString();const effects=[...source.matchAll(/\/\*@scratch [\s\S]*?\*\//g)].map(m=>foldEffect.of({from:m.index+2,to:m.index+m[0].length-2}));if(effects.length)editor.dispatch({effects});}
function refresh(){
 if(!vm?.editingTarget)return;
 if($('#editor').inert)setScriptReady(true);
 const target=vm.editingTarget;let changed=false;
 if(currentId!==target.id){
  invalidatePreview();clearTimeout(timer);
  repairText='';repairOpcodes=[];$('#copy-repair').hidden=true;
  if(dirty&&currentId)drafts.set(currentId,editor.state);
  currentId=target.id;schemaCache.clear();dirty=drafts.has(currentId);base=structuredClone(target.blocks._blocks);
  if(dirty){
   checkDraftRadio();setCode(drafts.get(currentId));status('未反映のコードがあります。「検証」で確認してください','pending');
  }else generateCode(target);
  changed=true;
 }
 else if(!dirty){base=structuredClone(target.blocks._blocks);const mapping=exportCodeWithMap(base,target.blocks._scripts,target.id);if(editor.state.doc.toString()!==mapping.code){setCode(mapping.code);changed=true;}correspondence.update(mapping);}
 if(preview&&preview.context!==targetContext(target))invalidatePreview();
 $('#target').textContent=`${target.isStage?'ステージ':'スプライト'}: ${target.getName()} · ${Object.keys(target.blocks._blocks).length} ブロック`;
 if(!dirty&&changed)status('⇄ Scratch本体と同期済み');
 controller=native.getController();
 if(controller){updateCatalog();correspondence.attach();}
}
function xmlTemplate(el){
 const id=crypto.randomUUID();const b={id,opcode:el.getAttribute('type'),fields:{},inputs:{},next:null,parent:null,shadow:el.tagName.toLowerCase()==='shadow',topLevel:false};
 for(const child of el.children){const tag=child.tagName.toLowerCase();if(tag==='field')b.fields[child.getAttribute('name')]={name:child.getAttribute('name'),value:child.textContent,...(child.hasAttribute('id')?{id:child.getAttribute('id')}:{})};else if(tag==='mutation'){
 b.mutation={tagName:'mutation',children:[],...Object.fromEntries([...child.attributes].map(a=>[a.name,a.value]))};
 }else if(tag==='value'){const shadow=[...child.children].find(c=>c.tagName.toLowerCase()==='shadow');b.inputs[child.getAttribute('name')]={shadow:shadow?xmlTemplate(shadow):null};}}
 return b;
}
function schema(opcode,meta){
 controller=native?.getController();if(!controller)return null;
 const SB=controller.ScratchBlocks;if(!SB.Blocks[opcode])return null;
 const key=opcode+JSON.stringify(meta?.mutation??{});if(schemaCache.has(key))return schemaCache.get(key);
 const temp=controller.workspace;
 const priorIds=new Set(temp.getAllBlocks(false).map(b=>b.id));
 const priorVariables=new Set(temp.getVariableMap().getAllVariables().map(v=>v.getId()));
 SB.Events.disable();let b;
 try{
 b=temp.newBlock(opcode);
 if(meta?.mutation&&b.domToMutation){const dom=document.createElement('mutation');for(const [k,v]of Object.entries(meta.mutation))if(k!=='children'&&k!=='tagName')dom.setAttribute(k,String(v));b.domToMutation(dom);}
 const def={fields:{},menus:{},dynamicMenus:[],inputs:{},output:!!b.outputConnection,previous:!!b.previousConnection,next:!!b.nextConnection};
 for(const input of b.inputList){for(const f of input.fieldRow??[])if(f.name){if(f.getOptions&&!f.getVariable){if(typeof f.menuGenerator_==='function')def.dynamicMenus.push(f.name);try{def.menus[f.name]=f.getOptions(false).map(option=>String(option[1]));}catch{}}const variable=f.getVariable?.();def.fields[f.name]={name:f.name,value:variable?.name??f.getValue(),...(variable?{id:variable.getId(),variableType:variable.type}:{})};}
 if(input.name&&input.connection)def.inputs[input.name]={statement:input.connection.type===3,checks:input.connection.getCheck?.()??null};}
 try{const toolbox=new DOMParser().parseFromString(controller.getToolboxXML(),'text/xml');const el=[...toolbox.querySelectorAll('block,shadow')].find(e=>e.getAttribute('type')===opcode);if(el){const t=xmlTemplate(el);for(const [name,data]of Object.entries(t.inputs))if(def.inputs[name]&&data.shadow)def.inputs[name].shadow=data.shadow;}}catch{}
 // Function-backed menu options depend on model metadata, devices or runtime state.
 // Rebuild function-backed menus; retain caching for static schemas.
 if(!def.dynamicMenus.length)schemaCache.set(key,def);return def;
 }catch(error){console.warn('Scratch schema:',opcode,error);return null;}finally{try{for(const created of temp.getAllBlocks(false))if(!priorIds.has(created.id)&&!created.isDisposed?.())created.dispose(false);for(const variable of temp.getVariableMap().getAllVariables())if(!priorVariables.has(variable.getId()))temp.getVariableMap().deleteVariable(variable);}catch(error){console.warn('Scratch schema disposal:',opcode,error);}SB.Events.enable();}
}
function updateCatalog(){
 const opcodes=Object.keys(controller.ScratchBlocks.Blocks).sort();
 const text=opcodes.filter(n=>!n.startsWith('math_')&&n!=='text').map(n=>`scratch.${n}(...)`).join('\n');
 if($('#api-list').textContent!==text)$('#api-list').textContent=text;
}
function normalizeReferences(graph,target){return planReferences(vm,target,graph);}
function validateConnections(graph){
 const fail=(b,message)=>{const error=new Error(`${graph.lines[b.id]}行目: ${message}`);error.code='INVALID_CONNECTION';throw error;};
 for(const b of Object.values(graph.blocks)){
 const def=schema(b.opcode,{mutation:b.mutation});if(!def)throw new Error(`ブロック「${b.opcode}」の定義を確認できません`);
 for(const [name,options] of Object.entries(def.menus??{})){
  if(!b.fields[name])continue;
  const value=String(b.fields[name].value),original=base[b.id];
  // Preserve an unchanged saved dynamic label while external metadata is unavailable.
  // New/edited values still have to belong to the current menu; static menus stay strict.
  const preserved=def.dynamicMenus?.includes(name)&&original?.opcode===b.opcode&&String(original.fields[name]?.value)===value;
  if(options.length&&!options.includes(value)&&!preserved){const error=new Error(`${graph.lines[b.id]}行目: 命令「${b.opcode}」の「${name}」に値「${value}」は使えません。使える値: ${options.map(v=>JSON.stringify(v)).join('、')}`);error.code='INVALID_MENU';error.opcode=b.opcode;throw error;}
 }
 const parent=graph.blocks[b.parent];
 if(parent?.next===b.id&&!def.previous){
  fail(b,def.output?`「${b.opcode}」は値を返すブロックです。ほかの命令の引数に入れるか、単独で置いてください`:`「${b.opcode}」は別のスクリプトの先頭に置いてください`);
 }
 if(b.next&&!def.next)fail(b,`「${b.opcode}」の下には命令をつなげられません。次の命令を別のスクリプトに分けてください`);
 for(const [name,i] of Object.entries(b.inputs)){const child=graph.blocks[i.block];if(!child)continue;const childDef=schema(child.opcode,{mutation:child.mutation});if(def.inputs[name]?.statement){if(!childDef?.previous)fail(b,`「${b.opcode}」の引数「${name}」に「${child.opcode}」は使えません。命令ブロックを指定してください`);}else if(!childDef?.output)fail(b,`「${b.opcode}」の引数「${name}」に命令「${child.opcode}」は使えません。数値・文字列・値を返すブロックを指定してください`);}
 }
}
function targetContext(target){
 return JSON.stringify({targetId:target.id,targets:vm.runtime.targets.filter(t=>t.isOriginal).map(t=>({id:t.id,blocks:t.blocks._blocks,scripts:t.blocks._scripts,variables:Object.values(t.variables).map(v=>[v.id,v.name,v.type]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))}))});
}
function invalidatePreview(){preview=null;$('#preview').hidden=true;$('#apply').disabled=studentMode;}
function onScriptEdit(update){
 if(!update.docChanged||updating)return;
 const pasted=update.transactions.some(transaction=>transaction.isUserEvent('input.paste'));
 const loaded=update.transactions.some(transaction=>transaction.isUserEvent('input.b2s'));
 const action=pasted?'貼り付け後':loaded?'ファイル読み込み後':null;
 const doc=update.state.doc;
 const lines=doc.lines-(doc.lines>1&&doc.line(doc.lines).length===0?1:0);
 const receipt=action?(`${action}のコードは ${lines.toLocaleString('ja-JP')}行・${doc.length.toLocaleString('ja-JP')}文字です。 `):'';
 draftChanged(receipt);
}
let radioCheck;
function checkDraftRadio(){
 clearTimeout(radioCheck);
 radioCheck=setTimeout(()=>{
   if(!vm) return;
   let radio=false;
   if(dirty && editor.state.doc.toString().includes('b2sradio_')){
     try {radio=Object.values(prepareGraph().graph.blocks).some(b=>b.opcode.startsWith('b2sradio_'));} catch {}
   }
   vm.b2sDraftRadio=radio;
   vm.emit('b2s-draft');
 },240);
}
function draftChanged(receipt=''){
 checkDraftRadio();
 correspondence.clear(false);
 revision++;scheduleCheckpoint();
 dirty=true;drafts.set(currentId,editor.state);invalidatePreview();repairText='';$('#copy-repair').hidden=true;
 status(receipt+'コードはまだ反映されていません。「検証」で確認してください','pending');
 clearTimeout(timer);if(!studentMode&&$('#auto-sync').checked)timer=setTimeout(apply,700);
}
function showError(error){
 const help=studentError(error,DSL_NAME,{isExtensionLoaded:id=>vm.extensionManager.isExtensionLoaded(id)});repairText=help.summary;repairOpcodes=[...new Set([error.opcode,...(error.suggestions??[]),...(error.diagnostics??[]).flatMap(item=>[item.opcode,...item.suggestions])].filter(Boolean))];$('#copy-repair').hidden=false;
 status(studentMode?help.text:help.text+'\n詳細: '+error.message,'error');
}
function prepareGraph(){
 const source=editor.state.doc.toString();
 if(source.length>SCRIPT_LIMITS.characters){const error=new Error(`コードが ${SCRIPT_LIMITS.characters.toLocaleString('ja-JP')}文字の上限を超えています`);error.code='TOO_LARGE';throw error;}
 const target=vm.editingTarget,graph=compileCode(source,{base,schema,knownOpcodes:Object.keys(controller.ScratchBlocks.Blocks)});
 if(Object.keys(graph.blocks).length>SCRIPT_LIMITS.blocks){const error=new Error(`変換後のブロックが ${SCRIPT_LIMITS.blocks.toLocaleString('ja-JP')}個の上限を超えています`);error.code='TOO_LARGE';throw error;}
 validateConnections(graph);const pending=normalizeReferences(graph,target);
 return {source,targetId:target.id,context:targetContext(target),graph,pending};
}
function validate(){
 clearTimeout(timer);invalidatePreview();if(!vm?.editingTarget)return false;
 if(vm.editingTarget.id!==currentId){refresh();return false;}
 try{
  preview=prepareGraph();const target=vm.editingTarget;
  const count=Object.keys(preview.graph.blocks).length,oldCount=Object.keys(target.blocks._blocks).length;
  const warning=count===0?'空のコードです。現在のブロックをすべて取り除きます。':Object.values(preview.graph.blocks).some(b=>b.opcode==='control_forever')?'ずっと繰り返す処理があります。必要なときは赤い停止ボタンで止めてください。':'';
  const display=$('#preview');display.textContent=(target.isStage?'ステージ':'スプライト')+'「'+target.getName()+'」の '+oldCount+' ブロックを '+count+' ブロックに置き換えます。 '+warning;
  if(studentMode){
   const reset=planReset(vm,target,preview.graph);
   if(reset.sprite||reset.assets.length){
    const label=document.createElement('label'),choice=document.createElement('input');
    choice.type='checkbox';choice.id='reset-apply';choice.checked=true;
    label.append(choice,' 初期化して反映');
    const details=document.createElement('div');
    const names=type=>reset.assets.filter(a=>a.type===type).map(a=>a.name).join('、');
    const changes=[reset.sprite?'中央・右向き・表示に戻す':'',names('')?'0にする変数：'+names(''):'',names('list')?'空にするリスト：'+names('list'):''].filter(Boolean);
    const update=()=>{details.textContent=choice.checked?changes.join(' ／ '):'現在の値とスプライトの状態を維持します。';};
    choice.onchange=update;update();display.prepend(label,details);
   }
  }
  for(const [type,label] of [['','変数'],['list','リスト']]){
   const planned=preview.pending.filter(p=>p.type===type);if(!planned.length)continue;
   const title=document.createElement('p'),list=document.createElement('ul');title.textContent='新しく作る'+label+'：'+planned.length+'個（'+(target.isStage?'全体用':'このスプライト用')+'）';
   for(const asset of planned){const row=document.createElement('li');row.textContent=asset.name;list.appendChild(row);}display.append(title,list);
  }
  const messages=preview.pending.filter(p=>p.type==='broadcast_msg').length;
  if(messages){const info=document.createElement('p');info.textContent='新しく作るメッセージ：'+messages+'個';display.appendChild(info);}
  if(preview.pending.some(p=>p.type!=='broadcast_msg')){const info=document.createElement('p');info.textContent='「Scratchへ反映」を押すと、自動で作成します。';display.appendChild(info);}
  $('#preview').hidden=false;display.scrollTop=0;$('#apply').disabled=false;$('#copy-repair').hidden=true;
  status('コードの確認ができました。反映先と内容を確認して「Scratchへ反映」を押してください');return true;
 }catch(error){showError(error);return false;}
}
async function apply(){
 clearTimeout(timer);if(!vm?.editingTarget||operationBusy)return false;
 try{
  const target=vm.editingTarget;if(target.id!==currentId){invalidatePreview();const error=new Error('反映先が変わりました');error.code='STALE_PREVIEW';throw error;}
  const result=studentMode?assertPreview(preview,{source:editor.state.doc.toString(),targetId:target.id,context:targetContext(target)}):prepareGraph();
  const reset=studentMode&&$('#reset-apply')?.checked?planReset(vm,target,result.graph):null;
  operationBusy=true;$('#apply').disabled=true;await saveCheckpoint('反映前');
  assertPreview(result,{source:editor.state.doc.toString(),targetId:vm.editingTarget.id,context:targetContext(vm.editingTarget)});
  updating=true;const snapshot=withWorkspaceEventsPaused(()=>commitGraph(vm,target,result.graph,result.pending,reset));
  undoStack.push(snapshot);if(undoStack.length>30)undoStack.shift();
  updating=false;dirty=false;schemaCache.clear();drafts.delete(currentId);base=structuredClone(target.blocks._blocks);invalidatePreview();
  generateCode(target);status('⇄ ScriptをScratch本体へ反映しました');$('#target').textContent=(target.isStage?'ステージ':'スプライト')+': '+target.getName()+' · '+Object.keys(base).length+' ブロック';return true;
 }catch(error){updating=false;dirty=true;drafts.set(currentId,editor.state);invalidatePreview();showError(error);return false;}finally{operationBusy=false;}
}
$('#mode').onchange=()=>{studentMode=$('#mode').value==='student';clearTimeout(timer);$('#auto-sync').checked=false;$('#auto-sync').disabled=studentMode;invalidatePreview();$('#mode-help').textContent=studentMode?'貼り付け → 検証 → 反映。実行は緑の旗。':'自動反映は選択したときだけ有効です。';status(studentMode?'生徒モードです。コードは検証してから反映します':'先生・開発モードです。必要に応じて自動反映を選べます');};
$('#auto-sync').onchange=()=>{clearTimeout(timer);if(!studentMode&&$('#auto-sync').checked&&dirty)timer=setTimeout(apply,700);};
$('#validate').onclick=validate;
$('#copy-repair').onclick=async()=>{try{await navigator.clipboard.writeText(buildRepairRequest(repairText,currentRepairSpecification()));status('AIへの修正依頼をコピーしました');}catch{status('コピーできませんでした。エラー欄をコピーし、「仕様JSONを保存」で保存したファイルもAIに渡してください','error');}};
$('#save-code').onclick=()=>download(new Blob([editor.state.doc.toString()],{type:'text/plain;charset=utf-8'}),datedFilename(APP_NAME+'-'+(vm?.editingTarget?.getName()??'code'),'b2s'));
window.addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==$('#scratch-frame').contentWindow||e.data?.type!=='scratch-native-ready')return;
 native=e.source.scratchNative;vm=native.vm;
 if(connectedVM===vm){refresh();return;}connectedVM=vm;
 const connectedNative=native,emitWorkspace=vm.emitWorkspaceUpdate;
 vm.emitWorkspaceUpdate=function(...args){return withWorkspaceReferenceIds(this,connectedNative.getController()?.workspace,()=>emitWorkspace.apply(this,args));};
 installRecovery();
 vm.runtime.on('B2S_MODEL_ERROR',id=>{
   const message=id+' のカメラまたは学習モデルを準備できません。カメラの許可と学校のネットワークを確認してください。';
   status(message,'error');
   $('#diagnose').title=message;
   $('#diagnose').textContent='⚠ 授業前診断';
 });
 setupLayouts(native);
 const changed=()=>{
  if(updating)return;
  if(preview&&vm.editingTarget?.id!==currentId)invalidatePreview();
  if(changeTimer)return;
  changeTimer=setTimeout(()=>{changeTimer=null;refresh();},180);
 };
 vm.runtime.on('PROJECT_CHANGED',changed);vm.on('targetsUpdate',changed);vm.on('workspaceUpdate',changed);vm.on('BLOCKSINFO_UPDATE',()=>{schemaCache.clear();changed();});
 vm.runtime.on('PROJECT_LOADED',()=>{correspondence.clear();drafts.clear();currentId=null;dirty=false;undoStack=[];invalidatePreview();changed();});
 native.state.store.subscribe(changed);refresh();
});
$('#apply').onclick=apply;
$('#undo').onclick=()=>{
 if(operationBusy)return;const item=undoStack.at(-1);if(!item){status('戻せるコード反映はありません','pending');return;}
 const target=vm.runtime.getTargetById(item.targetId);if(!target){status('元のスプライトがないため戻せません','error');return;}
 operationBusy=true;
 try{
  vm.setEditingTarget(target.id);updating=true;const retained=withWorkspaceEventsPaused(()=>undoGraph(vm,target,item));undoStack.pop();
  updating=false;dirty=false;schemaCache.clear();currentId=null;invalidatePreview();refresh();
  status('前のScratchブロックに戻しました。'+(dirty?'編集中のコードは下書きとして残っています。':'')+(retained.length?'別の処理で使われている、または名前を変更した変数・リストなどは残しました。':''));
 }catch(error){updating=false;showError(error);}finally{operationBusy=false;}
};
$('#metadata').onclick=()=>{unfoldAll(editor);};
$('#demo').onclick=()=>{
 if(!vm?.editingTarget)return;const source=`scratch.script({x: 60, y: 60}, () => {\n  scratch.event_whenflagclicked({});\n  scratch.looks_say({MESSAGE: "本物のScratchと連動したよ！"});\n  scratch.control_repeat({TIMES: 10, SUBSTACK: () => {\n    scratch.motion_movesteps({STEPS: 10});\n    scratch.motion_turnright({DEGREES: 15});\n    scratch.control_wait({DURATION: 0.15});\n  }});\n});`;
 editor.dispatch({changes:{from:editor.state.doc.length,insert:(editor.state.doc.length?'\n\n':'')+source}});validate();
};
$('#verify').onclick=()=>{try{let count=0;for(const target of vm.runtime.targets.filter(t=>t.isOriginal)){
 const original=structuredClone(target.blocks._blocks),text=exportCode(original,target.blocks._scripts),graph=compileCode(text,{base:original,schema});
 const normalize=g=>Object.fromEntries(Object.keys(g).sort().map(k=>[k,g[k]]));
 const stable=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
 if(stable(normalize(original))!==stable(normalize(graph.blocks)))throw new Error(`${target.getName()} のブロック情報に差があります`);count+=Object.keys(original).length;
 }status(`✓ 全スプライトの ${count} ブロックを往復検証。ブロックデータの差はありません`);}catch(e){status(e.message,'error');}};
function download(blob,name){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('#toggle').onclick=()=>{const show=$('#panel').hidden;$('#panel').hidden=!show;$('#panel').style.display=show?'flex':'none';$('#resize').hidden=!show;$('#toggle').textContent=show?'パネルを隠す':'パネルを表示';};
const divider=$('#resize'), scriptPanel=$('#panel');
let drag;
function setPanelWidth(width){
 const all=document.body.dataset.view==='10';
 const max=all?Math.max(310,$('main').clientWidth-$('#board').offsetWidth-720-divider.offsetWidth):innerWidth*.65;
 const pixels=Math.max(310,Math.min(max,width))+'px';
 if(all)scriptPanel.style.setProperty('--all-code-width',pixels);
 else scriptPanel.style.width=pixels;
}
divider.onpointerdown=e=>{
 drag={x:e.clientX,width:scriptPanel.getBoundingClientRect().width};
 divider.setPointerCapture(e.pointerId);
};
divider.onpointermove=e=>{if(drag)setPanelWidth(drag.width+drag.x-e.clientX);};
divider.onlostpointercapture=divider.onpointercancel=divider.onpointerup=()=>{drag=null;};
divider.onkeydown=e=>{
 if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
 e.preventDefault();
 setPanelWidth(scriptPanel.getBoundingClientRect().width+(e.key==='ArrowLeft'?30:-30));
};
$('#help').onclick=()=>{if(vm){ const list=$('#extension-information-list');list.replaceChildren();
 for(const info of extensionRegistry(id=>vm.extensionManager.isExtensionLoaded(id))){const row=document.createElement('section'),title=document.createElement('h3');title.textContent=info.name+(info.loaded?'（読み込み済み）':'（未読込）');row.appendChild(title);for(const text of ['機器：'+(info.permissions.join('、')||'追加機器なし'),'通信：'+info.network,'保存：'+info.externalSave,'併用：'+info.compatibility]){const p=document.createElement('p');p.textContent=text;row.appendChild(p);}list.appendChild(row);}
}$('#help-dialog').showModal();};$('#close-help').onclick=()=>$('#help-dialog').close();
function currentRepairSpecification(){
 const blocks=repairOpcodes.filter(opcode=>Object.hasOwn(controller.ScratchBlocks.Blocks,opcode)).map(opcode=>{const def=schema(opcode,{});return def?{opcode,...def}:null;}).filter(Boolean);
 return {source:editor.state.doc.toString(),target:{name:vm.editingTarget.getName(),isStage:vm.editingTarget.isStage},blocks};
}
function currentSpecification(){
 const blocks=Object.keys(controller.ScratchBlocks.Blocks).sort().filter(opcode=>!opcode.startsWith('math_')&&opcode!=='text').map(opcode=>{const def=schema(opcode,{});if(!def)return null;return {opcode,inputs:Object.fromEntries(Object.entries(def.inputs).map(([name,input])=>[name,{kind:input.statement?'statement':'value',checks:input.checks??null,defaultShadow:input.shadow?.opcode??null}])),fields:def.fields,menus:def.menus,output:def.output,previous:def.previous,next:def.next};}).filter(Boolean);
 const extensions=loadedExtensions(id=>vm.extensionManager.isExtensionLoaded(id));
 return buildSpecification({app:APP_NAME,base:EDITOR_BASE,blocks,extensions,target:{name:vm.editingTarget.getName(),isStage:vm.editingTarget.isStage},source:editor.state.doc.toString()});
}
$('#copy-guide').onclick=async()=>{if(!controller)return;try{await navigator.clipboard.writeText(JSON.stringify(currentSpecification(),null,2));status('AI用仕様と現在のコードをコピーしました');}catch{status('クリップボードへコピーできません。「仕様JSONを保存」を使ってください','error');}};
$('#save-spec').onclick=()=>{if(!controller)return;try{download(new Blob([JSON.stringify(currentSpecification(),null,2)],{type:'application/json'}),datedFilename(APP_NAME+'-spec','json'));status('現在使える命令と拡張仕様を保存しました');}catch(error){showError(error);}};
const diagnosticDialog=document.createElement('dialog');diagnosticDialog.id='diagnostic-dialog';
diagnosticDialog.innerHTML='<button id="close-diagnostic" class="close">閉じる</button><h2>授業前診断</h2><p>この端末のAPIと保存領域を確認します。</p><div id="diagnostic-results" role="status"></div><p>音声・カメラ・実機の動作と学校ネットワークでの外部サービス接続は、授業で使う機能を実行して確認してください。</p>';
document.body.appendChild(diagnosticDialog);$('#close-diagnostic').onclick=()=>diagnosticDialog.close();
$('#diagnose').onclick=async()=>{diagnosticDialog.showModal();const list=$('#diagnostic-results');list.textContent='確認しています…';if(!native){list.textContent='エディターの読み込み完了後に開き直してください。';return;}try{const checks=await diagnoseEnvironment($('#scratch-frame').contentWindow,recoveryStore);list.replaceChildren();for(const check of checks){const row=document.createElement('p');row.textContent=check.name+'：'+check.state+' — '+check.detail;list.appendChild(row);}const row=document.createElement('p');row.textContent='読み込み済み拡張：'+currentSpecification().extensions.map(e=>e.name).join('、');list.appendChild(row);}catch{list.textContent='診断できませんでした。エディターの読み込み完了後に再度確認してください。';}};



function backupStatus(text){$('#backup-status').textContent=text;}
function scheduleCheckpoint(){
 clearTimeout(backupTimer);if(restoring)return;
 backupTimer=setTimeout(()=>{if(operationBusy){scheduleCheckpoint();return;}saveCheckpoint('自動保存').catch(()=>{});},1200);
}
function saveCheckpoint(reason){
 const work=async()=>{
  if(!vm?.editingTarget)throw new Error('作品の準備ができていません');
  const capturedRevision=revision,targets=vm.runtime.targets.filter(t=>t.isOriginal);
  const sources=new Map();
  for(const [id,draft] of drafts)sources.set(id,draft instanceof EditorState?draft.doc.toString():draft);
  const entries=captureDrafts(targets,sources,currentId);
  const sb3=await vm.saveProjectSb3();
  const snapshot=await recoveryStore.save({formatVersion:1,createdAt:Date.now(),reason,sb3,entries});
  savedRevision=capturedRevision;backupStatus('このブラウザーに保存済み: '+new Date(snapshot.createdAt).toLocaleTimeString('ja-JP')+'（.sb3ファイルも保存してください）');return snapshot;
 };
 const task=checkpointQueue.then(work,work);checkpointQueue=task.catch(()=>{});
 return task.catch(error=>{backupStatus('自動保存できません。.sb3と「コードを保存」でファイルに保存してください。');const wrapped=new Error('自動保存を完了できません',{cause:error});wrapped.code='BACKUP_FAILED';throw wrapped;});
}
function restoreDrafts(snapshot){
 const mapped=mapDrafts(vm.runtime.targets.filter(t=>t.isOriginal),snapshot.entries??[]);
 drafts=mapped.drafts;if(mapped.activeId)vm.setEditingTarget(mapped.activeId);
 currentId=null;dirty=false;undoStack=[];invalidatePreview();refresh();
}
async function restoreSnapshot(snapshot){
 if(operationBusy)return;
 if(snapshot.formatVersion!==1||typeof snapshot.sb3?.arrayBuffer!=='function'){status('この保存データは復旧できません。別の世代を選んでください','error');return;}
 operationBusy=true;clearTimeout(backupTimer);clearTimeout(timer);
 let before;
 try{
  before=await saveCheckpoint('復旧前');restoring=true;vm.stopAll();
  const Bytes=$('#scratch-frame').contentWindow.Uint8Array;await vm.loadProject(new Bytes(await snapshot.sb3.arrayBuffer()));
  restoreDrafts(snapshot);studentMode=true;$('#mode').value='student';$('#auto-sync').checked=false;$('#auto-sync').disabled=true;invalidatePreview();$('#mode-help').textContent='貼り付け → 検証 → 反映。実行は緑の旗。';
  recoveryDialog.close();status('作品と未反映コードを復旧しました。コードは自動反映されません。');revision++;
 }catch(error){
  if(before&&restoring){try{const Bytes=$('#scratch-frame').contentWindow.Uint8Array;await vm.loadProject(new Bytes(await before.sb3.arrayBuffer()));restoreDrafts(before);}catch{status('復旧に失敗しました。「復旧前」の世代か、保存した.sb3を開いてください','error');return;}}
  status('復旧できませんでした。現在の作品を残しました。別の世代か保存した.sb3を選んでください','error');
 }finally{restoring=false;operationBusy=false;}
}
const codeFile=$('#code-file');
$('#load-code').onclick=()=>codeFile.click();
codeFile.onchange=async()=>{
 const file=codeFile.files[0];codeFile.value='';
 if(!file)return;
 const targetId=currentId,doc=editor.state.doc;
 try{
  if(file.size>SCRIPT_LIMITS.characters*3+3)throw new Error('ファイルが大きすぎます');
  const source=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  const text=editor.state.toText(source);
  if(text.length>SCRIPT_LIMITS.characters)throw new Error(`${SCRIPT_LIMITS.characters.toLocaleString('ja-JP')}文字の上限を超えています`);
  if(vm.editingTarget?.id!==targetId||targetId!==currentId||editor.state.doc!==doc)throw new Error('編集中のコードまたはスプライトが変わりました。もう一度ファイルを選んでください');
  editor.dispatch({changes:{from:0,to:doc.length,insert:text},userEvent:'input.b2s'});
 }catch(error){status('コードを読み込めません。'+error.message,'error');}
};
const recoveryDialog=document.createElement('dialog');recoveryDialog.id='recovery-dialog';
recoveryDialog.innerHTML='<button id="close-recovery" class="close">閉じる</button><h2>自動保存から復旧</h2><p>このブラウザーに保存した直近10世代から選べます。作品全体と未反映コードを戻します。復旧前の状態も保存します。</p><p>カメラの学習データや外部モデルなど、.sb3に含まれないデータは別途保存してください。</p><div id="recovery-list"></div>';
document.body.appendChild(recoveryDialog);$('#close-recovery').onclick=()=>recoveryDialog.close();
$('#recover').onclick=async()=>{
 recoveryDialog.showModal();const list=$('#recovery-list');list.textContent='保存データを確認しています…';
 try{const snapshots=await recoveryStore.list();list.replaceChildren();if(!snapshots.length)list.textContent='まだ自動保存データがありません。作品を編集すると保存されます。';
 for(const snapshot of snapshots){const row=document.createElement('div'),button=document.createElement('button'),label=document.createElement('span');row.className='recovery-row';row.dataset.snapshotId=String(snapshot.id);label.textContent=new Date(snapshot.createdAt).toLocaleString('ja-JP')+' · '+snapshot.reason+' · 未反映コード '+(snapshot.entries??[]).filter(e=>typeof e.source==='string').length+' 件';button.textContent='この世代を復旧';button.onclick=async()=>{button.disabled=true;await restoreSnapshot(snapshot);button.disabled=false;};row.append(label,button);list.append(row);}
 }catch{list.textContent='自動保存データを読み込めません。.sb3ファイルから作品を開いてください。';}
};
function installRecovery(){
 const originalLoad=vm.loadProject.bind(vm);
 vm.loadProject=async data=>{
  if(restoring||!vm.editingTarget)return originalLoad(data);
  const before=await saveCheckpoint('作品読込前');
  try{return await originalLoad(data);}catch(error){
   restoring=true;try{const Bytes=$('#scratch-frame').contentWindow.Uint8Array;await originalLoad(new Bytes(await before.sb3.arrayBuffer()));restoreDrafts(before);}finally{restoring=false;}throw error;
  }
 };
 vm.runtime.on('PROJECT_CHANGED',()=>{if(!restoring){revision++;scheduleCheckpoint();}});
 recoveryStore.list().then(snapshots=>backupStatus(snapshots.length?'復旧できる保存データがあります。「復旧」で選べます':'編集後に作品と未反映コードを自動保存します。')).catch(()=>backupStatus('自動保存を使用できません。.sb3とコードをファイルに保存してください。'));
}
setInterval(()=>{if(vm?.editingTarget&&!restoring&&!operationBusy&&revision!==savedRevision)saveCheckpoint('定期保存').catch(()=>{});},30000);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&vm?.editingTarget&&!restoring&&revision!==savedRevision)saveCheckpoint('画面を離れる前').catch(()=>{});});

$('#independent').onclick=()=>$('#help').click();
