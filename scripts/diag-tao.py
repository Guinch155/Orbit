# Contrôle anonyme du serveur d'archives Bittensor : comptes pris AU HASARD sur la chaîne, jamais affichés.
import json, random, re, time, hashlib, traceback, collections
import requests, xxhash
T0 = time.time(); LIMIT = 19 * 60
def out(*a): print(f"[{time.time()-T0:5.0f}s]", re.sub(r"(0x)?[0-9a-fA-F]{24,}|\b[1-9A-HJ-NP-Za-km-z]{40,}\b", "…", " ".join(str(x) for x in a))[:1800], flush=True)
URLS = {"archive": "https://archive.chain.opentensor.ai", "blockmachine": "https://rpc.blockmachine.io", "onfinality": "https://bittensor-finney.api.onfinality.io/public"}
A = URLS["archive"]; S = requests.Session(); N = collections.Counter()
def post(url, body, t=40):
    N["http"] += 1; r = S.post(url, json=body, timeout=t)
    if r.status_code != 200: N[f"HTTP {r.status_code}"] += 1; raise Exception(f"HTTP {r.status_code} {r.headers.get('retry-after','')}")
    return r.json()
def rpc(m, p, url=A, tries=6):
    for k in range(tries):
        try:
            j = post(url, {"jsonrpc": "2.0", "id": 1, "method": m, "params": p})
            if "error" in j: raise ValueError(f"erreur {j['error'].get('code')} {str(j['error'].get('message'))[:140]} {str(j['error'].get('data'))[:140]}")
            return j["result"]
        except ValueError: raise
        except Exception:
            if k == tries - 1: raise
            time.sleep(1.5 * (k + 1))
BATCH = [False]
def many(calls):
    if BATCH[0]:
        res = []
        for i in range(0, len(calls), 25):
            for k in range(6):
                try:
                    j = post(A, [{"jsonrpc": "2.0", "id": n, "method": m, "params": p} for n, (m, p) in enumerate(calls[i:i+25])]); break
                except Exception:
                    if k == 5: raise
                    time.sleep(1.5 * (k + 1))
            d = {x["id"]: x for x in j}; res += [d[n].get("result") for n in range(len(calls[i:i+25]))]
        return res
    return [rpc(m, p) for m, p in calls]
def tx(s): return b"".join(xxhash.xxh64(s.encode(), seed=i).intdigest().to_bytes(8, "little") for i in (0, 1)).hex()
def acc_key(c): b = bytes.fromhex(c); return "0x" + tx("System") + tx("Account") + hashlib.blake2b(b, digest_size=16).hexdigest() + c
NOW = "0x" + tx("Timestamp") + tx("Now")
def compact(b, i):
    m = b[i] & 3
    if m == 0: return b[i] >> 2, i + 1
    if m == 1: return int.from_bytes(b[i:i+2], "little") >> 2, i + 2
    if m == 2: return int.from_bytes(b[i:i+4], "little") >> 2, i + 4
    n = (b[i] >> 2) + 4; return int.from_bytes(b[i+1:i+1+n], "little"), i + 1 + n
# variantes : nombre de compacts après (hotkey, coldkey), booléen final, réseau présent
VAR = {"actuel(6c+b)": (6, 1, 1), "5c+b": (5, 1, 1), "4c+b": (4, 1, 1), "7c+b": (7, 1, 1), "ancien(1c)": (1, 0, 0)}
def stakes(raw, me, var):
    nc, nb, net = VAR[var]; b = bytes.fromhex(raw[2:]); n, i = compact(b, 0); r = {}
    for _ in range(n):
        if b[i+32:i+64].hex() != me: raise ValueError("coldkey")
        i += 64; q = []
        for _ in range(nc): x, i = compact(b, i); q.append(x)
        if nb:
            if b[i] > 1: raise ValueError("bool")
            i += 1
        k = q[0] if net else 0; r[k] = r.get(k, 0) + (q[1] if net else q[0])
    if i != len(b): raise ValueError("reste")
    return r
