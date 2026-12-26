import pg from 'pg';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
export const q=(s,p)=>pool.query(s,p).then(r=>r.rows);
export const init=()=>q(`
CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,hash TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'fan');
CREATE TABLE IF NOT EXISTS balls(match_id TEXT,seq INT,loop INT,innings INT,over INT,ball INT,batter TEXT,bowler TEXT,runs INT,extra INT,wicket BOOL,legal BOOL,commentary TEXT,PRIMARY KEY(match_id,seq));
CREATE INDEX IF NOT EXISTS balls_inn ON balls(match_id,loop,innings);
CREATE TABLE IF NOT EXISTS predictions(match_id TEXT,loop INT,innings INT,over INT,user_id INT REFERENCES users,bucket TEXT,points INT,PRIMARY KEY(match_id,loop,innings,over,user_id));
CREATE TABLE IF NOT EXISTS chats(id SERIAL PRIMARY KEY,match_id TEXT,name TEXT,text TEXT,at TIMESTAMPTZ DEFAULT now());`);
