import test from 'node:test';
import assert from 'node:assert/strict';
import {exportCode,compileCode} from '../native-scratch/bridge.js';
const number=(id,parent,value)=>({id,opcode:'math_number',fields:{NUM:{name:'NUM',value}},inputs:{},next:null,parent,topLevel:false,shadow:true});
const schemas={
 motion_movesteps:{STEPS:{shadow:number('tmp',null,10)}},
 control_repeat:{TIMES:{shadow:number('tmp',null,10)},SUBSTACK:{statement:true}},
 looks_say:{MESSAGE:{shadow:{opcode:'text',fields:{TEXT:{name:'TEXT',value:''}},inputs:{}}}},
};
const schema=opcode=>({fields:opcode==='event_whenkeypressed'?{KEY_OPTION:{name:'KEY_OPTION',value:'space'}}:{},inputs:schemas[opcode]??{}});
test('native block graph round trip preserves IDs, shadows, positions and fields',()=>{
 const blocks={
  flag:{id:'flag',opcode:'event_whenflagclicked',inputs:{},fields:{},next:'loop',parent:null,topLevel:true,shadow:false,x:88,y:99},
  loop:{id:'loop',opcode:'control_repeat',inputs:{TIMES:{name:'TIMES',block:'num',shadow:'num'},SUBSTACK:{name:'SUBSTACK',block:'move',shadow:null}},fields:{},next:null,parent:'flag',topLevel:false,shadow:false},
  num:number('num','loop','10'),
  move:{id:'move',opcode:'motion_movesteps',inputs:{STEPS:{name:'STEPS',block:'steps',shadow:'steps'}},fields:{},next:null,parent:'loop',topLevel:false,shadow:false,comment:'c1'},steps:number('steps','move','20'),
 };
 const code=exportCode(blocks,['flag']);const graph=compileCode(code,{base:blocks,schema});assert.deepEqual(JSON.parse(JSON.stringify(graph.blocks)),blocks);assert.deepEqual(graph.scripts,['flag']);
 const changed=compileCode(code.replace('"STEPS": "20"','"STEPS": 50'),{base:blocks,schema});assert.equal(changed.blocks.steps.fields.NUM.value,50);assert.equal(changed.blocks.move.comment,'c1');
});
test('generic extensions, procedure mutation and variable identifiers are preserved',()=>{
 const blocks={custom:{id:'custom',opcode:'extension-special',inputs:{},fields:{VARIABLE:{name:'VARIABLE',id:'v123',value:'score',variableType:''}},mutation:{tagName:'mutation',children:[],proccode:'test %s',argumentids:'["arg"]',warp:'true'},shadow:false,topLevel:true,parent:null,next:null,x:30,y:40,disabled:false}};
 assert.deepEqual(JSON.parse(JSON.stringify(compileCode(exportCode(blocks,['custom']),{base:blocks,schema}).blocks)),blocks);
});
test('new AI-authored JavaScript creates real Scratch opcodes and shadows',()=>{
 let count=0;const graph=compileCode('scratch.script({x: 40, y: 50}, () => { scratch.event_whenflagclicked({}); scratch.motion_movesteps({STEPS: 50}); });',{schema,uid:()=>String(++count)});
 assert.equal(graph.blocks['1'].opcode,'event_whenflagclicked');assert.equal(graph.blocks['2'].opcode,'motion_movesteps');assert.equal(graph.blocks['3'].fields.NUM.value,50);assert.equal(graph.blocks['1'].next,'2');assert.equal(graph.blocks['1'].x,40);
});
test('annotated source is self-contained without baseline',()=>{
 const blocks={say:{id:'say',opcode:'looks_say',inputs:{MESSAGE:{name:'MESSAGE',block:'text',shadow:'text'}},fields:{},next:null,parent:null,topLevel:true,shadow:false,x:40,y:60},text:{id:'text',opcode:'text',inputs:{},fields:{TEXT:{name:'TEXT',value:'hello */ world'}},next:null,parent:'say',topLevel:false,shadow:true}};
 const code=exportCode(blocks,['say']);assert.doesNotThrow(()=>compileCode(code,{schema}));assert.deepEqual(JSON.parse(JSON.stringify(compileCode(code,{schema}).blocks)),blocks);
});
test('reject arbitrary JavaScript and duplicate block IDs before mutation',()=>{
 for(const code of ['alert(1);','scratch.script({}, () => { fetch("url"); });','scratch.script({}, () => { let x = 1; });','scratch.script({}, () => { scratch.motion_movesteps({STEPS: 10}, {id:"x"}); scratch.motion_movesteps({STEPS: 20},{id:"x"}); });'])assert.throws(()=>compileCode(code,{schema}));
});

