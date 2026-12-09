const $ = id => document.getElementById(id);
const STORAGE_KEY = "diarioPastelVaultV1";
let vaultKey = null, pages = [], current = 0, setupPattern = [], unlockPattern = [], drawing = false;

function bytesToB64(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes)))}
function b64ToBytes(str){return Uint8Array.from(atob(str),c=>c.charCodeAt(0))}
async function deriveKey(secret, salt){
  const enc = new TextEncoder();
  const material = await crypto.subtle.importKey("raw",enc.encode(secret),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:180000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
async function encryptData(data,key){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(data)));
  return {iv:bytesToB64(iv),data:bytesToB64(cipher)};
}
async function decryptData(box,key){
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:b64ToBytes(box.iv)},key,b64ToBytes(box.data));
  return JSON.parse(new TextDecoder().decode(plain));
}
function setMessage(msg){$("lockMessage").textContent=msg}
function makeGrid(id,which){
  const grid=$(id); grid.innerHTML="";
  for(let i=0;i<9;i++){const b=document.createElement("button");b.type="button";b.className="pattern-dot";b.dataset.dot=i;b.addEventListener("pointerdown",e=>{e.preventDefault();startPattern(which,i)});b.addEventListener("pointerenter",()=>{if(drawing)addPattern(which,i)});grid.appendChild(b)}
  grid.addEventListener("pointerup",()=>drawing=false);grid.addEventListener("pointerleave",()=>drawing=false);
}
function startPattern(which,i){drawing=true;if(which==="setup")setupPattern=[];else unlockPattern=[];document.querySelectorAll(`#${which}Grid .pattern-dot`).forEach(x=>x.classList.remove("active"));addPattern(which,i)}
function addPattern(which,i){const arr=which==="setup"?setupPattern:unlockPattern;if(!arr.includes(i)){arr.push(i);document.querySelector(`#${which}Grid [data-dot="${i}"]`).classList.add("active")}}
function clearPattern(which){if(which==="setup")setupPattern=[];else unlockPattern=[];document.querySelectorAll(`#${which}Grid .pattern-dot`).forEach(x=>x.classList.remove("active"))}
makeGrid("setupGrid","setup");makeGrid("unlockGrid","unlock");
$("clearSetupPattern").onclick=()=>clearPattern("setup");$("clearUnlockPattern").onclick=()=>clearPattern("unlock");

