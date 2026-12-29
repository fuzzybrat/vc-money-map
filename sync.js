import config from './firebase-config.js';
// Uses data, save, render and open from the main page script.
const box=document.getElementById('sync'),V='https://www.gstatic.com/firebasejs/13.4.0/';
const show=(text,html='')=>{box.innerHTML=`<p role="status">${text}</p>${html}`};
const btn=(id,label)=>`<button id="${id}">${label}</button>`;
if(config.apiKey==='PASTE_HERE')show('Sync is not set up yet. Your data is saved on this device.');
else start().catch(()=>show('Sync could not load. Your data is still saved on this device.'));
async function start(){
const [{initializeApp},A,F]=await Promise.all(['app','auth','firestore'].map(n=>import(`${V}firebase-${n}.js`)));
const app=initializeApp(config),auth=A.getAuth(app),db=F.getFirestore(app);
let user=null,key=null,salt=null,fresh=false,timer,queue=Promise.resolve();
const ref=()=>F.doc(db,'users',user.uid);
const b64=a=>{let s='';new Uint8Array(a).forEach(c=>s+=String.fromCharCode(c));return btoa(s)};
const bin=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function derive(pass,s){
  const raw=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt:s,iterations:600000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
const open_=async(d,k)=>JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bin(d.iv)},k,bin(d.blob))));
// For each month, the most recently edited copy wins.
const merge=(mine,theirs)=>{const out={...theirs};for(const m in mine)if(!out[m]||(mine[m].at||0)>=(out[m].at||0))out[m]=mine[m];return out};
async function sync(){
  if(!user||!key)return;
  const u=user,k=key,s=salt,wipe=localStorage.getItem('mm-clear')==='1';
  const merged=await F.runTransaction(db,async tx=>{
    const snap=await tx.get(ref());
    // Never recreate a copy that was deleted, or overwrite one with a new passphrase, from another device.
    if(snap.exists()?snap.data().salt!==b64(s):!fresh)throw new Error('reset');
    const all=wipe?{...data}:merge(data,snap.exists()?await open_(snap.data(),k):{});
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const blob=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,new TextEncoder().encode(JSON.stringify(all)));
    tx.set(ref(),{salt:b64(s),iv:b64(iv),blob:b64(blob),updated:F.serverTimestamp()});
    return all});
  fresh=false;if(wipe)localStorage.removeItem('mm-clear');
  if(u!==user)return;
  const next=merge(data,clean(merged)),changed=JSON.stringify(next)!==JSON.stringify(data);
  data=next;
  try{localStorage.setItem(KEY,JSON.stringify(data))}catch(e){}
  if(changed&&!document.activeElement.matches('input,textarea,select'))render();
}
const run=()=>queue=queue.then(sync).then(()=>{if(key)status('Synced and encrypted.')})
  .catch(e=>{if(e.message!=='reset')return status('Saved on this device. Sync will retry when you are online.');
    key=null;return askPass()});
function status(text){show(`${text} Signed in as ${esc(user.email||'your account')}.`,btn('out','Sign out')+btn('wipe','Delete synced data')+btn('close','Delete account'))}
async function askPass(){
  const snap=await F.getDocFromServer(ref());
  const isNew=!snap.exists();
  show(isNew?'Create a sync passphrase (10+ characters). If you forget it, synced data cannot be recovered.':'Enter your sync passphrase.',
   `<form id="passForm"><input type="password" id="pass" aria-label="Passphrase" ${isNew?'minlength="10"':''} required>${isNew?'<input type="password" id="pass2" aria-label="Repeat passphrase" placeholder="Repeat it" required>':''}<button>Unlock</button></form>`+btn('out','Sign out')+(isNew?'':btn('wipe','Forgot it? Delete synced data')));
  document.getElementById('passForm').onsubmit=async e=>{e.preventDefault();
    const p=document.getElementById('pass').value,p2=document.getElementById('pass2');
    if(p2&&p2.value!==p){p2.value='';p2.placeholder='Passphrases did not match';return}
    try{const s=isNew?crypto.getRandomValues(new Uint8Array(16)):bin(snap.data().salt),k=await derive(p,s);
      if(!isNew)await open_(snap.data(),k);
      salt=s;key=k;fresh=isNew;status('Syncing…');run()}
    catch(err){document.getElementById('pass').value='';document.getElementById('pass').placeholder='Wrong passphrase, try again'}};
}
const signIn=()=>A.signInWithPopup(auth,new A.GoogleAuthProvider()).catch(()=>signedOut('Sign-in did not finish. Try again.'));
const signedOut=(text='Sign in to sync across devices. Entries are encrypted before upload.')=>show(text,btn('in','Sign in with Google')+'<a href="privacy.html">Privacy</a>');
box.onclick=async e=>{const id=e.target.id;
  try{
  if(id==='in')await signIn();
  if(id==='out'){
    await queue;
    if(confirm('Also remove your entries from this device? Choose Cancel to keep them here.')){data={};localStorage.removeItem(KEY);localStorage.removeItem('mm-owner');render()}
    await A.signOut(auth)}
  if(id==='wipe'&&confirm('Delete the synced copy? Entries on this device stay.')){key=null;await queue;await F.deleteDoc(ref());await askPass()}
  if(id==='close'&&confirm('Delete your account and synced data? Entries on this device stay.')){
    await A.reauthenticateWithPopup(user,new A.GoogleAuthProvider());
    key=null;await queue;await F.deleteDoc(ref());localStorage.removeItem('mm-owner');await A.deleteUser(user)}
  }catch(err){show('That did not work. Check your connection and try again.',btn('out','Sign out'))}};
addEventListener('mm-save',()=>{clearTimeout(timer);timer=setTimeout(run,1500)});
addEventListener('mm-clear',()=>{if(user){localStorage.setItem('mm-clear','1');run()}});
addEventListener('online',run);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)run()});
A.onAuthStateChanged(auth,async u=>{user=u;key=null;
  if(!u)return signedOut();
  const owner=localStorage.getItem('mm-owner');
  if(owner&&owner!==u.uid){
    if(!confirm('This device holds another account’s entries. Remove them from this device and continue?'))return A.signOut(auth);
    data={};localStorage.removeItem(KEY);render()}
  localStorage.setItem('mm-owner',u.uid);
  askPass().catch(()=>show('Could not reach sync. Reload when you are online.',btn('out','Sign out')))});
}
