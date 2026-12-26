import {parseGLB,fitPreview,disposeGLB,PreviewError} from './preview.js';
import {listing,samples,names,makePreset,readDraft,readPreset} from './project.js';

const $=selector=>document.querySelector(selector);
const all=selector=>document.querySelectorAll(selector);
const stamp=new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit'});

export function createWorkspace({studio,defaults,valid,notice,replaceState,showPanel,silhouette,getState}){
  let active='builtin',name=names.builtin,linked=false,reselect=false,format='',size=0;
  let generation=0,request,presetRead=0,searchTimer,pendingPreset=false;
  let store,saved,mode='opening',writes=Promise.resolve(),debounce,revision=0,epoch=0,dirty=false;
  const snapshot=()=>makePreset(getState(),reselect?'local':active,linked);
  function log(text){
    const list=$('#events'),item=document.createElement('li'),time=document.createElement('time');
    time.textContent=stamp.format(new Date());
    const label=document.createElement('span');label.textContent=text;
    item.append(label,time);list.prepend(item);
    while(list.children.length>24)list.lastChild.remove();
    list.scrollTop=0;
  }
  function feedback(selector,text=''){
    const el=$(selector);el.hidden=!text;el.textContent=text;
    if(text)el.scrollIntoView({block:'nearest'});
  }
  function page(key){
    if($('#workspace').hidden)showPanel('Omnicraft');
    for(const b of all('.pages button'))b.setAttribute('aria-pressed',b.dataset.page===key);
    for(const section of all('[data-view]'))section.hidden=section.dataset.view!==key;
    feedback('#projectMessage');$('#workspaceBody').scrollTop=0;
  }
  function confirmAction(title,description,action,accept){
    const dialog=$('#confirmProject');
    if(dialog.open)return;
    $('#question').textContent=title;$('#consequence').textContent=description;
    $('#confirmAction').textContent=action;dialog.returnValue='cancel';
    dialog.onclose=()=>{if(dialog.returnValue==='confirm')accept()};
    dialog.showModal();
  }
  function storageStatus(short,detail,error=false){
    const status=$('#storageStatus');status.textContent=short;status.classList.toggle('unsaved',error);
    $('#projectStatus').textContent=detail;
    $('#retrySave').hidden=!error||mode==='invalid';
    $('#clearProject').disabled=['opening','clearing'].includes(mode);
  }
  function unavailable(invalid=false){
    mode=invalid?'invalid':'offline';
    storageStatus('Not saved',invalid?'Unsupported draft. Download the current preset or clear the project to reset storage.':'Local storage unavailable. Download JSON to keep your work.',true);
    notice(invalid?'Unrecognized local draft':'Not saved on this device',()=>page('export'),'Project status');
  }
  function savedStatus(){storageStatus('Saved locally','Project saved in this browser.')}
  async function openStore(){
    await window.hyper3d.ready();
    return window.hyper3d.storage.open({appId:'d9rwe0ua',scope:'anonymous'});
  }
  function save(manual=false){
    if(!manual)cancelPendingPreset();
    clearTimeout(debounce);dirty=true;
    if(mode!=='ready'){
      if(manual)notice('Not saved on this device',()=>page('export'),'Project status');
      return;
    }
    const project=snapshot(),id=++revision,session=epoch;
    storageStatus('Saving…','Saving in this browser…');
    writes=writes.then(async()=>{
      if(session!==epoch||mode!=='ready')return;
      const look=manual?project.avatar:saved;
      await store.set('studio',{version:1,draft:project.avatar,saved:look,project});
      if(session!==epoch)return;
      if(manual){saved=look;$('#load').hidden=false;notice('Look saved on this device')}
      if(id===revision){dirty=false;savedStatus()}
    }).catch(()=>{if(session===epoch)unavailable()});
  }
  function schedule(){
    cancelPendingPreset();
    clearTimeout(debounce);dirty=true;revision++;
    if(mode==='ready')storageStatus('Saving…','Saving in this browser…');
    debounce=setTimeout(save,250);
  }
  async function connect(){
    const session=++epoch;
    mode='opening';storageStatus('Opening…','Checking local storage…');
    let record;
    try{
      await writes;store?.close();store=await openStore();record=await store.get('studio');
    }catch{unavailable();return}
    let previous;
    try{previous=readDraft(record,valid)}catch{unavailable(true);return}
    const resume=()=>{
      if(session!==epoch)return;
      saved=previous?.saved;$('#load').hidden=!saved;mode='ready';
      $('#notice').hidden=true;
      if(dirty)save();
      else if(previous){restoreProject(previous.preset);savedStatus();log('Restored local project')}
      else storageStatus('Local','New project. Changes save in this browser.');
    };
    if(previous&&dirty){
      mode='offline';storageStatus('Not saved','Retry to replace the previous draft or download your current preset.',true);
      confirmAction('Replace local draft?','Save the current project over the earlier draft in this browser?','Replace draft',resume);
    }else resume();
  }
  async function clearProject(){
    ++epoch;clearTimeout(debounce);clearTimeout(searchTimer);presetRead++;revision++;dirty=false;
    mode='clearing';storageStatus('Clearing…','Clearing this project…');
    setBuiltin();linked=false;renderLinks();replaceState(defaults);
    $('#catalogSearch').value='';filterCatalog(false);$('#events').replaceChildren();
    $('#notice').hidden=true;log('Project reset');
    try{
      await writes;store?.close();store=await openStore();
      const old=await store.get('studio');
      if(valid(old?.saved)){saved=old.saved;$('#load').hidden=false}
      if(saved)await store.set('studio',{version:1,draft:defaults,saved});
      else await store.remove('studio');
      mode='ready';storageStatus('Local','Project cleared.');notice('Project cleared');
      if(dirty)save();
    }catch{
      mode='offline';dirty=true;
      storageStatus('Not saved','Session cleared. The previous browser draft could not be cleared.',true);
      notice('Could not clear the stored draft');
    }
  }
  function renderLinks(){
    $('#canvasLinks').hidden=!linked;
    $('#addMint').disabled=linked;
    $('#addMint').lastChild.textContent=linked?'Listing added':'Add listing to project';
    $('#addMint use').setAttribute('href',linked?'#check':'#plus');
    for(const node of all('[data-links]')){
      if(!linked){node.textContent='No saved links';continue}
      const link=document.createElement('a');link.href=listing.url;link.target='_blank';link.rel='noopener noreferrer';
      link.textContent='Mint · Free GLB models ↗';link.title=listing.license+' — check each listing';
      link.onclick=()=>log('Opened the Mint listing');
      const remove=document.createElement('button');remove.textContent='Remove';remove.setAttribute('aria-label','Remove Mint listing');
      remove.onclick=()=>{linked=false;renderLinks();log('Removed Mint link');save()};
      node.replaceChildren(link,remove);
    }
  }
  function filterCatalog(record=true){
    const query=$('#catalogSearch').value.trim().toLowerCase();
    const found=query.split(/\s+/).every(word=>'mint free glb models 3d cc0 collection catalog gltf'.includes(word));
    $('#mintResult').hidden=!found;$('#noResults').hidden=found;
    clearTimeout(searchTimer);
    if(record)searchTimer=setTimeout(()=>log(query?'Catalog search · '+(found?'1 match':'no matches'):'Catalog search cleared'),350);
  }
  function renderModel(){
    for(const node of all('[data-model-name]'))node.textContent=name;
    for(const button of all('[data-model]'))button.setAttribute('aria-pressed',button.dataset.model===active);
    const builtin=active==='builtin';
    $('#modelDetail').textContent=builtin?'Editable · Adult':(active==='local'?format:'Bundled GLB')+' · Preview only';
    $('#activeModel .portraitThumb').hidden=!builtin;$('.modelIcon').hidden=builtin;
    $('#editModel use').setAttribute('href',builtin?'#pencil':'#grid');
    $('#activeModel').title=builtin?'Customize avatar':'Choose a different model';
    $('#userSlot').textContent=active==='local'?name+' · Replace':'Import your model';
    feedback('#toolResult');feedback('#projectMessage');
  }
  function report(phase,text){
    const preview=active!=='builtin';
    $('#previewBar').hidden=phase==='idle';$('.previewInfo').hidden=!preview;
    $('#previewState bdi').textContent=$('#previewState bdi').title=preview?name:'';
    $('#returnAvatar').hidden=!preview&&phase!=='loading';$('#dismiss').hidden=phase!=='error';
    $('#importStatus').dataset.phase=phase;$('#importStatus').textContent=text;
  }
  function ready(){
    if(reselect)report('error','Reselect your local model in Imports. The built-in avatar is on stage.');
    else if(active==='builtin')report('idle','');
    else report('ready',name+' loaded. Preview only. Edits affect only the built-in avatar.');
  }
  function cancelLoad(){generation++;request?.abort();pendingPreset=false}
  function cancelPendingPreset(){
    if(!pendingPreset)return;
    cancelLoad();ready();log('Preset load cancelled by edit');notice('Kept your new changes. Preset load cancelled.');
  }
  function setBuiltin(){
    cancelLoad();studio.showPreview(null);active='builtin';name=names.builtin;format='';size=0;reselect=false;
    renderModel();ready();
  }
  function revert(){setBuiltin();studio.reset();save();log('Returned to built-in avatar')}
  async function loadModel(key,file=null,afterLoad=null){
    if(!file&&!Object.hasOwn(samples,key))return;
    cancelLoad();const id=generation;
    const label=file?.name??names[key];
    const isText=/\.gltf$/i.test(label);
    request=new AbortController();
    report('loading','Opening '+label.slice(0,64)+'…');
    let gltf,bytes;
    try{
      if(file){
        if(!/\.(glb|gltf)$/i.test(file.name))throw new PreviewError('Choose a .glb or .gltf file.');
        bytes=await file.arrayBuffer();
      }else{
        const response=await fetch(samples[key],{signal:request.signal,mode:'same-origin',redirect:'error'});
        if(!response.ok)throw new PreviewError('Sample unavailable. Retry in Kit Library.');
        bytes=await response.arrayBuffer();
      }
      if(id!==generation)return;
      gltf=await parseGLB(bytes,isText);
    }catch(error){
      if(id!==generation)return;
      pendingPreset=false;
      console.warn('Model read failed',error);
      report('error',error instanceof PreviewError?error.message:'Could not read the model. Use a self-contained GLB or glTF 2.0 file.');
      log('Model import failed');return;
    }
    if(id!==generation){disposeGLB(gltf);return}
    pendingPreset=false;
    try{
      const preview=fitPreview(gltf);studio.showPreview(preview);
    }catch(error){
      disposeGLB(gltf);console.warn('Preview initialization failed',error);
      report('error',error instanceof PreviewError?error.message:'Could not display this mesh. Check WebGL compatibility.');
      log('Preview initialization failed');return;
    }
    active=key;name=label;format=isText?'glTF':'GLB';size=bytes.byteLength;reselect=false;
    renderModel();log(file?'Imported local '+format:'Opened '+label);
    if(afterLoad)afterLoad();else save();
    ready();
  }
  function applySettings(project){
    linked=project.links.length>0;renderLinks();replaceState(project.avatar);
    reselect=project.model==='local';
  }
  function restoreProject(project){
    setBuiltin();applySettings(project);ready();
    const start=revision;
    if(Object.hasOwn(samples,project.model))loadModel(project.model,null,()=>{if(start!==revision)save()});
  }
  function loadProject(project){
    const apply=()=>{
      applySettings(project);save();log('Loaded JSON preset');notice('Project preset loaded');
    };
    if(Object.hasOwn(samples,project.model)){
      loadModel(project.model,null,apply);pendingPreset=true;
    }
    else{setBuiltin();apply();ready()}
  }
  async function selectPreset(file){
    const id=++presetRead;
    try{
      const project=await readPreset(file,valid);
      if(id!==presetRead)return;
      confirmAction('Load project preset?','Replace the current avatar settings, model selection and project links? Local files must be selected again.','Load preset',()=>loadProject(project));
    }catch(error){
      if(id!==presetRead)return;
      log('JSON preset rejected');feedback('#projectMessage',error.message);notice(error.message);
    }
  }
  function download(){
    const blob=new Blob([JSON.stringify(snapshot(),null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download='afterglow-project.json';document.body.append(link);
    link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
    const text='JSON download requested.'+(active==='local'||reselect?' Reselect your local model after loading.':'');
    notice(text);log('Exported JSON preset');return text;
  }
  function assist(tool){
    let text;
    if(tool==='inspect'){
      const info=studio.inspect();
      text=name+' · '+(format?format+' 2.0 · '+(size/1024).toFixed(1)+' KB':'Procedural avatar')+'\n'+
        info.meshes+' meshes · '+info.triangles.toLocaleString()+' triangles · '+info.materials+' materials · '+info.clips+' animation clips';
      log('Inspected active model');
    }else if(tool==='license'){
      text=active==='builtin'?'Built-in procedural Afterglow avatar.':active==='local'?'Local file supplied by you.':'Base mesh bundled with Afterglow.';
      text+=' License unknown. Check the creator’s terms before reuse. Saved listings do not grant rights to this model.';
      log('Reviewed license information');
    }else if(tool==='fit'){
      studio.reset();text='Fitted '+name+' to the stage.';log('Fitted model to stage');
    }else if(tool==='revert'){
      revert();text='Built-in avatar active. Select Body to edit.';
    }else if(tool==='save'){save();text=download()}
    feedback('#toolResult',text);
  }
  function bind(){
    const picker=$('#glbFile'),sample=$('#sample'),preset=$('#presetFile');
    for(const button of all('[data-page]'))button.onclick=()=>page(button.dataset.page);
    for(const button of all('[data-tool]'))button.onclick=()=>assist(button.dataset.tool);
    for(const button of all('[data-model]')){
      const key=button.dataset.model;
      if(key!=='builtin')button.querySelector('svg').innerHTML=silhouette(key==='female'?2:1);
      button.onclick=()=>key==='builtin'?revert():loadModel(key);
    }
    $('#activeModel').onclick=()=>active==='builtin'?showPanel('Body'):page('kits');
    $('#findModels').onclick=()=>{page('kits');$('#catalogSearch').focus()};
    $('#catalogSearch').oninput=()=>filterCatalog();
    $('#mintLink').onclick=()=>log('Opened the Mint listing');
    $('#addMint').onclick=()=>{linked=true;renderLinks();log('Added Mint link to project');save();notice('Mint link added to project')};
    $('#retrySave').onclick=connect;
    $('#clearProject').onclick=()=>confirmAction('Clear this project?','Reset the avatar, preview, project links and activity in this browser. Your separately saved look is kept.','Clear project',clearProject);
    $('#download').onclick=download;
    for(const button of all('[data-load]'))button.onclick=()=>preset.click();
    preset.onchange=()=>{const file=preset.files[0];preset.value='';if(file)selectPreset(file)};
    $('#openGLB').disabled=sample.disabled=false;
    for(const button of all('#openGLB,[data-import]'))button.onclick=()=>picker.click();
    picker.onchange=()=>{const file=picker.files[0];picker.value='';if(file)loadModel('local',file)};
    sample.onchange=()=>{const key=sample.value;sample.value='';loadModel(key)};
    $('#returnAvatar').onclick=()=>{setBuiltin();save();log('Returned to built-in avatar');$('#openGLB').focus()};
    $('#dismiss').onclick=()=>{if(reselect)report('idle','');else ready();$('#openGLB').focus()};
  }
  return {
    async open(){bind();renderModel();renderLinks();log('Studio opened');await connect()},
    save,schedule,savedLook:()=>saved,
    updatePortrait(){
      if($('#workspace').hidden)return;
      try{studio.portrait(all('.portraitThumb'))}catch(error){console.warn('Portrait unavailable',error)}
      if(active==='builtin'&&!$('#toolResult').hidden)feedback('#toolResult');
    }
  };
}