function secretFromSetup(){
 const type=$("lockType").value;
 if(type==="pattern") return setupPattern.length>=4?`pattern:${setupPattern.join("-")}`:"";
 const val=$("setupSecret").value.trim();
 if(type==="pin" && !/^\d{4,12}$/.test(val)) return "";
 if(type==="word" && val.length<4) return "";
 return `${type}:${type==="word"?val.toLocaleLowerCase():val}`;
}
function showLock(){
 $("lockScreen").classList.remove("hidden");$("journalApp").classList.add("hidden");
 const existing=localStorage.getItem(STORAGE_KEY);
 if(existing){try{const m=JSON.parse(existing);const pat=m.lockType==="pattern";$("unlockInputWrap").classList.toggle("hidden",pat);$("patternUnlock").classList.toggle("hidden",!pat);$("unlockLabel").textContent=m.lockType==="word"?"Palabra clave":"Código";}catch(e){}}
 $("setupArea").classList.toggle("hidden",!!existing);$("unlockArea").classList.toggle("hidden",!existing);
 $("lockTitle").textContent=existing?"Bienvenido a tu diario":"Tu diario secreto";
 $("lockDescription").textContent=existing?"Tu pequeño mundo te está esperando.":"Primero, elige cómo quieres protegerlo.";
 $("lockMessage").textContent="";
}
$("lockType").onchange=()=>{
 const pattern=$("lockType").value==="pattern";
 $("setupInputWrap").classList.toggle("hidden",pattern);$("patternSetup").classList.toggle("hidden",!pattern);
 $("secretLabel").textContent=$("lockType").value==="pin"?"Tu código numérico":"Tu palabra clave";
 $("setupSecret").placeholder=$("lockType").value==="pin"?"Mínimo 4 números":"Mínimo 4 caracteres";
};
$("createLock").onclick=async()=>{
 const secret=secretFromSetup();if(!secret){setMessage("Revisa tu clave. La figura necesita 4 puntos; el código, 4 números.");return}
 try{
  const salt=crypto.getRandomValues(new Uint8Array(16));vaultKey=await deriveKey(secret,salt);
  pages=[newPage()];const box=await encryptData(pages,vaultKey);
  localStorage.setItem(STORAGE_KEY,JSON.stringify({salt:bytesToB64(salt),box}));
  openJournal();
 }catch(e){setMessage("No se pudo crear el candado. Abre esta página en un navegador actualizado.")}
};
$("unlockButton").onclick=async()=>{
 const meta=JSON.parse(localStorage.getItem(STORAGE_KEY)||"null");if(!meta)return showLock();
 let secret;
 if(meta.type==="pattern" || $("patternUnlock").classList.contains("hidden")===false) secret=unlockPattern.length>=4?`pattern:${unlockPattern.join("-")}`:"";
 else {const type=meta.lockType||"pin";const v=$("unlockSecret").value.trim();secret=`${type}:${type==="word"?v.toLocaleLowerCase():v}`}
 if(!secret){setMessage("Completa tu clave o dibuja la figura.");return}
 try{vaultKey=await deriveKey(secret,b64ToBytes(meta.salt));pages=await decryptData(meta.box,vaultKey);if(!Array.isArray(pages)||!pages.length)pages=[newPage()];current=0;openJournal()}
 catch(e){setMessage("Esa no es la clave correcta. Inténtalo otra vez.");clearPattern("unlock")}
};
// Keep lock type metadata in a small non-secret field for the unlock screen.
const originalCreate = $("createLock").onclick;
$("createLock").onclick = async()=>{
 const type=$("lockType").value;const secret=secretFromSetup();if(!secret){setMessage("Revisa tu clave. La figura necesita 4 puntos; el código, 4 números.");return}
 try{const salt=crypto.getRandomValues(new Uint8Array(16));vaultKey=await deriveKey(secret,salt);pages=[newPage()];const box=await encryptData(pages,vaultKey);localStorage.setItem(STORAGE_KEY,JSON.stringify({salt:bytesToB64(salt),box,lockType:type}));openJournal()}
 catch(e){setMessage("No se pudo crear el candado. Abre esta página en un navegador actualizado.")}
};
$("lockType").addEventListener("change",()=>{const t=$("lockType").value;$("unlockInputWrap").classList.toggle("hidden",t==="pattern");$("patternUnlock").classList.toggle("hidden",t!=="pattern")});
function newPage(){return {title:"",text:"",created:new Date().toISOString(),updated:"",stickers:[],notes:[]}}
function openJournal(){$("lockScreen").classList.add("hidden");$("journalApp").classList.remove("hidden");render()}
async function save(){
 if(!vaultKey)return;
 const meta=JSON.parse(localStorage.getItem(STORAGE_KEY));meta.box=await encryptData(pages,vaultKey);localStorage.setItem(STORAGE_KEY,JSON.stringify(meta));renderTabs();
}
let saveTimer;
function queueSave(){clearTimeout(saveTimer);saveTimer=setTimeout(save,250)}
function hasContent(p){return !!(p.title.trim()||p.text.trim()||p.stickers.length||p.notes.some(n=>n.text.trim()))}
function formatDate(iso){return new Date(iso).toLocaleDateString("es-AR",{day:"2-digit",month:"short",year:"numeric"})}
function render(){
 const p=pages[current];$("pageNumber").textContent=`HOJA ${current+1}`;$("todayLabel").textContent=formatDate(p.updated||p.created);
 $("pageTitle").value=p.title;$("pageText").value=p.text;$("wordCount").textContent=`${(p.text.trim().match(/\S+/g)||[]).length} palabras`;
 $("pageCounter").textContent=`${current+1} / ${pages.length}`;
 $("prevPage").disabled=current===0;$("nextPage").disabled=current===pages.length-1;
 renderTabs();renderDecorations();
}
function renderTabs(){
 const box=$("dateTabs");box.innerHTML="";
 pages.forEach((p,i)=>{if(!hasContent(p))return;const b=document.createElement("button");b.className="date-tab"+(i===current?" active":"");b.textContent=formatDate(p.updated||p.created);b.onclick=()=>{current=i;render()};box.appendChild(b)});
 if(!box.children.length){const empty=document.createElement("p");empty.className="side-hint";empty.textContent="Todavía no hay fechas. Escribe en una hoja para crear la primera.";box.appendChild(empty)}
}
function renderDecorations(){
 const p=pages[current];let old=document.querySelector(".decoration-layer");if(old)old.remove();
 const layer=document.createElement("div");layer.className="decoration-layer";layer.style.cssText="position:absolute;left:58px;right:52px;bottom:52px;display:flex;flex-wrap:wrap;gap:7px;pointer-events:none";
 p.stickers.forEach(s=>{const span=document.createElement("span");span.className="sticker-on-page";span.textContent=s;layer.appendChild(span)});
 $("pageText").parentElement.appendChild(layer);
 let notes=document.querySelector(".notes-layer");if(notes)notes.remove();notes=document.createElement("div");notes.className="notes-layer";notes.style.cssText="position:absolute;right:14px;top:110px;display:flex;flex-direction:column;gap:8px;width:115px;z-index:4";
 p.notes.forEach((n,i)=>{const d=document.createElement("div");d.style.cssText=`background:${({pink:"#f8dce7",yellow:"#fff0bd",lilac:"#e9def8",mint:"#d9f0e4"})[n.color]};padding:8px;min-height:65px;box-shadow:2px 4px 9px #7772;transform:rotate(${i%2?2:-2}deg);font-size:11px;white-space:pre-wrap`;const t=document.createElement("div");t.textContent=n.text||"Nota...";d.appendChild(t);const del=document.createElement("button");del.textContent="×";del.style.cssText="float:right;background:transparent;color:#877";del.onclick=()=>{pages[current].notes.splice(i,1);save();renderDecorations()};d.appendChild(del);notes.appendChild(d)});
 $("pageText").parentElement.appendChild(notes);
}
$("pageTitle").addEventListener("input",()=>{pages[current].title=$("pageTitle").value;pages[current].updated=new Date().toISOString();queueSave();$("todayLabel").textContent=formatDate(pages[current].updated)});
$("pageText").addEventListener("input",()=>{pages[current].text=$("pageText").value;pages[current].updated=new Date().toISOString();$("wordCount").textContent=`${(pages[current].text.trim().match(/\S+/g)||[]).length} palabras`;$("todayLabel").textContent=formatDate(pages[current].updated);queueSave()});
$("addPage").onclick=async()=>{if(current===pages.length-1 && !hasContent(pages[current])){ $("pageText").focus();return }pages.push(newPage());current=pages.length-1;await save();render()};
$("prevPage").onclick=()=>{if(current>0){current--;render()}};$("nextPage").onclick=()=>{if(current<pages.length-1){current++;render()}};
$("stickerGrid").addEventListener("click",e=>{const b=e.target.closest("[data-sticker]");if(!b)return;pages[current].stickers.push(b.dataset.sticker);pages[current].updated=new Date().toISOString();save();renderDecorations();renderTabs()});
document.querySelectorAll(".note-choice").forEach(b=>b.onclick=()=>{const text=prompt("¿Qué quieres escribir en tu nota adhesiva?");if(text&&text.trim()){pages[current].notes.push({text:text.trim(),color:b.dataset.color});pages[current].updated=new Date().toISOString();save();renderDecorations();renderTabs()}});
$("addNote").onclick=()=>document.querySelector(".note-choice").click();
$("lockNow").onclick=async()=>{await save();vaultKey=null;pages=[];$("unlockSecret").value="";clearPattern("unlock");showLock()};
showLock();
