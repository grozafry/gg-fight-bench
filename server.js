// GG Fight Bench server: serves the UI and runs each robot's "brain" as a headless Claude Code call.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const RESULTS_FILE = path.join(DATA_DIR, 'results.jsonl');
const FIGHTS_DIR = path.join(DATA_DIR, 'fights');
const VIDEOS_DIR = path.join(DATA_DIR, 'videos');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const BRAIN_TIMEOUT_MS = 120000;

const MODELS = {
  'claude-fable-5-2': 'Fable 5.2',
  'claude-fable-5-1': 'Fable 5.1',
  'claude-opus-5-6': 'Opus 5.6',
  'claude-opus-5-5': 'Opus 5.5',
  'claude-sonnet-5-5': 'Sonnet 5.5',
  'claude-haiku-5-5': 'Haiku 5.5',
  random: 'Random (no LLM)',
};

const Engine = require('./public/engine.js');

const systemPrompt = (mine, theirs) => `You are the brain of a humanoid fighting robot in a 2D side-view fighting game.
Each turn you plan your next few moves. Both robots plan at the same time without seeing each other's plan, then the moves execute simultaneously, one step at a time.

${Engine.rulesText(mine, theirs)}

Each turn you also shout at your opponent, out loud (a short phrase, 6 words max, never repeat an earlier shout, react to what just happened): savage, violent trash talk — brutal threats, taunts, insults, swearing all allowed. This is a robot fight show; make it vicious and fun. Your opponent will hear it.

Respond with ONLY a JSON object, no prose, no code fences:
{"thought": "<one short sentence of strategy>", "shout": "<up to 6 violent words>", "moves": ["<move>", ...]}`;

function randomMoves(n, allowed) {
  return Array.from({ length: n }, () => allowed[Math.floor(Math.random() * allowed.length)]);
}

function normalizeAction(a) {
  const s = String(a || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  if (Engine.ACTIONS.includes(s)) return s;
  const aliases = {
    forward: 'move_forward', move_right: 'move_forward', advance: 'move_forward', walk_forward: 'move_forward',
    backward: 'move_backward', back: 'move_backward', move_left: 'move_backward', retreat: 'move_backward', move_back: 'move_backward',
    dash: 'dash_forward', back_dash: 'backdash', duck: 'crouch', bend: 'crouch', crawl: 'crouch', guard: 'block', defend: 'block',
    crouch_block: 'low_block', doublekick: 'double_kick', leg_sweep: 'sweep', grab: 'throw',
    stab: 'thrust', slice: 'slash', low_slice: 'low_slash', upward_slash: 'rising_slash', overhead: 'overhead_slash', jump_slice: 'jump_slash', bash: 'shoulder_bash',
    flying_kick: 'jump_kick', roundhouse: 'high_kick',
    nothing: 'wait', do_nothing: 'wait', idle: 'wait', stay: 'wait', pass: 'wait', none: 'wait', hold: 'wait',
  };
  return aliases[s] || null;
}

function buildPrompt(state, n) {
  return `${state}\n\nPlan your next ${n} moves. Reply with JSON only: {"thought": "...", "shout": "...", "moves": [${n} actions]}`;
}

function extractJson(text) {
  const match = String(text).match(/\{[\s\S]*\}/);
  if (!match) throw new Error('no JSON object in response');
  return JSON.parse(match[0]);
}

function askClaude(model, system, prompt) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.CLAUDECODE;
    delete env.CLAUDE_CODE_ENTRYPOINT;
    const args = [
      '-p', '--model', model, '--tools', '', '--strict-mcp-config', '--setting-sources', '',
      '--no-session-persistence', '--system-prompt', system, '--output-format', 'json',
    ];
    const child = spawn('claude', args, { cwd: os.tmpdir(), env });
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('timed out')); }, BRAIN_TIMEOUT_MS);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        const envelope = JSON.parse(out);
        if (envelope.is_error) return reject(new Error(envelope.result || 'claude returned an error'));
        resolve({ text: envelope.result, cost: envelope.total_cost_usd || 0 });
      } catch {
        reject(new Error(`claude exited ${code}: ${(err || out).slice(0, 300)}`));
      }
    });
    child.stdin.end(prompt);
  });
}

