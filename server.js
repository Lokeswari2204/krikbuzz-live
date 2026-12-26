import express from 'express';
import http from 'http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {q,init} from './db.js';
import {attach,broadcast} from './hub.js';
import {s,score,load,nextBall} from './match.js';
import {llm,isAbusive} from './ai.js';
import {BUCKETS} from './logic.js';
const SECRET=process.env.JWT_SECRET;
if(!SECRET)throw new Error('Set JWT_SECRET');
const app=express();app.use(express.json({limit:'10kb'}),express.static('public'));
const h=f=>(req,res,next)=>f(req,res).catch(next);
const fail=(res,code,error)=>res.status(code).json({error});
const session=u=>({token:jwt.sign({id:u.id,name:u.name,role:u.role},SECRET,{expiresIn:'7d'}),user:{id:u.id,email:u.email,name:u.name,role:u.role}});
const auth=(req,res,next)=>{try{req.user=jwt.verify((req.headers.authorization||'').replace('Bearer ',''),SECRET);next();}catch{fail(res,401,'Log in first');}};
const demo=(req,res,next)=>req.params.id==='demo'?next():fail(res,404,'Match not found');

app.get('/api/health',(req,res)=>res.json({status:'ok'}));
app.post('/api/auth/signup',h(async(req,res)=>{
  const {email,password,name}=req.body||{};
  if(!/^\S+@\S+\.\S+$/.test(email||'')||String(password||'').length<6||!String(name||'').trim())return fail(res,400,'Give a name, a valid email and a password of 6+ characters');
  const [u]=await q('INSERT INTO users(email,name,hash) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING *',[email.toLowerCase(),String(name).slice(0,40),await bcrypt.hash(String(password),10)]);
  u?res.status(201).json(session(u)):fail(res,409,'Email already registered');
}));
app.post('/api/auth/login',h(async(req,res)=>{
  const [u]=await q('SELECT * FROM users WHERE email=$1',[String(req.body?.email||'').toLowerCase()]);
  u&&await bcrypt.compare(String(req.body.password||''),u.hash)?res.json(session(u)):fail(res,401,'Wrong email or password');
}));
app.get('/api/matches',(req,res)=>res.json({matches:[{id:'demo',title:'Puducherry Sharks v Chennai Kites',status:'live',lastSeq:s.seq,score:score()}]}));
app.get('/api/matches/:id/balls',demo,h(async(req,res)=>res.json({balls:await q('SELECT * FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq',['demo',parseInt(req.query.since)||0])})));
app.post('/api/matches/:id/predictions',demo,auth,h(async(req,res)=>{
  const {innings,over,bucket}=req.body||{};
  if(![1,2].includes(innings)||!Number.isInteger(over)||over<1||over>20||!BUCKETS.includes(bucket))return fail(res,400,'Invalid prediction');
  const o=score().openFrom;
  if(innings<o.innings||(innings===o.innings&&over<o.over))return fail(res,409,'That over is locked');
  const rows=await q('INSERT INTO predictions VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING *',['demo',s.loop,innings,over,req.user.id,bucket]);
  rows.length?res.status(201).json({prediction:rows[0]}):fail(res,409,'You already predicted this over');
}));
app.get('/api/matches/:id/leaderboard',demo,h(async(req,res)=>res.json({leaderboard:await q(`SELECT u.name,COALESCE(SUM(p.points),0)::int points FROM predictions p JOIN users u ON u.id=p.user_id WHERE p.match_id='demo' GROUP BY u.id ORDER BY points DESC,u.name LIMIT 20`)})));
app.get('/api/matches/:id/chat',demo,h(async(req,res)=>res.json({messages:(await q(`SELECT name,text FROM chats WHERE match_id='demo' ORDER BY id DESC LIMIT 30`)).reverse()})));
const hits=new Map();
app.post('/api/matches/:id/chat',demo,auth,h(async(req,res)=>{
  const text=String(req.body?.text||'').trim().slice(0,300);
  if(!text)return fail(res,400,'Type a message');
  const now=Date.now(), recent=(hits.get(req.user.id)||[]).filter(t=>now-t<10000);
  if(recent.length>=5)return fail(res,429,'Slow down: 5 messages per 10 seconds');
  hits.set(req.user.id,[...recent,now]);
  if(await isAbusive(text))return fail(res,422,'Message blocked as abusive');
  await q('INSERT INTO chats(match_id,name,text) VALUES($1,$2,$3)',['demo',req.user.name,text]);
  broadcast('demo',{type:'chat',name:req.user.name,text});
  res.status(201).json({ok:true});
}));

// The LLM only picks a question type; every number comes from SQL.
const WHERE=`FROM balls WHERE match_id='demo' AND loop=$1`;
const top=async(col,expr,cond,unit)=>{
  const [r]=await q(`SELECT ${col} n,${expr}::int v ${WHERE} ${cond} GROUP BY ${col} ORDER BY v DESC LIMIT 1`,[s.loop]);
  return r?`${r.n}, with ${r.v} ${unit} in this match.`:'No data for that yet.';
};
const count=async(cond,label)=>`${(await q(`SELECT COUNT(*)::int v ${WHERE} AND ${cond}`,[s.loop]))[0].v} ${label} in this match.`;
const INTENTS={
  top_scorer:()=>top('batter','SUM(runs)','','runs'),
  top_wicket_taker:()=>top('bowler','COUNT(*)','AND wicket','wickets'),
  score:async()=>{const c=score();return `${c.runs}/${c.wickets} after ${c.overs} overs, innings ${c.innings}.`;},
  run_rate:async()=>`The run rate is ${score().runRate}.`,
  sixes:()=>count('runs=6','sixes'),
  fours:()=>count('runs=4','fours')
};
const RULES=[['top_wicket_taker',/most wickets|best bowler|wicket.?taker/i],['top_scorer',/top.?scor|most runs/i],['run_rate',/run.?rate/i],['sixes',/how many six/i],['fours',/how many (four|boundar)/i],['score',/(what.*score|current score)/i]];
app.post('/api/matches/:id/ask',demo,auth,h(async(req,res)=>{
  const question=String(req.body?.question||'').slice(0,200);
  const v=await llm(`Classify a question about the CURRENT match. Reply with one word: ${Object.keys(INTENTS).join(', ')} or unsupported. Use unsupported for predictions, history, specific players, specific overs or anything else.`,question);
  const intent=v?v.toLowerCase():RULES.find(([,r])=>r.test(question))?.[0];
  res.json({answer:Object.hasOwn(INTENTS,intent)?await INTENTS[intent]():"I can't answer that from this match's data. Ask about the score, run rate, top scorer, top wicket taker, fours or sixes."});
}));
app.post('/api/matches/:id/simulate',demo,auth,h(async(req,res)=>{
  if(req.user.role!=='admin')return fail(res,403,'Admins only');
  await nextBall();res.json({seq:s.seq});
}));
app.use((e,req,res,next)=>{console.error(e);fail(res,e.status||500,'Something went wrong');});

await init();
const {ADMIN_EMAIL:ae,ADMIN_PASSWORD:ap}=process.env;
if(ae&&ap)await q(`INSERT INTO users(email,name,hash,role) VALUES($1,'Admin',$2,'admin') ON CONFLICT(email) DO UPDATE SET role='admin',hash=$2`,[ae.toLowerCase(),await bcrypt.hash(ap,10)]);
await load();
const server=http.createServer(app);attach(server);
server.listen(process.env.PORT||3000,()=>setInterval(()=>nextBall().catch(console.error),2500));
