import {WebSocketServer} from 'ws';
import {q} from './db.js';
const rooms=new Map();
export const watchers=id=>rooms.get(id)?.size||0;
function send(ws,m){
  if(m.type==='ball'){if(m.seq<=ws.last)return;ws.last=m.seq;}
  if(ws.readyState===1)ws.send(JSON.stringify(m));
}
export function broadcast(id,m){for(const ws of rooms.get(id)||[])ws.queue?ws.queue.push(m):send(ws,m);}
export function attach(server){
  new WebSocketServer({server,path:'/ws'}).on('connection',async(ws,req)=>{
    const u=new URL(req.url,'http://x'), id=u.searchParams.get('matchId')||'demo';
    ws.last=Math.max(0,parseInt(u.searchParams.get('since'))||0);
    ws.queue=[]; // hold live messages while replaying missed balls
    if(!rooms.has(id))rooms.set(id,new Set());
    rooms.get(id).add(ws);
    ws.on('close',()=>rooms.get(id).delete(ws));ws.on('error',()=>{});
    try{
      for(const b of await q('SELECT * FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq',[id,ws.last]))send(ws,{type:'ball',...b});
      for(const m of ws.queue)send(ws,m);
      ws.queue=null;
    }catch{ws.close();}
  });
}