async function handleBrain(body) {
  const n = Math.min(Math.max(parseInt(body.steps, 10) || 3, 1), 5);
  const started = Date.now();
  const mine = Engine.CHARACTERS[body.character] ? body.character : 'brawler';
  const theirs = Engine.CHARACTERS[body.opponent] ? body.opponent : 'brawler';
  const allowed = Engine.movesOf(mine);
  if (body.model === 'random') {
    return { moves: randomMoves(n, allowed), thought: 'Chaos is a strategy.', shout: ['Bleed, scrap!', 'You\'re dead!', 'Rip you apart!'][Math.floor(Math.random() * 3)], ms: 0, cost: 0 };
  }
  if (!MODELS[body.model]) throw new Error(`unknown model ${body.model}`);
  let lastErr;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { text, cost } = await askClaude(body.model, systemPrompt(mine, theirs), buildPrompt(body.state, n));
      const parsed = extractJson(text);
      const raw = Array.isArray(parsed.moves) ? parsed.moves : [];
      const moves = raw.map(normalizeAction).filter((m) => m && allowed.includes(m)).slice(0, n);
      const invalid = raw.length - moves.length;
      while (moves.length < n) moves.push('block');
      // keep whole words only: up to 6 words / 44 characters, never cut mid-word
      let shout = '';
      for (const w of String(parsed.shout || '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 6)) {
        if ((shout ? shout.length + 1 : 0) + w.length > 60) break;
        shout = shout ? `${shout} ${w}` : w;
      }
      return { moves, thought: String(parsed.thought || '').slice(0, 240), shout, ms: Date.now() - started, cost, invalid, attempts: attempt };
    } catch (e) {
      lastErr = e;
      console.error(`[brain ${body.model}] attempt ${attempt}:`, e.message);
    }
  }
  // Neutral, deterministic fallback so a failed call never injects luck.
  return { moves: Array(n).fill('block'), thought: `(brain error: ${lastErr.message.slice(0, 80)}; blocking this turn)`, ms: Date.now() - started, cost: 0, error: true };
}

function leaderboard() {
  const stats = {};
  if (!fs.existsSync(RESULTS_FILE)) return stats;
  for (const line of fs.readFileSync(RESULTS_FILE, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let r;
    try { r = JSON.parse(line); } catch { continue; }
    for (const side of ['p1', 'p2']) {
      const me = r[side];
      const key = `${me.model}|${me.character || 'brawler'}`;
      const s = (stats[key] ||= { fights: 0, wins: 0, losses: 0, draws: 0, kos: 0, dmgDealt: 0, dmgTaken: 0, cost: 0, moves: 0, koMoves: 0 });
      const opp = r[side === 'p1' ? 'p2' : 'p1'];
      s.fights++;
      s.moves += r.stepsPlayed || 0;
      if (r.winner === side) { s.wins++; if (r.ko) { s.kos++; s.koMoves += r.stepsPlayed || 0; } }
      else if (r.winner === 'draw') s.draws++;
      else s.losses++;
      s.dmgDealt += 100 - opp.hp;
      s.dmgTaken += 100 - me.hp;
      s.cost += me.cost || 0;
    }
  }
  return stats;
}

function listFights() {
  if (!fs.existsSync(FIGHTS_DIR)) return [];
  const fights = [];
  for (const f of fs.readdirSync(FIGHTS_DIR)) {
    if (!f.endsWith('.json')) continue;
    try {
      const r = JSON.parse(fs.readFileSync(path.join(FIGHTS_DIR, f), 'utf8'));
      if (r.result) {
        const { winner, ko, stepsPlayed, maxMoves, p1, p2 } = r.result;
        fights.push({ id: r.id, at: r.at, status: 'finished', winner, ko, stepsPlayed, maxMoves, p1, p2 });
      } else {
        // In-progress or stopped fight: summarise from the last played step.
        const steps = (r.turns || []).flatMap((t) => t.results);
        const last = steps.length ? steps[steps.length - 1].after : null;
        const hp = (i) => (last ? last[i].hp : 100);
        fights.push({ id: r.id, at: r.at, status: r.stopped ? 'stopped' : 'unfinished', winner: null, stepsPlayed: steps.length,
          maxMoves: r.maxMoves, p1: { ...r.p1, hp: hp(0) }, p2: { ...r.p2, hp: hp(1) } });
      }
    } catch { /* skip unreadable files */ }
  }
  return fights.sort((a, b) => (a.at < b.at ? 1 : -1));
}

function saveFight(id, record) {
  fs.mkdirSync(FIGHTS_DIR, { recursive: true });
  const file = path.join(FIGHTS_DIR, `${id}.json`);
  let counted = false;
  try { counted = JSON.parse(fs.readFileSync(file, 'utf8')).counted === true; } catch { /* new fight */ }
  const finished = !!record.result && !counted;
  const doc = { ...record, id, counted: counted || finished };
  // Write to a temp file and rename, so a crash mid-write never corrupts a saved fight.
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(doc));
  fs.renameSync(`${file}.tmp`, file);
  if (finished) fs.appendFileSync(RESULTS_FILE, JSON.stringify({ ...record.result, id, at: record.at }) + '\n');
}

