import {readFile,writeFile,readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {patterns} from '../native-scratch/pickers.js';
import Music from '../native-scratch/music.cjs';
import classroom from '../native-scratch/classroom.cjs';

export async function dictionary({blocks},builtins,write){
    const root='docs/gem-knowledge/';
    const files=await readdir(root);
    const labels=JSON.parse(await readFile('scripts/gem-labels.json','utf8'));
    for(const Ext of [Music,classroom.Radio,classroom.Scale,classroom.Sonar]){
        const info=new Ext({}).getInfo();
        for(const b of info.blocks) if(b.opcode) labels[info.id+'_'+b.opcode]=b.text;
    }
    const all=Object.fromEntries(blocks.map(b=>[b.opcode,b]));
    const bySection={2:[],3:[],4:[],5:[]};
    const names=Object.keys(labels).sort();
    const other=blocks.filter(b=>!labels[b.opcode] && (b.output||b.previous||b.next) &&
        !/(menu$|_menu|menu_|^extension_|^argument_|^procedures_|^colour|^matrix$|^note$|^data_listindex|^sensing_(keyoptions|of_object_menu)|^looks_(costume|backdrops)$)/.test(b.opcode));
    assert.deepEqual(other.map(b=>b.opcode),[],'Review new blocks');
    for(const op of names){
        const b=all[op];
        assert.ok(b,'Missing definition '+op);
        const id=op.split('_')[0];
        const section=/^(microbitMore|b2sradio|b2smusic|b2sscale|b2ssonar)$/.test(id)?3:
            id.endsWith('2scratch')?4:['music','pen','text2speech','translate'].includes(id)?5:2;
        assert.equal(builtins.has(op),section<4,op);
        const list=bySection[section];
        if(!list.some(v=>v==='### '+id)) list.push('### '+id);
        const type=b.output?(/^(b2sscale_connected|b2ssonar_(near|far|valid)|tm2scratch_is(Image|Sound)LabelDetected|microbitMore_is.*|operator_(lt|gt|equals|and|or|not|contains)|data_listcontainsitem|sensing_(touchingobject|touchingcolor|coloristouchingcolor|mousedown|keypressed))$/.test(op)?'条件':'値'):!b.previous?'先頭':b.next?'命令':'末尾';
        const args=[];
        for(const [key,item] of Object.entries(b.inputs)){
            const shadow=item.defaultShadow;
            const sub=all[shadow];
            let desc=item.kind==='statement'?'処理列':shadow||'式';
            if(shadow!=='matrix' && sub && Object.keys(sub.fields).length){
                const [field]=Object.keys(sub.fields);
                const values=sub.menus[field];
                desc='入力内の補助 '+shadow+'('+field+')'+(values?.length?' '+JSON.stringify(values):'');
            }
            args.push(key+'〈'+desc+'〉');
        }
        for(const field of Object.keys(b.fields)){
            const opts=b.menus[field];
            args.push(field+'〈固定'+(opts?.length?' '+JSON.stringify(opts):'')+'〉');
        }
        list.push('- '+type+' `'+op+'` '+labels[op]+' ｜ '+(args.join(' ・ ')||'{}'));
    }
    assert.equal(names.filter(k=>k.startsWith('b2s')).length,34);
    const icons=Object.entries(patterns).map(([key,rows])=>'- '+key+' `'+rows.map(r=>r.toString(2).padStart(5,'0')).join('')+'`');
    assert.equal(icons.length,45);
    for(const [i,entries] of Object.entries(bySection)){
        const path=root+files.find(f=>f.startsWith('0'+i+'_'));
        const original=await readFile(path,'utf8');
        const marker='## V3の命令索引';
        let text=original.split(marker)[0].trimEnd()+'\n\n'+marker+'\n\n'+
            'V3 日本語版。索引は構文そのものではない。正式名の前に scratch. を付け、全キーを1つのオブジェクトに入れる。先頭はイベント、末尾の後に命令を置かない。条件は真偽を返す。名称に含まれるP0・ボタンAなどは表示例で、指定値は右のキーで選ぶ。固定欄の候補は1つだけを保存値の型で指定。配列・山括弧・説明文は出力しない。処理列は ()=>{...}。math_number 等は数値、text は文字列、matrix は25桁の文字列。補助は対応する入力内だけで使い、単独の命令にしない。動的な素材・Class・対象名は現在の作品と仕様で確認する。\n'+entries.map(line=>line.startsWith('###')?'\n'+line+'\n':line).join('\n')+'\n';
        if(i==='3') text+='\n## アイコン45種\n\n左上から行順の25桁。先頭の0を残す。月なら `scratch.microbitMore_displayMatrix({MATRIX:"0011001100011000110100110"});` を処理列に置く。\n\n'+icons.join('\n')+'\n';
        if(write) await writeFile(path,text);
        else assert.ok(original===text,'Dictionary drift '+path);
    }
    console.log('Indexed',names.length,'commands, hats and reporters');
}
