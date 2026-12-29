'use strict';
const assert = require('node:assert/strict');
const handler = require('../api/index');
const tokenStore = new Map(), app = { classes: [], quizzes: [], grades: [] }, attempts = new Map();let stateDoc=null;
const oldEnv = { admin: process.env.ADMIN_PASSWORD, username: process.env.ADMIN_USERNAME, session: process.env.SESSION_SECRET, firebase: process.env.FIREBASE_SERVICE_ACCOUNT, project: process.env.FIREBASE_PROJECT_ID,vercel:process.env.VERCEL };delete process.env.VERCEL;
process.env.ADMIN_PASSWORD = 'test-admin-token'; process.env.SESSION_SECRET = 'test-session-token'; process.env.PIN_PEPPER = 'token-test-pin-pepper'; process.env.FIREBASE_PROJECT_ID='fake-test-project'; delete process.env.FIREBASE_SERVICE_ACCOUNT;
const key = p => decodeURIComponent(p);
const dbPath = '../api/_firestore';
const store = require(dbPath);
const old = { get: store.getJson, set: store.setJson, list: store.listJson, entries: store.listEntries, all: store.listAllJson, del: store.deleteJson, create: store.createJson };
store.getJson = async p => p === 'app/state' ? (stateDoc || app) : tokenStore.get(p) ?? attempts.get(p) ?? null;
store.setJson = async (p,v) => { if(p==='app/state'){stateDoc=v;app.classes=v.classes||[];app.quizzes=v.quizzes||[];app.grades=v.grades||[];tokenStore.set(p,v)}else if(p.startsWith('quizAttempts/')){attempts.set(p,v);tokenStore.set(p,v)}else tokenStore.set(p,v) };
store.createJson = async (p,v) => { if (tokenStore.has(p) || attempts.has(p)) { const e = Error('exists'); e.status = 409; throw e; } await store.setJson(p,v); };
store.listJson = async p => [...attempts.entries()].filter(([k])=>k.startsWith(p+'/')).map(([,v])=>v);
store.listEntries = async p => [...attempts.entries()].filter(([k])=>k.startsWith(p+'/')).map(([k,v])=>({id:k.split('/').at(-1),value:v}));
store.listAllJson = async p => [...new Map([...attempts,...tokenStore].filter(([k])=>k.startsWith(p+'/'))).entries()].map(([k,value])=>({path:k,value}));
store.deleteJson = async p => {attempts.delete(p);tokenStore.delete(p)};
function client(){let cookie='';return async(path,{method='GET',body}={})=>{const req={url:path,method,headers:{cookie},body,async on(){}};const res={headersSent:false,writeHead(status,headers){this.status=status;this.headers=headers},end(text){this.text=text}};await handler(req,res);if(res.headers['Set-Cookie'])cookie=res.headers['Set-Cookie'].split(';')[0];return{status:res.status,headers:res.headers,data:JSON.parse(res.text||'{}')}}}
(async()=>{app.classes=[{id:'class-1',name:'Kelas Uji',students:[{id:'student-1',name:'Sita',number:2,pin:'1234'},{id:'student-2',name:'Bima',number:3,pin:'5678'}]}];app.quizzes=[{id:'quiz-1',classId:'class-1',title:'Kuis Uji',published:true,html:'<html><body>Q</body></html>',duration:10},{id:'quiz-2',classId:'class-1',title:'Quiz lain',published:true,html:'<html>Q2</html>'}];
const anon=client();assert.equal((await anon('/api/quiz/quiz-1/token',{method:'POST',body:{studentId:'student-1'}})).status,403);
const admin=client();assert.equal((await admin('/api/admin/pin/initialize',{method:'POST',body:{currentCredential:'test-admin-token',pin:'87654321'}})).status,200);assert.equal((await admin('/api/login',{method:'POST',body:{identifier:'admin',credential:'87654321'}})).status,200);assert.equal((await admin('/api/data',{method:'PUT',body:{classes:app.classes,quizzes:app.quizzes}})).status,200);const publish=await admin('/api/quiz/quiz-1/publish',{method:'POST',body:{published:true}});if(publish.status!==200)throw Error('publish failed '+publish.status+' '+JSON.stringify(publish.data));const created=await admin('/api/quiz/quiz-1/token',{method:'POST',body:{studentIds:['student-1','student-2']}});if(created.status!==201)throw Error('Token generation failed '+created.status+': '+JSON.stringify(created.data));assert.equal(created.status,201);assert.equal(created.data.tokens.length,2);assert.match(created.data.tokens[0].token,/^[A-Za-z0-9_-]{24}$/);assert.equal(created.data.tokens[0].student.name,'Sita');assert.equal(created.data.tokens[1].student.name,'Bima');assert.equal(created.data.tokens[0].link,'/join/'+created.data.tokens[0].token);
const listed=await admin('/api/quiz/quiz-1/tokens');assert.equal(listed.status,200);assert.equal(listed.data.tokens.length,2);assert.equal(listed.data.tokens.find(t=>t.studentId==='student-1').token,created.data.tokens[0].token);assert.equal((await anon('/api/quiz/quiz-1/tokens')).status,403);
// Token lama dicabut tetapi tetap tersimpan sebagai riwayat, token baru dapat dipulihkan.
const rotated=await admin('/api/quiz/quiz-1/token',{method:'POST',body:{studentId:'student-1'}});assert.equal(rotated.status,201);
const history=await admin('/api/quiz/quiz-1/tokens');assert.equal(history.data.tokens.length,3);
const oldEntry=history.data.tokens.find(t=>t.token===created.data.tokens[0].token);assert.ok(oldEntry?.revokedAt);
const token=rotated.data.tokens[0].token,link=client();
assert.equal((await link('/api/token/'+created.data.tokens[0].token)).status,401);const loaded=await link('/api/token/'+token);assert.equal(loaded.status,200);assert.equal(loaded.data.student.name,'Sita');assert.equal((await link('/api/token/'+token+'/quiz/other')).status,401);
assert.equal((await link('/api/token/'+token,{method:'POST',body:{answer:'jawaban'}})).status,201);assert.equal((await link('/api/token/'+token,{method:'POST',body:{answer:'ulang'}})).status,409);
// Expired deadline (start recorded past deadline+grace) refuses submission.
tokenStore.set('quizStarts/class-1/quiz-1/student-2',{startedAt:1,deadline:1});
assert.equal((await link('/api/token/'+created.data.tokens[1].token,{method:'POST',body:{answer:'telat'}})).status,410);
// Reset only target quiz attempts/token; preserve unrelated quiz state.

attempts.set('quizAttempts/class-1/quiz-1/student-1',{studentId:'student-1',quizId:'quiz-1'});attempts.set('quizAttempts/class-1/quiz-1/student-2',{studentId:'student-2',quizId:'quiz-1'});
attempts.set('quizAttempts/class-1/quiz-2/student-1',{studentId:'student-1',quizId:'quiz-2'});
tokenStore.set('quizTokens/token-q1',{digest:'token-q1',quizId:'quiz-1'});tokenStore.set('quizTokens/token-q2',{digest:'token-q2',quizId:'quiz-2'});
app.grades=[{quizId:'quiz-1',score:20},{quizId:'quiz-2',score:80}];assert.equal((await admin('/api/data',{method:'PUT',body:{classes:app.classes,quizzes:app.quizzes,grades:app.grades}})).status,200);
const reset=await admin('/api/quiz/quiz-1/reset-results',{method:'POST'});assert.equal(reset.status,200);assert.equal(reset.data.reset,3);assert.equal(reset.data.revokedTokens,3);assert.equal(attempts.has('quizAttempts/class-1/quiz-1/student-1'),false);assert.equal(attempts.has('quizAttempts/class-1/quiz-1/student-2'),false);assert.equal(attempts.has('quizAttempts/class-1/quiz-2/student-1'),true);assert.equal(tokenStore.has('quizTokens/token-q1'),false);assert.equal(tokenStore.has('quizTokens/token-q2'),true);assert.deepEqual(app.grades,[{quizId:'quiz-2',score:80}]);
console.log('self-check passed: token issue/use-once/reset isolation');})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{store.getJson=old.get;store.createJson=old.create;store.setJson=old.set;store.listJson=old.list;store.listEntries=old.entries;store.listAllJson=old.all;store.deleteJson=old.del;for(const [key,value] of Object.entries(oldEnv)){const name={admin:'ADMIN_PASSWORD',username:'ADMIN_USERNAME',session:'SESSION_SECRET',firebase:'FIREBASE_SERVICE_ACCOUNT',project:'FIREBASE_PROJECT_ID'}[key];if(value===undefined)delete process.env[name];else process.env[name]=value}});
