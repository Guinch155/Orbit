# Contrôle anonyme des serveurs publics Bittensor : comptes pris AU HASARD sur la chaîne, jamais affichés.
import json, random, re, time, hashlib, traceback
import requests, xxhash
def out(*a): print(re.sub(r"0x[0-9a-fA-F]{24,}|\b[1-9A-HJ-NP-Za-km-z]{40,}\b", "…", " ".join(str(x) for x in a))[:1500], flush=True)
URLS = {"opentensor": "https://entrypoint-finney.opentensor.ai:443", "lite": "https://lite.chain.opentensor.ai", "onfinality": "https://bittensor-finney.api.onfinality.io/public", "archive": "https://archive.chain.opentensor.ai", "blockmachine": "https://rpc.blockmachine.io"}
def rpc(url, method, params, t=25):
    r = requests.post(url, json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params}, timeout=t, headers={"content-type": "application/json"})
    if r.status_code != 200: raise Exception(f"HTTP {r.status_code}")
    j = r.json()
    if "error" in j: raise Exception(f"erreur {j['error'].get('code')} {str(j['error'].get('message'))[:120]}")
    return j["result"]
def tx128(s): b = s.encode(); return b"".join(xxhash.xxh64(b, seed=i).intdigest().to_bytes(8, "little") for i in (0, 1)).hex()
def blake128(b): return hashlib.blake2b(b, digest_size=16).hexdigest()
ok = []
for n, u in URLS.items():
    for m, p in (("system_chain", []), ("state_getRuntimeVersion", []), ("system_properties", [])):
        t = time.time()
        try:
            r = rpc(u, m, p); r = r if m != "state_getRuntimeVersion" else {k: r[k] for k in ("specName", "specVersion")}
            out(n, m, r, f"{time.time()-t:.2f}s"); ok.append(n) if m == "system_chain" else None
        except Exception as e: out(n, m, "ÉCHEC", str(e)[:160])
base = next((URLS[n] for n in ok), None)
out("serveurs vivants", ok)
cold = []
try:
    pre = "0x" + tx128("SubtensorModule") + tx128("StakingHotkeys")
    start = pre + "%032x" % random.getrandbits(128)
    ks = rpc(base, "state_getKeysPaged", [pre, 60, start]); cold = ["0x" + k[-64:] for k in ks]; out("coldkeys au hasard", len(cold), "longueur de clé", len(ks[0]) if ks else 0)
