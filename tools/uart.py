import json, sys, collections
def load(path):
    ev = []
    for l in open(path):
        if l.startswith("@T "): ev.append(json.loads(l[3:]))
    return ev
def uart(ev):
    out = collections.defaultdict(list); cur = {}
    for e in ev:
        if e["k"] == "uart":
            t = e["tile"]; cur.setdefault(t, [e["t"], ""]); 
            if e["ch"] == 10: out[t].append((cur[t][0], cur[t][1])); del cur[t]
            else: cur[t][1] += chr(e["ch"])
    return out
if __name__ == "__main__":
    ev = load(sys.argv[1])
    for t, lines in uart(ev).items():
        print("tile", t, [f"{ts}:{s}" for ts, s in lines])
    for e in ev:
        if e["k"] in ("rot", "auth", "ctl_drop", "tamper", "ext_inject") and e.get("ph") not in ("challenge", "evidence"): print(e)
