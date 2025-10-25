# Web Speed Test — A → Z

Comprehensive project plan, milestones, technical design, and starter code to build a web-based network speed meter (like Ookla). Use this document as the single-source roadmap you can iterate on.

---

## 1. Project goal
Build a browser-based, production-ready network measurement service that reports latency, jitter, download throughput, and upload throughput. Provide a polished UI, multi-region test servers, result storage, and analytics.

---

## 2. High-level architecture

- **Client (Browser)**: UI + measurement logic (ping, download, upload). Runs in modern browsers.
- **Test Servers (Edge)**: Lightweight HTTP servers worldwide to serve/download test payloads and accept uploads.
- **Controller / API**: Selects nearest server, records test metadata, stores results in DB, returns shareable result IDs.
- **Database & Analytics**: Postgres (or Timescale) storing results; dashboards for analysis.
- **Deployment / Infra**: Docker images, Terraform/Kubernetes or simple VM deployments per region.

ASCII diagram:

Client --> Controller/API --> (select) --> Test Server (download/upload endpoints)
                              |
                              +--> Database (results)

---

## 3. Tech stack (recommended)
- Frontend: React + TypeScript + Tailwind (or plain JS to start)
- Backend: Node.js (Express) for test servers; a lightweight Controller API in Node/Express or Go
- Database: Postgres (jsonb for raw data), optionally Timescale for time-series
- DevOps: Docker, GitHub Actions, Terraform (optional), Cloud VMs (DigitalOcean, AWS, GCP)
- Optional: WebRTC (for UDP tests) using STUN/TURN

---

## 4. Project phases (A → Z)

**Phase A — Setup & prototype (local)**
1. Run local test server (server.js) and local client (client.html).
2. Implement basic measurements: ping, single-stream download, single-stream upload.
3. Improve client: streaming read, upload stream, cache-bust, CORS.

**Phase B — Accuracy improvements**
1. Parallel downloads/uploads (multiple concurrent fetches).
2. Adaptive test length and stability detection.
3. Ramp-up strategy and percentiles reporting.
4. Graphing (bps vs time), live UI.

**Phase C — Controller & persistence**
1. Build controller API for server selection and storing results.
2. Design Postgres schema.
3. Implement result sharing IDs and a results page.

**Phase D — Multi-region & scale**
1. Deploy test servers to 2-5 regions.
2. Server selection by median RTT.
3. Load testing and autoscaling; add rate-limits.

**Phase E — Production polish**
1. HTTPS + HTTP/2 or HTTP/3 (if supported).
2. UI polish, charts, mobile warnings (data usage).
3. Monitoring & cost tracking.

**Phase Z — Optional advanced features**
- WebRTC-based UDP tests (packet loss, true latency).
- Scheduled monitoring, alerting, public API.

---

## 5. Immediate (first) sprint — sprint 0 (what I'll deliver now)
**Goal**: Working local prototype with improved accuracy using parallel downloads and a nicer UI.

Tasks:
- [x] Provide improved `server.js` (Express) with endpoints: `/time`, `/echo`, `/download`, `/upload`.
- [x] Provide a client `client.html` that runs ping, parallel download (configurable concurrency), and upload. Uses streaming reads for download.
- [x] Describe how to run locally (npm install, node server.js, open client).

---

## 6. Starter code (server + client)

### `server.js`

```js
// server.js
const express = require('express');
const crypto = require('crypto');
const {Readable} = require('stream');

const app = express();
const PORT = process.env.PORT || 8080;

app.use((req,res,next)=>{
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type');
  next();
});

app.get('/time', (req,res) => res.json({serverTime: Date.now()}));

app.post('/echo', express.json({limit: '1mb'}), (req,res) => {
  res.json({serverTime: Date.now(), payloadSize: (req.body?.payload?.length || 0)});
});

app.get('/download', (req,res) => {
  const size = Math.max(1, Math.min(200 * 1024 * 1024, parseInt(req.query.size || '1048576')));
  const chunkSize = 64 * 1024;
  res.setHeader('Content-Type','application/octet-stream');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Length', size);

  let sent = 0;
  const r = new Readable({
    read() {
      if (sent >= size) { this.push(null); return; }
      const remaining = size - sent;
      const thisChunk = Math.min(chunkSize, remaining);
      const buf = crypto.randomBytes(thisChunk);
      sent += thisChunk;
      this.push(buf);
    }
  });
  r.pipe(res);
});

app.post('/upload', (req,res) => {
  let received = 0;
  req.on('data', chunk => { received += chunk.length; });
  req.on('end', () => { res.json({received}); });
});

app.listen(PORT, () => console.log(`Test server listening on ${PORT}`));
```

### `client.html` (improved — parallel downloads)