except Exception as e: out("clés ÉCHEC", e)
for n in ok:
    u = URLS[n]; fine = 0; t = time.time()
    for c in cold[:20]:
        try:
            b = bytes.fromhex(c[2:]); r = rpc(u, "state_getStorage", ["0x" + tx128("System") + tx128("Account") + blake128(b) + b.hex()]); fine += 1
            if fine == 1: out(n, "System.Account longueur octets", None if r is None else (len(r) - 2) // 2)
        except Exception as e: out(n, "Account", str(e)[:100]); break
    out(n, f"{fine}/20 lectures en {time.time()-t:.1f}s")
    for m, a in (("StakeInfoRuntimeApi_get_stake_info_for_coldkey", cold[0] if cold else "0x"), ("SwapRuntimeApi_current_alpha_price", "0x0100"), ("SwapRuntimeApi_current_alpha_price_all", "0x"), ("SubnetInfoRuntimeApi_get_all_dynamic_info", "0x")):
        t = time.time()
        try: r = rpc(u, "state_call", [m, a]); out(n, m, "octets", (len(r) - 2) // 2, f"{time.time()-t:.2f}s", r[:20] if "price" in m else "")
        except Exception as e: out(n, m, "ÉCHEC", str(e)[:200])
try:
    from async_substrate_interface.sync_substrate import SubstrateInterface
    s = SubstrateInterface(url="wss://entrypoint-finney.opentensor.ai:443", ss58_format=42)
    s.init_runtime()
    v15 = json.loads(s.runtime.metadata_v15.to_json()) if hasattr(s.runtime.metadata_v15, "to_json") else s.runtime.metadata_v15.value()
    types = {t["id"]: t["type"] for t in v15["types"]["types"]}
    def show(i, d=0):
        t = types[i]; k, v = next(iter(t["def"].items())); p = "::".join(t.get("path", [])[-1:])
        if k == "composite": return p + "{" + ", ".join((f.get("name") or "_") + ":" + (show(f["type"], d + 1) if d < 4 else "?") for f in v["fields"]) + "}"
        if k == "compact": return "Compact<" + show(v["type"], d + 1) + ">"
        if k == "sequence": return "Vec<" + show(v["type"], d + 1) + ">"
        if k == "array": return f"[{show(v['type'], d + 1)};{v['len']}]"
        if k == "tuple": return "(" + ",".join(show(x, d + 1) for x in v) + ")"
        if k == "primitive": return str(v)
        if k == "variant": return p + "<" + "|".join(x["name"] + ("(" + ",".join(show(f["type"], d + 1) for f in x["fields"]) + ")" if x["fields"] and d < 3 else "") for x in v["variants"][:4]) + ">"
        return k
    for a in v15["apis"]:
        if a["name"] in ("StakeInfoRuntimeApi", "SwapRuntimeApi"):
            for m in a["methods"]: out("API", a["name"], m["name"], "(", ", ".join(x["name"] + ":" + show(x["type"] if "type" in x else x["ty"]) for x in m["inputs"]), ") →", show(m["output"]))
    for p in v15["pallets"]:
        if p["name"] in ("System", "SubtensorModule", "Balances"):
            for e in p["storage"]["entries"]:
                if e["name"] in ("Account", "StakingHotkeys", "OwnedHotkeys", "RootClaimable", "RootClaimed", "SubnetMovingPrice", "SubnetTAO", "SubnetAlphaIn", "TokenSymbol", "SubnetIdentitiesV3", "Locks", "Holds", "Freezes", "Reserves"): 
                    y = e.get("ty") or e.get("type"); y = y.get("Map") or y.get("map") or y; out("STOCKAGE", p["name"], e["name"], show(y["value"]) if isinstance(y, dict) and "value" in y else y)
    # décodage par la bibliothèque officielle, comparé au décodage à la main
    def cu(b, i):
        m = b[i] & 3
        if m == 0: return b[i] >> 2, i + 1
        if m == 1: return int.from_bytes(b[i:i+2], "little") >> 2, i + 2
        if m == 2: return int.from_bytes(b[i:i+4], "little") >> 2, i + 4
        n = (b[i] >> 2) + 4; return int.from_bytes(b[i+1:i+1+n], "little"), i + 1 + n
    good = bad = 0; nets = set()
    for c in cold[:40]:
        lib = s.runtime_call("StakeInfoRuntimeApi", "get_stake_info_for_coldkey", [c]); lib = getattr(lib, "value", lib)
        raw = bytes.fromhex(rpc(base, "state_call", ["StakeInfoRuntimeApi_get_stake_info_for_coldkey", c])[2:])
        n, i = cu(raw, 0); mine = []
        for _ in range(n):
            i += 64; q = []
            for _ in range(7 - 1): x, i = cu(raw, i); q.append(x)
            q.append(raw[i]); i += 1; mine.append(q)
        same = i == len(raw) and len(lib) == n and all(int(l["netuid"]) == q[0] and int(l["stake"]) == q[1] for l, q in zip(lib, mine))
        good += same; bad += not same; nets |= {q[0] for q in mine}
        if not same and bad < 3: out("écart", n, len(raw), i, {k: type(v).__name__ for k, v in (lib[0].items() if lib else [])})
        elif good == 1 and lib: out("champs", list(lib[0].keys()))
    out("décodage identique", good, "différent", bad, "sous-réseaux vus", len(nets), "dont racine", 0 in nets)
    acc = 0
    for c in cold[:20]:
        b = bytes.fromhex(c[2:]); r = rpc(base, "state_getStorage", ["0x" + tx128("System") + tx128("Account") + blake128(b) + b.hex()]); q = s.query("System", "Account", [c]); q = getattr(q, "value", q)
        acc += (int.from_bytes(bytes.fromhex(r[2:])[16:24], "little") if r else 0) == int(q["data"]["free"])
    out("solde libre identique", acc, "/ 20")
    pr = {}
    for nid in (0, 1, 8, 64):
        lib = s.runtime_call("SwapRuntimeApi", "current_alpha_price", [nid]); out("prix alpha réseau", nid, getattr(lib, "value", lib), rpc(base, "state_call", ["SwapRuntimeApi_current_alpha_price", "0x" + nid.to_bytes(2, "little").hex()]))
except Exception as e: out("ÉCHEC bibliothèque", type(e).__name__, str(e)[:300]); out(traceback.format_exc()[-900:])
