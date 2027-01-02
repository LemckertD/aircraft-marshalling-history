/* Requires local Firebase emulator + npm packages; never contacts a real project.
   Run: firebase emulators:exec --project demo-marshalling-logbook --only firestore "node --test tests/firebase-rules.test.cjs" */
const test=require('node:test');
const fs=require('node:fs');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,deleteDoc,collection,getDocs}=require('firebase/firestore');
test('Firestore isolates approved users and rejects unsafe writes',async t=>{
 if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Use the local emulator only.');
 const env=await initializeTestEnvironment({projectId:'demo-marshalling-logbook',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
 t.after(()=>env.cleanup());
 const google={email_verified:true,firebase:{sign_in_provider:'google.com'}};
 await env.withSecurityRulesDisabled(async ctx=>{
   await setDoc(doc(ctx.firestore(),'members','alice'),{});
   await setDoc(doc(ctx.firestore(),'members','bob'),{});
 });
 const alice=env.authenticatedContext('alice',google).firestore();
 const bob=env.authenticatedContext('bob',google).firestore();
 const unapproved=env.authenticatedContext('unapproved',google).firestore();
 const anon=env.unauthenticatedContext().firestore();
 const unverified=env.authenticatedContext('alice',{...google,email_verified:false}).firestore();
 const ref=(f,uid='alice',id='parkings~test')=>doc(f,'users',uid,'records',id);
 const data={id:'test',registration:'TEST-01',date:'2027-01-01',time:'',gate:'FICTIEF'};
 const row={kind:'parkings',data,deleted:false,rev:1};
 await assertSucceeds(setDoc(ref(alice),row));
 await assertSucceeds(getDoc(ref(alice)));
 await assertSucceeds(getDocs(collection(alice,'users','alice','records')));
 await assertFails(getDoc(ref(bob)));
 await assertFails(getDoc(ref(anon)));
 await assertFails(getDoc(ref(unverified)));
 await assertFails(getDoc(ref(unapproved,'unapproved')));
 await assertFails(setDoc(doc(unapproved,'members','unapproved'),{}));
 await assertFails(setDoc(ref(bob),{...row,rev:2}));
 await assertFails(setDoc(ref(alice),{...row,rev:2,data:{...data,latitude:52}}));
 await assertFails(setDoc(ref(alice),{...row,rev:2,data:{...data,notes:{gps:52}}}));
 await assertFails(setDoc(ref(alice),{...row,rev:3}));
 await assertFails(deleteDoc(ref(alice)));
 await assertSucceeds(setDoc(ref(alice),{...row,rev:2,deleted:true}));
 await assertSucceeds(setDoc(ref(alice),{...row,rev:3}));
});