function listVideos() {
  if (!fs.existsSync(VIDEOS_DIR)) return [];
  return fs.readdirSync(VIDEOS_DIR)
    .filter((f) => /\.(mp4|webm)$/.test(f) && !f.startsWith('.'))
    .map((f) => { const st = fs.statSync(path.join(VIDEOS_DIR, f)); return { file: f, size: st.size, at: st.mtime.toISOString() }; })
    .sort((a, b) => (a.at < b.at ? 1 : -1));
}

// Serve a video with HTTP range support so the browser player can seek.
function serveVideo(req, res, file, ext) {
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
  const size = fs.statSync(file).size;
  const type = ext === 'mp4' ? 'video/mp4' : 'video/webm';
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (!range) {
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' });
    return fs.createReadStream(file).pipe(res);
  }
  const start = range[1] ? parseInt(range[1], 10) : 0;
  const end = range[2] ? parseInt(range[2], 10) : size - 1;
  res.writeHead(206, { 'Content-Type': type, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes' });
  fs.createReadStream(file, { start, end }).pipe(res);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/api/models') {
      return sendJson(res, 200, { models: MODELS, actions: Engine.ACTIONS });
    }
    if (req.method === 'POST' && req.url === '/api/brain') {
      return sendJson(res, 200, await handleBrain(await readBody(req)));
    }
    // Fights are saved when they start and after every turn, so nothing is lost on refresh, stop or restart.
    if (req.method === 'POST' && req.url === '/api/fights') {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      saveFight(id, await readBody(req));
      return sendJson(res, 200, { id });
    }
    const putMatch = req.method === 'PUT' && req.url.match(/^\/api\/fights\/([\w-]+)$/);
    if (putMatch) {
      saveFight(putMatch[1], await readBody(req));
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'GET' && req.url === '/api/settings') {
      try { return sendJson(res, 200, JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))); }
      catch { return sendJson(res, 200, {}); }
    }
    if (req.method === 'PUT' && req.url === '/api/settings') {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(await readBody(req), null, 2));
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'GET' && req.url === '/api/videos') {
      return sendJson(res, 200, { videos: listVideos(), folder: VIDEOS_DIR });
    }
    const videoUpload = req.method === 'POST' && req.url.match(/^\/api\/videos\/([\w.-]+\.(mp4|webm))$/);
    if (videoUpload) {
      fs.mkdirSync(VIDEOS_DIR, { recursive: true });
      const tmp = path.join(VIDEOS_DIR, `.${videoUpload[1]}.part`);
      const out = fs.createWriteStream(tmp);
      req.pipe(out);
      out.on('finish', () => {
        fs.renameSync(tmp, path.join(VIDEOS_DIR, videoUpload[1]));
        sendJson(res, 200, { ok: true, file: videoUpload[1] });
      });
      return;
    }
    if (req.method === 'POST' && req.url === '/api/videos/open-folder') {
      fs.mkdirSync(VIDEOS_DIR, { recursive: true });
      spawn(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open', [VIDEOS_DIR], { detached: true, stdio: 'ignore' }).unref();
      return sendJson(res, 200, { ok: true });
    }
    const videoFile = req.method === 'GET' && req.url.match(/^\/videos\/([\w.-]+\.(mp4|webm))(\?.*)?$/);
    if (videoFile) return serveVideo(req, res, path.join(VIDEOS_DIR, videoFile[1]), videoFile[2]);
    if (req.method === 'GET' && req.url === '/api/fights') {
      return sendJson(res, 200, { fights: listFights() });
    }
    const fightMatch = req.method === 'GET' && req.url.match(/^\/api\/fights\/([\w-]+)$/);
    if (fightMatch) {
      const file = path.join(FIGHTS_DIR, `${fightMatch[1]}.json`);
      if (!fs.existsSync(file)) return sendJson(res, 404, { error: 'fight not found' });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return fs.createReadStream(file).pipe(res);
    }
    if (req.method === 'GET' && req.url === '/api/leaderboard') {
      return sendJson(res, 200, { stats: leaderboard(), names: MODELS });
    }
    const urlPath = req.url.split('?')[0];
    const file = path.normalize(path.join(PUBLIC_DIR, urlPath === '/' ? 'index.html' : urlPath));
    if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    sendJson(res, 500, { error: e.message });
  }
});

server.listen(PORT, () => console.log(`GG Fight Bench running at http://localhost:${PORT}`));