const tmMenus={
 tm2scratch_whenReceived:'received_menu',
 tm2scratch_isImageLabelDetected:'image_labels_menu',
 tm2scratch_imageLabelConfidence:'image_labels_without_any_menu',
 tm2scratch_whenReceivedSoundLabel:'received_sound_label_menu',
 tm2scratch_isSoundLabelDetected:'sound_labels_menu',
 tm2scratch_soundLabelConfidence:'sound_labels_without_any_menu'
};
function tmSchema(labels){
 return opcode=>{
  if(opcode.startsWith('tm2scratch_menu_')){
   const key=opcode.slice('tm2scratch_menu_'.length);
   return {menus:{[key]:labels},fields:{[key]:{name:key,value:labels[0]}},inputs:{}};
  }
  const key=tmMenus[opcode];
  if(!key)return schema(opcode);
  const shadow={opcode:'tm2scratch_menu_'+key,inputs:{},fields:{[key]:{name:key,value:labels[0]}}};
  return {fields:{},inputs:{LABEL:{shadow}}};
 };
}
test('TM class names compile before model load, survive export and re-import, and have source lines',()=>{
 const opts={schema:tmSchema(['のどれか'])};
 for(const opcode of Object.keys(tmMenus)){
  const graph=compileCode('scratch.script({},()=>{\n scratch.'+opcode+'({LABEL:"マウス"});\n});',opts);
  const hat=graph.blocks[graph.scripts[0]],input=hat.inputs.LABEL,label=graph.blocks[input.block];
  assert.equal(label.opcode,'text');
  assert.equal(label.fields.TEXT.value,'マウス');
  assert.equal(label.parent,hat.id);
  assert.equal(input.shadow,label.id);
  assert.equal(graph.lines[label.id],2);
  const source=exportCode(graph.blocks,graph.scripts);
  const copy=compileCode(source,opts);
  assert.deepEqual(JSON.parse(JSON.stringify(copy.blocks)),JSON.parse(JSON.stringify(graph.blocks)));
 }
});
test('TM preserves available dropdown options and embedded reporters',()=>{
 const opts={schema:tmSchema(['のどれか','スマホ'])};
 for(const label of ['のどれか','スマホ']){
  const g=compileCode('scratch.script({},()=>{scratch.tm2scratch_whenReceived({LABEL:"'+label+'"});});',opts);
  const input=g.blocks[g.scripts[0]].inputs.LABEL;
  assert.equal(g.blocks[input.shadow].opcode,'tm2scratch_menu_received_menu');
  assert.equal(g.blocks[input.shadow].fields.received_menu.value,label);
 }
 const g=compileCode('scratch.script({},()=>{scratch.tm2scratch_whenReceived({LABEL:scratch.tm2scratch_getImageLabel({})});});',opts);
 assert.equal(g.blocks[g.blocks[g.scripts[0]].inputs.LABEL.block].opcode,'tm2scratch_getImageLabel');
});
test('mistyped distance operator suggests the registered sonar command with matching input',()=>{
 const defs={operator_or:{inputs:{OPERAND1:{},OPERAND2:{}}},b2ssonar_far:{inputs:{CM:{}}}};
 assert.throws(()=>compileCode('scratch.script({},()=>{scratch.operator_far({CM:15});});',
  {schema:op=>defs[op],knownOpcodes:Object.keys(defs)}),e=>e.suggestions[0]==='b2ssonar_far');
});
test('reject malformed literal micro:bit LED patterns with the input line',()=>{
 const parseMatrix=value=>compileCode('scratch.script({},()=>{\n scratch.microbitMore_displayMatrix({MATRIX:"'+value+'"});});',
  {schema:()=>({inputs:{MATRIX:{}},fields:{}})});
 for(const bad of ['0'.repeat(24),'0'.repeat(26),'0'.repeat(24)+'2'])assert.throws(()=>parseMatrix(bad),/2行目.*25文字/);
 assert.doesNotThrow(()=>parseMatrix('1010101110111110111010101'));
});
