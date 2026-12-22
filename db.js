// Firebase access for the courts page. index.html talks only to `api` below,
// so a test can swap this file for an in-memory version.
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {getFirestore,doc,getDoc,setDoc,updateDoc,onSnapshot,writeBatch,runTransaction,deleteField}
  from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {getAuth,signInAnonymously,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import cfg from './firebase-config.js';

const app=initializeApp(cfg),fs=getFirestore(app),auth=getAuth(app);

// Everyone gets a silent anonymous sign-in: no login screen, but the database
// can tell editors (who joined via the edit link) from players.
let uidP=null;
function uid(){
  return uidP||(uidP=new Promise((res,rej)=>{
    const stop=onAuthStateChanged(auth,u=>{if(u){stop();res(u.uid)}});
    signInAnonymously(auth).catch(e=>{stop();uidP=null;rej(e)});
  }));
}
const joined={};
async function join(sid){
  if(!joined[sid])joined[sid]=uid().then(u=>setDoc(doc(fs,'sessions',sid,'members',u),{t:Date.now()})).catch(e=>{delete joined[sid];throw e});
  return joined[sid];
}

export const api={
  async create(sid,data,vid,view){
    const u=await uid(),b=writeBatch(fs);
    b.set(doc(fs,'sessions',sid),data);
    b.set(doc(fs,'sessions',sid,'members',u),{t:Date.now()});
    b.set(doc(fs,'viewOwner',vid),{sid});
    b.set(doc(fs,'views',vid),view);
    await b.commit();joined[sid]=Promise.resolve();
  },
  join,
  async get(sid){const s=await getDoc(doc(fs,'sessions',sid));return s.exists()?s.data():null},
  watch(sid,cb,err){return onSnapshot(doc(fs,'sessions',sid),{includeMetadataChanges:true},s=>cb(s.exists()?s.data():null,s.metadata),err)},
  watchView(vid,cb,err){return onSnapshot(doc(fs,'views',vid),{includeMetadataChanges:true},s=>cb(s.exists()?s.data():null,s.metadata),err)},
  async update(sid,patch){await join(sid);await updateDoc(doc(fs,'sessions',sid),patch)},
  // Reads the latest session, lets fn build a patch from it, writes it atomically.
  async tx(sid,fn){
    await join(sid);const ref=doc(fs,'sessions',sid);
    return runTransaction(fs,async t=>{const s=await t.get(ref);const p=fn(s.data());if(p)t.update(ref,p);return p});
  },
  async writeView(sid,vid,view){await join(sid);await setDoc(doc(fs,'views',vid),view)},
  // Court bookings ("Корти"): one document per club, the id is the organizers' link.
  async createClub(cid,data){await uid();await setDoc(doc(fs,'clubs',cid),data)},
  watchClub(cid,cb,err){return onSnapshot(doc(fs,'clubs',cid),{includeMetadataChanges:true},s=>cb(s.exists()?s.data():null,s.metadata),err)},
  async updateClub(cid,patch){await uid();await updateDoc(doc(fs,'clubs',cid),patch)},
  del:()=>deleteField()
};