def read_stake(me, h):
    for arg, f in (("brut", "0x" + me), ("vec", "0x80" + me)):
        try: raw = rpc("state_call", ["StakeInfoRuntimeApi_get_stake_info_for_coldkey", f, h])
        except ValueError as e: err = str(e); continue
        for v in VAR:
            try: return stakes(raw, me, v), f"{arg}/{v}", len(raw) // 2 - 1
            except Exception: pass
        err = f"{arg} octets {len(raw)//2-1} indécodé"
    return None, err, 0
def account(raw):
    if raw is None: return (0, 0, 0)
    b = bytes.fromhex(raw[2:]); return (int.from_bytes(b[0:4], "little"), int.from_bytes(b[16:24], "little"), int.from_bytes(b[24:32], "little"))
try:
    for n, u in URLS.items():
        for blk in (1, 1_000_000, 3_000_000, 5_000_000):
            try: h = rpc("chain_getBlockHash", [blk], u, 3); t = rpc("state_getStorage", [NOW, h], u, 3); out(n, "bloc", blk, "date", time.strftime("%Y-%m-%d", time.gmtime(int.from_bytes(bytes.fromhex(t[2:]), "little") / 1000)) if t else None)
            except Exception as e: out(n, "bloc", blk, "ÉCHEC", e)
    head = int(rpc("chain_getHeader", [])["number"], 16); out("dernier bloc", head)
    try: r = rpc("chain_getBlockHash", [[1, 2, 3, head]]); out("liste de hachages en un appel", isinstance(r, list) and len(r))
    except Exception as e: out("liste de hachages ÉCHEC", e)
    for size in (5, 25, 60):
        try: t = time.time(); j = post(A, [{"jsonrpc": "2.0", "id": i, "method": "chain_getBlockHash", "params": [1000 + i]} for i in range(size)]); out("lot de", size, type(j).__name__, len(j), f"{time.time()-t:.2f}s"); BATCH[0] = BATCH[0] or (isinstance(j, list) and len(j) == size)
        except Exception as e: out("lot de", size, "ÉCHEC", e)
        time.sleep(2)
    t = time.time(); c = collections.Counter()
    for i in range(40):
        try: post(A, {"jsonrpc": "2.0", "id": 1, "method": "chain_getBlockHash", "params": [5000 + i]}); c["ok"] += 1
        except Exception as e: c[str(e)[:30]] += 1
    out("rafale de 40", dict(c), f"{time.time()-t:.1f}s"); time.sleep(5)
    h1, h2 = rpc("chain_getBlockHash", [head - 200]), rpc("chain_getBlockHash", [head - 100])
    for m, p in (("state_queryStorage", [[NOW], h1, h2]), ("state_queryStorageAt", [[NOW], h1])):
        try: r = rpc(m, p); out(m, "OK", len(r))
        except Exception as e: out(m, "refusé", e)
    # comptes au hasard, peu actifs, avec staking
    pre = "0x" + tx("SubtensorModule") + tx("StakingHotkeys"); pool = []
    while len(pool) < 240: pool += [k[-64:] for k in rpc("state_getKeysPaged", [pre, 120, pre + "%032x" % random.getrandbits(128)])]
    hh = rpc("chain_getBlockHash", [head - 5]); ac = [account(x) for x in many([("state_getStorage", [acc_key(c), hh]) for c in pool])]
    good = [c for c, a in zip(pool, ac) if 4 <= a[0] <= 25]; old = [c for c, a in zip(pool, ac) if 30 <= a[0] <= 300]; out("comptes", len(pool), "peu actifs", len(good), "actifs", len(old))
    # anciens formats
    seen = None
    for blk in list(range(200_000, head, 350_000)) + [head - 10]:
        h = rpc("chain_getBlockHash", [blk]); v = rpc("state_getRuntimeVersion", [h]); a = rpc("state_getStorage", [acc_key((old + good)[0]), h]); res = collections.Counter()
        for c in (old + good)[:7]:
            s, how, size = read_stake(c, h); res[how if s else (how if s is None else how.split("/")[0] + "/vide")] += 1
        out("format", blk, v["specVersion"], "compte octets", (len(a) // 2 - 1) if a else None, dict(res))
        if time.time() - T0 > 7 * 60: out("(suite sautée)"); break
    # reconstitution complète : tous les changements (nonce, libre, réservé)
    kinds = collections.Counter(); samples = []
    for c in good[:6]:
        if time.time() - T0 > LIMIT - 120: break
        t = time.time(); n0 = N["http"]; key = acc_key(c); cache = {}
        def at(blocks):
            blocks = [b for b in dict.fromkeys(blocks) if b not in cache]
            if not blocks: return
            hs = many([("chain_getBlockHash", [b]) for b in blocks]); st = many([("state_getStorage", [key, h]) for h in hs])
            for b, h, s in zip(blocks, hs, st): cache[b] = (account(s), h)
        hi = head - 10; grid = sorted({1, hi, *range(1, hi, max(1, hi // 60))}); at(grid); todo = [(a, b) for a, b in zip(grid, grid[1:]) if cache[a][0] != cache[b][0]]; found = []
        while todo:
            nxt, ask = [], []
            for a, b in todo:
                if b - a == 1: found.append(b)
                else: step = max(1, (b - a) // 8); pts = sorted({a, b, *range(a, b, step)}); ask += pts; nxt.append(pts)
            at(ask); todo = [(x, y) for pts in nxt for x, y in zip(pts, pts[1:]) if cache[x][0] != cache[y][0]]
        found.sort(); hits = 0; ev = 0; desc = collections.Counter(); nonce_ok = sum(cache[b][0][0] - cache[b-1][0][0] for b in found)
        for b in found[:14]:
            (n1, f1, r1), h_1 = cache[b-1]; (n2, f2, r2), h = cache[b]
            ex = rpc("chain_getBlock", [h])["block"]["extrinsics"]; mine = [x for x in ex if c in x]; signed = [x for x in mine if x.find(c) < 14]
            s1, w1, _ = read_stake(c, h_1); s2, w2, _ = read_stake(c, h)
            d = {k: (s2 or {}).get(k, 0) - (s1 or {}).get(k, 0) for k in {*(s1 or {}), *(s2 or {})}} if s1 is not None and s2 is not None else None
            mv = "?" if d is None else "+".join(sorted({("racine" if k == 0 else "alpha") + (">" if v > 0 else "<") for k, v in d.items() if abs(v) > 1000})) or "="
            hits += bool(mine); desc[("signé" if signed else "cité" if mine else "absent") + f" nonce+{n2-n1} libre{'>' if f2>f1 else '<' if f2<f1 else '='} stake {mv}"] += 1
            if signed and len(samples) < 14:
                x = bytes.fromhex(signed[0][2:]); samples.append((cache[b][1] and len(x), x[-60:].hex()[:0] , x[0:8].hex()[:8]))
            if not mine: 
                e = rpc("state_getStorage", ["0x" + tx("System") + tx("Events"), h]); ev += bool(e and c in e)
        out("compte", f"nonce {cache[hi][0][0]}", "changements", len(found), "nonce retrouvé", nonce_ok, "opération retrouvée", hits, "/", min(14, len(found)), "sinon dans les événements", ev, f"{N['http']-n0} requêtes {time.time()-t:.0f}s"); out("   ", dict(desc)); kinds.update(desc)
    out("types", dict(kinds)); out("requêtes", dict(N)); out("débuts d'extrinsèques", collections.Counter(s[2][:4] for s in samples))
except Exception as e: out("ARRÊT", type(e).__name__, e); out(traceback.format_exc()[-900:]); out(dict(N))
