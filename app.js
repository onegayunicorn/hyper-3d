import {startStage} from './stage.js';
import {defaults,tones,colors,cloth,irises,presets,presetValues,measures} from './avatar.js';

const $=selector=>document.querySelector(selector);
const icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
const labels={height:'Height',build:'Build',shoulders:'Shoulder width',waist:'Waist',hips:'Hips',legs:'Leg length',jaw:'Jaw width',eyes:'Eye size',lips:'Lip fullness',necklace:'Pendant necklace',earrings:'Hoop earrings',bangles:'Stacked bangles'};
const palette={
  skin:['Skin tone',tones,['Porcelain','Peach','Honey','Caramel','Bronze','Chestnut','Umber','Espresso']],
  eyeColor:['Eye color',irises,['Brown','Amber','Hazel','Blue','Grey','Violet']],
  hairColor:['Hair color',colors,['Midnight','Coffee','Auburn','Golden','Blonde','Silver','Plum','Blue']],
  cloth:['Fabric color',cloth,['Onyx','Garnet','Teal','Indigo','Orchid','Pearl']]
};
const tabs={Body:['body',...measures,'skin'],Face:['face','jaw','eyes','lips','eyeColor'],Hair:['hair','hair','hairColor'],Outfit:['outfit','outfit','cloth'],Accessories:['jewel','necklace','earrings','bangles']};
const haircuts=['Waves','Bob','Swept back'];
const outfits=['Two-piece','Sport','One-piece'];
const limits=key=>key==='height'?[150,195]:[0,({outfit:outfits.length,hair:haircuts.length})[key]-1||palette[key]?.[1].length-1||100];
let state={...defaults},tab='Body',studio,saved,store,mode='opening',writeChain=Promise.resolve();
let timer,noticeTimer,editStart,pendingDraw=0,changed=false;
const undo=[],redo=[];
const same=(a,b,keys=Object.keys(defaults))=>keys.every(key=>a[key]===b[key]);
const valid=data=>data && Object.keys(defaults).every(key=>{
  const v=data[key];if(typeof defaults[key]==='boolean')return typeof v==='boolean';
  const [lo,hi]=limits(key);return Number.isInteger(v)&&v>=lo&&v<=hi;
});
function notice(text,retry=null,action='Retry'){
  clearTimeout(noticeTimer);$('#notice').hidden=false;$('#notice span').textContent=text;
  const b=$('#notice button');b.hidden=!retry;b.textContent=action;b.onclick=retry;
  if(!retry)noticeTimer=setTimeout(()=>$('#notice').hidden=true,2600);
}
function storageIssue(error){
  console.warn('Local save unavailable',error);mode='offline';
  notice('Not saved on this device',()=>restore(true));
}
async function restore(retry=false){
  mode='opening';
  try{
    await window.hyper3d.ready();
    store?.close();
    store=await window.hyper3d.storage.open({appId:'d9rwe0ua',scope:'anonymous'});
    const data=await store.get('studio');
    if(data!==undefined && (data?.version!==1||!valid(data.draft)||(data.saved!=null&&!valid(data.saved)))){
      mode='invalid';notice('Unrecognized local draft',()=>{
        notice('Replace this draft with your current look?',()=>{mode='ready';persist(true)},'Replace draft');
      },'Reset draft');return;
    }
    saved=data?.saved;$('#load').hidden=!saved;
    if(data&&!changed){state={...data.draft};if(studio){renderControls();refresh()}}
    mode='ready';
    if(retry){if(changed)persist(true);else notice('Local saving restored')}
  }catch(e){storageIssue(e)}
}
function persist(manual=false){
  clearTimeout(timer);
  if(mode!=='ready'){
    if(mode==='offline')storageIssue('Unable to write');
    else if(mode==='invalid')restore(true);
    return;
  }
  const snapshot={...state};
  writeChain=writeChain.then(async()=>{
    if(mode!=='ready')return;
    await store.set('studio',{version:1,draft:snapshot,saved:manual?snapshot:saved});
    if(manual){saved=snapshot;$('#load').hidden=false;notice('Look saved on this device')}
  }).catch(storageIssue);
}
function refresh(){
  $('#back').disabled=!undo.length;$('#forward').disabled=!redo.length;
  for(const range of document.querySelectorAll('input[type=range]')){
    const key=range.name,value=state[key];range.value=value;
    range.style.setProperty('--percent',100*(value-range.min)/(range.max-range.min)+'%');
    range.previousElementSibling.textContent=value+(key==='height'?' cm':'');
  }
  for(const el of document.querySelectorAll('[data-key]')){
    const {key,value}=el.dataset;
    if(key==='preset')el.setAttribute('aria-pressed',same(presetValues(value),state,measures));
    else if(typeof state[key]==='boolean')el.setAttribute('aria-checked',state[key]);
    else el.setAttribute('aria-pressed',+value===state[key]);
  }
  if(!pendingDraw) pendingDraw=requestAnimationFrame(()=>{pendingDraw=0;studio.update(state)});
}
function remember(previous){
  if(same(previous,state))return;
  undo.push(previous);if(undo.length>60)undo.shift();redo.length=0;
}
function commit(values){
  const old=state;state={...state,...values};
  remember(old);changed=true;refresh();persist();
}
function travel(source,dest){
  if(!source.length)return;
  dest.push(state);state=source.pop();changed=true;refresh();persist();
}
function section(title,body){return '<div class="section"><h2>'+title+'</h2>'+body+'</div>'}
function sliders(keys){
  return '<div class="sliders">'+keys.map(key=>{
    const [lo,hi]=limits(key);
    return '<label>'+labels[key]+'<output for="range-'+key+'"></output><input id="range-'+key+'" aria-label="'+labels[key]+'" type="range" name="'+key+'" min="'+lo+'" max="'+hi+'"></label>';
  }).join('')+'</div>';
}
function swatches(key){
  const [title,pal,names]=palette[key];
  return section(title,'<div class="swatches">'+pal.map((color,i)=>'<button style="--swatch:'+color+'" data-key="'+key+'" data-value="'+i+'" title="'+names[i]+'" aria-label="'+names[i]+'"></button>').join('')+'</div>');
}
function silhouette(i){
  const w=[8,9,8,12][i],hip=[12,13,16,18][i],shoulder=[12,17,14,17][i];
  const side='M3 12Q2 16 '+shoulder+' 18C'+(shoulder+4)+' 20 '+(shoulder+4)+' 29 '+(shoulder+6)+' 36L'+(hip+10)+' 55Q'+(hip+10)+' 59 '+(hip+7)+' 57L'+shoulder+' 37 '+(shoulder-2)+' 27Q'+(w-1)+' 36 '+w+' 39C'+(w+1)+' 44 '+(hip+2)+' 48 '+hip+' 60L9 85Q9 90 7 99L3 99 1 65 0 55V12Z';
  return '<circle cy="7.5" r="7.3"/><path d="'+side+'"/><path transform="scale(-1 1)" d="'+side+'"/>';
}
function choices(title,key,names){
  const hair=['M-26 45C-21 12-10 4 0 4 24 4 28 24 28 43Q24 73 41 92L15 89Q27 68 4 27Q-14 42-16 58L-12 96-37 89Z','M-32 68V39Q-31 4 0 4T32 39V68L17 75 15 36H-15L-17 75Z','M-29 42C-37 0 27-13 31 34L24 62Q22 36 0 23Q-15 32-22 59L-31 93-40 91Z'];
  const wardrobe=['M-32 68Q0 76 32 68L10 92H-10Z','M-33 63H33L35 91H3L0 83-3 91H-35Z','M-29 40H29Q22 54 32 72L10 94H-10L-32 72Q-22 54-29 40'];
  return section(title,'<div class="choices">'+names.map((name,i)=>{
    const art=key==='preset'?silhouette(i):key==='hair'?'<path d="'+hair[i]+'"/><ellipse cx="0" cy="48" rx="14" ry="20" opacity=".46"/>':'<path d="M-30 9H-23L-17 28Q0 46 17 28L23 9H30V50H-30Z '+wardrobe[i]+'"/>';
    return '<button data-key="'+key+'" data-value="'+(key==='preset'?name:i)+'"><svg aria-hidden="true" class="shape" viewBox="-48 0 96 100">'+art+'</svg>'+name+'</button>';
  }).join('')+'</div>');
}
function renderControls(){
  $('h1').textContent=tab;
  for(const el of document.querySelectorAll('nav button'))el.setAttribute('aria-pressed',el.dataset.tab===tab);
  const panel=$('#controls');
  if(tab==='Body')panel.innerHTML=sectionBody();
  if(tab==='Hair')panel.innerHTML=choices('Hairstyle','hair',haircuts)+swatches('hairColor');
  if(tab==='Outfit')panel.innerHTML=choices('Style','outfit',outfits)+swatches('cloth');
  if(tab==='Face')panel.innerHTML=sliders(['jaw','eyes','lips'])+swatches('eyeColor');
  if(tab==='Accessories')panel.innerHTML=section('Gold jewelry',tabs.Accessories.slice(1).map(key=>'<button class="switch" role="switch" data-key="'+key+'">'+labels[key]+'<span></span></button>').join(''));
  $('#resetSection').title='Reset '+tab.toLowerCase(); $('aside').scrollTop=0;
}
function sectionBody(){return choices('Body type','preset',Object.keys(presets))+sliders(measures)+swatches('skin')}
function bind(){
  for(const [title,[symbol]] of Object.entries(tabs)){
    const b=document.createElement('button');b.innerHTML=icon(symbol)+title;b.dataset.tab=title;
    b.onclick=()=>{if(tab===title)return;tab=title;renderControls();refresh();studio.focus(tab)};
    $('nav').append(b);
  }
  $('#controls').onclick=e=>{
    const button=e.target.closest('button');if(!button)return;
    const {key,value}=button.dataset;
    commit(key==='preset'?presetValues(value):{[key]:value===undefined?!state[key]:+value});
  };
  $('#controls').oninput=e=>{
    if(e.target.type!=='range')return;
    if(!editStart)editStart=state;
    state={...state,[e.target.name]:+e.target.value};changed=true;refresh();clearTimeout(timer);timer=setTimeout(persist,250);
  };
  $('#controls').onchange=()=>{if(editStart){remember(editStart);editStart=null;refresh();persist()}};
  $('#resetSection').onclick=()=>commit(Object.fromEntries(tabs[tab].slice(1).map(k=>[k,defaults[k]])));
  $('#back').onclick=()=>travel(undo,redo);$('#forward').onclick=()=>travel(redo,undo);
  $('#saveLook').onclick=()=>persist(true);$('#load').onclick=()=>{if(saved){commit(saved);studio.reset();notice('Saved look loaded')}};
  $('#random').onclick=()=>{
    const values={};
    for(const key of Object.keys(defaults)){
      const [lo,hi]=limits(key);
      values[key]=typeof state[key]==='boolean'?Math.random()>.4:lo+Math.floor(Math.random()*(1+hi-lo));
    }
    commit(values);
  };
  $('#in').onclick=()=>studio.zoom(.8);$('#out').onclick=()=>studio.zoom(1.25);$('#home').onclick=()=>studio.reset();
  document.addEventListener('keydown',e=>{
    if(!(e.ctrlKey||e.metaKey))return;
    const key=e.key.toLowerCase();
    if(!['z','y','s'].includes(key))return;
    e.preventDefault();
    if(key==='s') persist(true);else if(key==='y'||e.shiftKey)travel(redo,undo);else travel(undo,redo);
  });
}
await restore();
studio=startStage($('#stage'),$('#frame'),state);
bind();renderControls();refresh();$('#status').hidden=true;
