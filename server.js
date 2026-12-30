'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const api=require('./api/index.js');
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
// Only these files are public: the project folder also holds .env.local and server code.
const publicFiles=new Set(['/index.html','/app.js','/recap.js','/styles.css','/auth.css','/join.css','/mobile.css','/logo-mi.png','/logo-mi.jpg']);
// Local dev server: serve static files, hand everything under /api/ (and the
// /join rewrite) to the same handler Vercel runs as a serverless function.
function serveStatic(req,res,u){
  const pathname=u.split('?')[0];
  const target=/^\/join(\/[A-Za-z0-9_-]+)?\/?$/.test(pathname)?'/index.html':pathname;
  const name=target==='/'?'/index.html':target;
  if(!publicFiles.has(name)){res.writeHead(404);return res.end('Not found')}
  const file=path.join(__dirname,name);
  fs.readFile(file,(error,data)=>{
    if(error){res.writeHead(404);return res.end('Not found')}
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(data);
  });
}
const handler=(req,res)=>/^\/api\//.test(req.url)?api(req,res):serveStatic(req,res,req.url);
module.exports=handler;
if(require.main===module){const server=http.createServer(handler),port=Number(process.env.PORT)||3000;server.listen(port,process.env.HOST||'0.0.0.0',()=>console.log(`TKA MINOVa running at http://localhost:${port} (LAN enabled)`));const shutdown=()=>server.close(()=>process.exit(0));process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown)}
