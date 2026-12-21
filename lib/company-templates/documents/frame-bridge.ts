import { installGenericTemplateAdapter } from "./generic-adapter";
import { installQuotationTools } from "./quotation-tools";
import { quotationMediaScript } from "./quotation-media";

// 已发布的两种模板通过 UTC 初始化当天日期。只识别原初始化语句，避免影响其他日期字段。
function draftDate(content: string, createdAt: string) {
  let field;
  if (content.includes('document.getElementById("qDate").value=new Date().toISOString().slice(0,10);')) {
    field = "qDate";
  } else if (content.includes("document.getElementById('piDate').valueAsDate=new Date();")) {
    field = "piDate";
  } else {
    return undefined;
  }
  const date = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(createdAt));
  return { field, date };
}

/** 共用沙箱桥：原文件不变，普通模板在运行时采集数据，本站保存权限仍留在父页。 */
export function documentBridge(
  content: string,
  token: string,
  parentOrigin: string,
  readOnly = false,
  initialDraftTime?: string,
) {
  const initial = !readOnly && initialDraftTime ? draftDate(content, initialDraftTime) : undefined;
  const config = JSON.stringify({ token, parentOrigin, readOnly, initial }).replace(/</g, "\\u003c");
  return (
    content +
    `<script>(function(){
    var config=${config}, initialized=false,initializing=false,timer;
    (${installGenericTemplateAdapter.toString()})(${installQuotationTools.toString()},config.readOnly);
    ${quotationMediaScript(readOnly)}
    function send(type,extra){parent.postMessage(Object.assign({type:'pt5.document.'+type,token:config.token},extra||{}),config.parentOrigin);}
    function canonical(v){if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(function(k){return JSON.stringify(k)+':'+canonical(v[k]);}).join(',')+'}';return JSON.stringify(v);}
    async function snapshot(){var value=JSON.parse(JSON.stringify(await window.PT5Template.exportState()));if(!value||typeof value!=='object'||Array.isArray(value))throw Error('state');return value;}
    window.addEventListener('message',async function(event){
      if(event.source!==parent||event.origin!==config.parentOrigin||!event.data||event.data.token!==config.token)return;
      try{
        var api=window.PT5Template;
        if(!api||api.version!==1||typeof api.exportState!=='function'||typeof api.importState!=='function'||typeof api.subscribe!=='function')throw Error('unsupported');
        if(event.data.type==='pt5.document.initialize'&&!initialized&&!initializing){
          initializing=true;
          var state=event.data.state;
          if(!state||typeof state!=='object'||Array.isArray(state))throw Error('state');
          var restoring=Object.keys(state).length>0;
          if(!restoring&&config.initial){
            var field=document.getElementById(config.initial.field);
            if(field&&field.type==='date'&&field.value===new Date().toISOString().slice(0,10)&&field.value!==config.initial.date){
              field.value=config.initial.date;
              field.dispatchEvent(new Event('input',{bubbles:true}));
              field.dispatchEvent(new Event('change',{bubbles:true}));
            }
          }
          var expected=restoring?state:await snapshot();
          var original=canonical(expected);
          await api.importState(expected);
          var verified=await snapshot();
          if(canonical(verified)!==original)throw Error('roundtrip');
          api.subscribe(function(){if(!initialized||config.readOnly)return;send('dirty');clearTimeout(timer);timer=setTimeout(async function(){try{send('state',{state:await snapshot()});}catch(e){send('error');}},100);});
          initialized=true;if(config.readOnly)document.body.inert=true;send('ready',{state:verified});
        }
        if(event.data.type==='pt5.document.export'&&initialized)send('state',{state:await snapshot(),requestId:event.data.requestId});
        if(event.data.type==='pt5.document.print'&&initialized&&config.readOnly)window.print();
      }catch(e){send('error',{reason:e instanceof Error?e.message:'invalid'});}
    });
    window.addEventListener('load',function(){send('boot');},{once:true});
    // 保存命令由父页执行，模板沙箱不能自行决定存储位置；其他编辑快捷键不接管。
    window.addEventListener('keydown',function(event){if(!config.readOnly&&initialized&&(event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='s'){event.preventDefault();send('save-shortcut',{copy:event.shiftKey});}});
  })();</script>`
  );
}
