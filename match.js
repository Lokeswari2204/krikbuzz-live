import {q} from './db.js';
import {llm} from './ai.js';
import {points} from './logic.js';
import {broadcast,watchers} from './hub.js';
const ID='demo', BAT=['Arun','Vikram','Karthik','Surya','Rahul','Dinesh','Manoj','Naveen','Ajay','Prem','Hari'], BOWL=['Ravi','Sanjay','Imran','Joseph','Kumar'];
export let s;
const fresh=(loop,innings)=>({loop,innings,over:1,legal:0,runs:0,wickets:0,striker:0,other:1,next:2});
export const score=()=>({loop:s.loop,innings:s.innings,runs:s.runs,wickets:s.wickets,overs:`${Math.floor(s.legal/6)}.${s.legal%6}`,
  runRate:s.legal?+(s.runs*6/s.legal).toFixed(2):0,openFrom:{innings:s.innings,over:s.started?s.over+1:s.over}});
export async function load(){
  const [last]=await q('SELECT seq,loop FROM balls WHERE match_id=$1 ORDER BY seq DESC LIMIT 1',[ID]);
  // a restart begins a new loop, so seq keeps rising and old predictions never clash
  s={...fresh(last?last.loop+1:1,1),seq:last?.seq||0,started:false};
}
async function bowl(){
  const x=Math.random(), wicket=x<0.05, extra=x>0.95?1:0;
  const runs=wicket||extra?0:[0,0,0,1,1,1,1,2,2,3,4,4,6][Math.floor(Math.random()*13)];
  const b={seq:s.seq+1,loop:s.loop,innings:s.innings,over:s.over,ball:(s.legal%6)+1,batter:BAT[s.striker],bowler:BOWL[(s.over-1)%5],runs,extra,wicket,legal:!extra};
  b.commentary=wicket?`${b.bowler} dismisses ${b.batter}.`:extra?`Wide from ${b.bowler}.`:`${b.batter} takes ${runs} off ${b.bowler}.`;
  await q('INSERT INTO balls VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',[ID,b.seq,b.loop,b.innings,b.over,b.ball,b.batter,b.bowler,runs,extra,wicket,b.legal,b.commentary]);
  s.seq=b.seq;s.started=true;s.runs+=runs+extra;
  if(b.legal)s.legal++;
  if(wicket){s.wickets++;s.striker=Math.min(s.next++,10);}
  if(runs%2)[s.striker,s.other]=[s.other,s.striker];
  const snapshot=score(), allOut=s.wickets===10, overDone=(b.legal&&s.legal%6===0)||allOut;
  broadcast(ID,{type:'ball',...b,score:snapshot});
  if(overDone){
    await settle(b);
    [s.striker,s.other]=[s.other,s.striker];s.over++;s.started=false;
    if(s.over>20||allOut){
      const next=s.innings===1?fresh(s.loop,2):fresh(s.loop+1,1);
      s={...next,seq:s.seq,started:false};
    }
  }
  if(watchers(ID)) comment(b); // not awaited: the feed never waits for the LLM
}
async function settle(b){
  const [{r}]=await q('SELECT COALESCE(SUM(runs+extra),0)::int r FROM balls WHERE match_id=$1 AND loop=$2 AND innings=$3 AND over=$4',[ID,b.loop,b.innings,b.over]);
  const key=[ID,b.loop,b.innings,b.over];
  const picks=await q('SELECT user_id,bucket FROM predictions WHERE match_id=$1 AND loop=$2 AND innings=$3 AND over=$4',key);
  for(const p of picks) await q('UPDATE predictions SET points=$5 WHERE match_id=$1 AND loop=$2 AND innings=$3 AND over=$4 AND user_id=$6',[...key,points(p.bucket,r),p.user_id]);
  broadcast(ID,{type:'leaderboard'});
}
async function comment(b){
  const text=await llm('Write one short line of cricket commentary using only the facts in this JSON. Add no statistics, totals or history.',
    JSON.stringify({batter:b.batter,bowler:b.bowler,runs:b.runs,wide:!!b.extra,wicket:b.wicket}));
  if(!text)return;
  await q('UPDATE balls SET commentary=$1 WHERE match_id=$2 AND seq=$3',[text,ID,b.seq]).then(()=>broadcast(ID,{type:'commentary',seq:b.seq,text})).catch(console.error);
}
let chain=Promise.resolve();

export const nextBall=()=>(chain=chain.catch(()=>{}).then(bowl).catch(e=>{if(e.code!=='23505')throw e;return load();}));