```html
<!doctype html>
<html>
<head>
  <meta charset="utf-8"/>
  <title>Web Speed Test — Starter</title>
  <style>body{font-family:system-ui,Segoe UI,Roboto,Arial;margin:20px;} .log{white-space:pre-wrap; background:#f8f8f8;padding:12px;border-radius:6px;}</style>
</head>
<body>
  <h1>Web Speed Test — Starter</h1>
  <label>Server URL: <input id="server" value="http://localhost:8080" size="40"/></label>
  <div>
    <label>Parallel streams: <input id="parallel" type="number" value="4" min="1" max="12"/></label>
    <button id="run">Run Test</button>
  </div>
  <div class="log" id="log">Ready\n</div>

<script>
const logEl = document.getElementById('log');
function log(s){ logEl.textContent += s + '\n'; logEl.scrollTop = logEl.scrollHeight; }

async function ping(server, count=6){
  const rtts=[];
  for(let i=0;i<count;i++){
    const t0 = performance.now();
    try{
      await fetch(`${server}/echo`, {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({payload:'p'+Math.random()})});
      rtts.push(performance.now() - t0);
    }catch(e){ rtts.push(Infinity); }
    await new Promise(r=>setTimeout(r, 40));
  }
  const valid = rtts.filter(x=>isFinite(x));
  const median = valid.sort((a,b)=>a-b)[Math.floor(valid.length/2)] || Infinity;
  const mean = valid.reduce((a,b)=>a+b,0)/valid.length || Infinity;
  const jitter = Math.sqrt(valid.map(x=>Math.pow(x-mean,2)).reduce((a,b)=>a+b,0)/valid.length) || 0;
  return {rtts, median, mean, jitter};
}

async function downloadSingle(server, size){
  const url = `${server}/download?size=${size}&cb=${Date.now()}-${Math.random()}`;
  const t0 = performance.now();
  const resp = await fetch(url, {cache:'no-store'});
  if(!resp.body) throw new Error('stream not supported');
  const reader = resp.body.getReader();
  let bytes = 0;
  while(true){ const {done, value} = await reader.read(); if(done) break; bytes += value.length; }
  const t1 = performance.now();
  return {bytes, seconds: (t1-t0)/1000, mbps: (bytes*8)/( (t1-t0)/1000 )/(1024*1024)};
}

async function parallelDownload(server, size, parallel){
  const promises = [];
  for(let i=0;i<parallel;i++) promises.push(downloadSingle(server, size));
  const results = await Promise.all(promises);
  const totalBytes = results.reduce((s,r)=>s+r.bytes,0);
  const avgTime = results.reduce((s,r)=>s+r.seconds,0)/results.length;
  const aggMbps = (totalBytes*8)/(avgTime)/(1024*1024);
  return {results, totalBytes, avgTime, aggMbps};
}

async function upload(server, size){
  // stream upload
  const chunk = new Uint8Array(256*1024);
  crypto.getRandomValues(chunk);
  let sent = 0;
  const stream = new ReadableStream({
    start(controller){
      function push(){
        if(sent >= size){ controller.close(); return; }
        const remain = Math.min(chunk.length, size - sent);
        controller.enqueue(chunk.slice(0, remain));
        sent += remain;
        setTimeout(push, 0);
      }
      push();
    }
  });
  const t0 = performance.now();
  const resp = await fetch(`${server}/upload?cb=${Date.now()}`, {method:'POST', headers:{'Content-Type':'application/octet-stream'}, body: stream});
  const t1 = performance.now();
  const json = await resp.json();
  const bytes = json.received || size;
  return {bytes, seconds: (t1-t0)/1000, mbps: (bytes*8)/((t1-t0)/1000)/(1024*1024)};
}

document.getElementById('run').addEventListener('click', async ()=>{
  const server = document.getElementById('server').value.replace(/\/$/, '');
  const parallel = Math.max(1, Math.min(12, parseInt(document.getElementById('parallel').value||'4')));
  log('Starting tests...');
  try{
    log('\nPING...');
    const p = await ping(server, 6);
    log(`median ${p.median.toFixed(2)} ms, jitter ${p.jitter.toFixed(2)} ms`);

    log('\nDOWNLOAD (parallel) ...');
    const size = 4*1024*1024; // 4MB per stream
    const d = await parallelDownload(server, size, parallel);
    log(`total ${Math.round(d.totalBytes/1024)} KB, avgTime ${d.avgTime.toFixed(3)} s, aggMbps ${d.aggMbps.toFixed(2)} Mbps`);

    log('\nUPLOAD ...');
    const u = await upload(server, 4*1024*1024);
    log(`uploaded ${Math.round(u.bytes/1024)} KB in ${u.seconds.toFixed(3)} s => ${u.mbps.toFixed(2)} Mbps`);

    log('\nDone');
  }catch(e){ log('ERROR: '+e.message); }
});
</script>
</body>
</html>
```

---

## 7. How to run locally
1. `npm init -y`
2. `npm install express`
3. Save `server.js` and run `node server.js` (listens on 8080).
4. Save `client.html` and open in browser (or serve via `npx http-server` from the folder).

---

## 8. Next recommended steps (pick 1 and I will implement it for you)
- Convert client to React + TypeScript + Tailwind with live graphs.
- Add adaptive test length & early-stopping (detect stable throughput).
- Add server-side timestamping and a controller API to record test metadata.
- Provide Dockerfile + simple deploy instructions to deploy test server to a cloud VM.

---

## 9. Deliverables I can produce next (choose any)
- Production-ready React component + charts and test orchestration.
- Controller API (Node/Express) + Postgres schema + example insert.
- Dockerfile for test server and Kubernetes manifest.
- WebRTC datachannel measurement example (more complex).

---

If you want me to begin immediately, I'll **implement the first next step** you pick from section 8 and provide code, tests, and run instructions.

