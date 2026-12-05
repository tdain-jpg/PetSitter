#!/usr/bin/env python3
"""Draws the blog's illustrations on Tim's Mac and uploads them.

Runs every 30 minutes from launchd (com.pawstructions.blog-art, see
install.sh). Each run asks the blog-pipeline Edge Function for drafts that
have scenes but no finished art, and for each one:

  1. draws every scene with ComfyUI (localhost:8188, the com.timdain.comfyui
     service) using the cast's reference drawings in brand/characters/,
  2. lays out the banner and the Facebook images (same look Tim approved on
     2026-12-02) with headless Chrome,
  3. uploads raw scenes and finished JPEGs to the private blog-art bucket,
     then manifest.json last, which marks the draft finished.

The publish run (scripts/blog-publish.mjs) uses the finished images and
falls back to plain text cards for anything missing, so a run that fails or
a Mac that is off never blocks an article.

Standard library only. Config: ~/.config/pawstructions/blog-art.env with
BLOG_FN_URL and BLOG_ART_SECRET (install.sh writes it).

  python3 blog_art.py            one pass over the queue
  python3 blog_art.py --id <id>  one draft, whatever its status (testing)
  python3 blog_art.py --local draft.json OUTDIR
                                 draw and lay out a draft from a file, no upload
"""
import base64, html, json, os, random, subprocess, sys, time, urllib.error, urllib.request, uuid

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(os.path.dirname(HERE))  # petsitter/
CHARACTERS = os.path.join(APP, "brand", "characters")
FONTS_DIR = os.path.join(APP, "public", "fonts")
CACHE = os.path.expanduser("~/Library/Caches/pawstructions-blog-art")
CONFIG = os.path.expanduser("~/.config/pawstructions/blog-art.env")
COMFY = "http://localhost:8188"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

STYLE = (
    "Warm storybook editorial illustration, soft gouache and colored pencil texture, muted cream, navy, "
    "mustard, rust and olive palette, cozy natural light. Keep every character exactly as in their reference "
    "image: same face, hair, clothes, colors and proportions. Each character appears exactly once. "
    "No text, no letters, no signs with writing, no logos."
)

# What each reference drawing shows, so the model can match names in a scene
# to the right image. Same people as the CAST list in blog-pipeline.
LOOKS = {
    "maya": "a woman with curly black hair in a high puff and a mustard cardigan",
    "sam": "a man with round glasses, a short beard and a navy plaid flannel shirt",
    "june": "an eight-year-old girl with two braids, yellow hair ties, a striped shirt and denim overalls",
    "walt": "a retired man with a white mustache, flat cap and rust quilted vest",
    "priya": "a pet sitter with a long dark ponytail, olive rain jacket and rust beanie",
    "biscuit": "a scruffy golden mixed-breed dog with a red collar",
    "pepper": "a gray tabby cat with white paws and a navy collar",
    "moose": "an old beagle with a gray muzzle and a brown leather collar",
}

# (width, height) drawn per layout slot.
SIZES = {"banner": (1344, 768), "wide": (1088, 640), "hook": (1088, 768), "spot": (768, 768), "square": (1088, 1088)}


def log(*parts):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *parts, flush=True)


# ---------------------------------------------------------------------------
# Edge Function

def config():
    env = {}
    if os.path.exists(CONFIG):
        for line in open(CONFIG):
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip()
    if not env.get("BLOG_FN_URL") or not env.get("BLOG_ART_SECRET"):
        sys.exit(f"missing BLOG_FN_URL or BLOG_ART_SECRET in {CONFIG}")
    return env


def call(env, payload):
    req = urllib.request.Request(
        env["BLOG_FN_URL"], json.dumps(payload).encode(),
        {"Content-Type": "application/json", "x-art-secret": env["BLOG_ART_SECRET"]},
    )
    try:
        return json.load(urllib.request.urlopen(req, timeout=120))
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{payload.get('action')} -> HTTP {e.code} {e.read().decode()[:300]}")


def report(env, ok, reason=""):
    # The Mac's check-in, read by the cloud-side art-check alert. Best effort:
    # if this fails the alert says the Mac went quiet, which is still true.
    try:
        call(env, {"action": "art-status", "ok": ok, "reason": str(reason)[:300]})
    except Exception as err:
        log("status report failed:", err)


def upload(env, draft_id, name, path):
    data = base64.b64encode(open(path, "rb").read()).decode()
    call(env, {"action": "art-upload", "id": draft_id, "name": name, "base64": data})


# ---------------------------------------------------------------------------
# ComfyUI (Flux 2 Klein with reference images)

def comfy_idle():
    q = json.load(urllib.request.urlopen(COMFY + "/queue", timeout=10))
    return not q["queue_running"] and not q["queue_pending"]


def comfy_upload(path):
    b = uuid.uuid4().hex
    body = (
        f'--{b}\r\nContent-Disposition: form-data; name="image"; filename="{os.path.basename(path)}"\r\n'
        f"Content-Type: image/png\r\n\r\n"
    ).encode() + open(path, "rb").read() + (
        f'\r\n--{b}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--{b}--\r\n'
    ).encode()
    req = urllib.request.Request(COMFY + "/upload/image", body, {"Content-Type": f"multipart/form-data; boundary={b}"})
    return json.load(urllib.request.urlopen(req, timeout=60))["name"]


def draw(prompt, refs, out, w, h, steps=4):
    seed = random.randint(1, 2**31)
    g = {
        "unet": {"class_type": "UNETLoader", "inputs": {"unet_name": "flux-2-klein-4b.safetensors", "weight_dtype": "default"}},
        "clip": {"class_type": "CLIPLoader", "inputs": {"clip_name": "qwen_3_4b.safetensors", "type": "flux2", "device": "default"}},
        "vae": {"class_type": "VAELoader", "inputs": {"vae_name": "flux2-vae.safetensors"}},
        "pos0": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["clip", 0], "text": prompt}},
        "neg0": {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["pos0", 0]}},
    }
    pos, neg = "pos0", "neg0"
    for i, path in enumerate(refs):
        g[f"img{i}"] = {"class_type": "LoadImage", "inputs": {"image": comfy_upload(path)}}
        g[f"sc{i}"] = {"class_type": "ImageScaleToTotalPixels", "inputs": {"image": [f"img{i}", 0], "upscale_method": "lanczos", "megapixels": 0.6, "resolution_steps": 1}}
        g[f"lat{i}"] = {"class_type": "VAEEncode", "inputs": {"pixels": [f"sc{i}", 0], "vae": ["vae", 0]}}
        g[f"pos{i+1}"] = {"class_type": "ReferenceLatent", "inputs": {"conditioning": [pos, 0], "latent": [f"lat{i}", 0]}}
        g[f"neg{i+1}"] = {"class_type": "ReferenceLatent", "inputs": {"conditioning": [neg, 0], "latent": [f"lat{i}", 0]}}
        pos, neg = f"pos{i+1}", f"neg{i+1}"
    g.update({
        "guider": {"class_type": "CFGGuider", "inputs": {"model": ["unet", 0], "positive": [pos, 0], "negative": [neg, 0], "cfg": 1.0}},
        "noise": {"class_type": "RandomNoise", "inputs": {"noise_seed": seed}},
        "sampler": {"class_type": "KSamplerSelect", "inputs": {"sampler_name": "euler"}},
        "sched": {"class_type": "Flux2Scheduler", "inputs": {"steps": steps, "width": w, "height": h}},
        "empty": {"class_type": "EmptyFlux2LatentImage", "inputs": {"width": w, "height": h, "batch_size": 1}},
        "samp": {"class_type": "SamplerCustomAdvanced", "inputs": {"noise": ["noise", 0], "guider": ["guider", 0], "sampler": ["sampler", 0], "sigmas": ["sched", 0], "latent_image": ["empty", 0]}},
        "dec": {"class_type": "VAEDecode", "inputs": {"samples": ["samp", 0], "vae": ["vae", 0]}},
        "save": {"class_type": "SaveImage", "inputs": {"images": ["dec", 0], "filename_prefix": "pawsblog"}},
    })
    req = urllib.request.Request(COMFY + "/prompt", json.dumps({"prompt": g}).encode(), {"Content-Type": "application/json"})
    pid = json.load(urllib.request.urlopen(req, timeout=60))["prompt_id"]
    started = time.time()
    while time.time() - started < 900:
        time.sleep(2)
        hist = json.load(urllib.request.urlopen(f"{COMFY}/history/{pid}", timeout=30))
        if pid in hist and hist[pid].get("outputs"):
            img = hist[pid]["outputs"]["save"]["images"][0]
            data = urllib.request.urlopen(f"{COMFY}/view?filename={img['filename']}&type=output", timeout=60).read()
            open(out, "wb").write(data)
            log("drew", os.path.basename(out), f"{time.time() - started:.0f}s")
            return out
        if pid in hist and hist[pid].get("status", {}).get("status_str") == "error":
            raise RuntimeError(json.dumps(hist[pid]["status"])[:500])
    raise RuntimeError("ComfyUI timed out")


def scene_prompt(art):
    cast = [c for c in art["cast"] if c in LOOKS][:2]
    who = " ".join(f"Image {i + 1} is {c.capitalize()}, {LOOKS[c]}." for i, c in enumerate(cast))
    return f"{STYLE} {who} {art['scene']}", [os.path.join(CHARACTERS, f"{c}.png") for c in cast]


# ---------------------------------------------------------------------------
# Layouts (approved 2026-12-02; prototype was scratchpad layouts.py)

e = html.escape


def font_faces():
    faces = [("Nunito", 700, "nunito-latin-700-normal"), ("Nunito", 800, "nunito-latin-800-normal"),
             ("Source Sans 3", 400, "source-sans-3-latin-400-normal"), ("Source Sans 3", 600, "source-sans-3-latin-600-normal")]
    out = []
    for family, weight, name in faces:
        data = base64.b64encode(open(os.path.join(FONTS_DIR, name + ".woff2"), "rb").read()).decode()
        out.append(f"@font-face{{font-family:'{family}';font-weight:{weight};font-display:block;src:url(data:font/woff2;base64,{data}) format('woff2')}}")
    return "".join(out)


FONTS = None
MARK = '<svg width="44" height="56" viewBox="128 96 288 368"><path d="M176 416 V144 H268 A96 96 0 0 1 268 336 H176" fill="none" stroke="#1E3A5F" stroke-width="64" stroke-linecap="round" stroke-linejoin="round"/><g transform="translate(203 175) scale(1.3)" fill="#5B95A8"><ellipse cx="50" cy="66" rx="22" ry="17"/><ellipse cx="27" cy="42" rx="8.5" ry="12" transform="rotate(-22 27 42)"/><ellipse cx="73" cy="42" rx="8.5" ry="12" transform="rotate(22 73 42)"/><ellipse cx="41" cy="28" rx="9" ry="13" transform="rotate(-7 41 28)"/><ellipse cx="59" cy="28" rx="9" ry="13" transform="rotate(7 59 28)"/></g></svg>'

# Long copy must never run under the brand or off the card: shrink the text in
# #fit a step at a time until it clears #stop (or the card's bottom edge) and,
# when #fit has data-top, until its top stays below that line.
FIT = """<script>document.fonts.ready.then(function(){var f=document.getElementById('fit');if(!f)return;var s=document.getElementById('stop');
var limit=function(){return s?s.getBoundingClientRect().top-24:window.innerHeight-24};
var els=[].slice.call(f.querySelectorAll('h1,li,p,.t'));var base=els.map(function(x){return parseFloat(getComputedStyle(x).fontSize)});var k=1;
var top=parseFloat(f.dataset.top||'0');var over=function(){var r=f.getBoundingClientRect();return r.bottom>limit()||r.top<top};
while(over()&&k>0.6){k-=0.04;els.forEach(function(x,i){x.style.fontSize=base[i]*k+'px'})}})</script>"""


def page(w, h, inner):
    global FONTS
    FONTS = FONTS or font_faces()
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>{FONTS}
html,body{{margin:0;width:{w}px;height:{h}px;overflow:hidden;background:#F7F0DE;font-family:'Source Sans 3',Arial,sans-serif;color:#1E3A5F}}
*{{box-sizing:border-box}}
.wrap{{position:relative;width:{w}px;height:{h}px;overflow:hidden}}
h1{{font-family:Nunito,Arial,sans-serif;font-weight:800;margin:0;line-height:1.05;letter-spacing:-.5px}}
.pill{{display:inline-block;background:#1E3A5F;color:#FEFDF9;border-radius:999px;padding:8px 22px;font-weight:600;font-size:24px;letter-spacing:.3px}}
.brand{{display:flex;align-items:center;gap:12px;font-family:Nunito,Arial,sans-serif;font-weight:800;font-size:28px;color:#1E3A5F}}
.brand b{{color:#4A7D90;font-weight:800}}
.art{{position:absolute;background-size:cover;background-position:center}}
</style></head><body><div class="wrap">{inner}</div>{FIT}</body></html>"""


def brand(style=""):
    return f'<div id="stop" class="brand" style="{style}">{MARK}<span>Paw<b>structions</b></span></div>'


def url(path):
    return "file://" + path


def banner(d, art):
    b = d["banner"]
    return page(1200, 630, f"""
<div class="art" style="inset:0;background-image:url({url(art)});background-position:right center"></div>
<div style="position:absolute;inset:0;background:linear-gradient(90deg,#F7F0DE 0%,#F7F0DE 30%,rgba(247,240,222,.85) 42%,rgba(247,240,222,0) 60%)"></div>
<div id="fit" style="position:absolute;left:64px;top:64px;width:560px">
  <span class="pill">{e(d.get('pillar_name') or '')}</span>
  <h1 style="font-size:66px;margin-top:26px">{e(b['headline'])}</h1>
  <p style="font-size:30px;line-height:1.3;margin:20px 0 0;color:#2F5261">{e(b['subline'])}</p>
</div>
{brand('position:absolute;left:64px;bottom:52px')}""")


def checklist(p, art):
    items = "".join(
        f'<li style="display:flex;gap:18px;align-items:center;margin:0 0 18px;font-size:34px"><span style="flex:none;width:40px;height:40px;border-radius:10px;border:4px solid #4A7D90;background:#FEFDF9"></span><span>{e(l)}</span></li>'
        for l in p["lines"][:7])
    return page(1080, 1350, f"""
<div class="art" style="left:0;top:0;width:1080px;height:600px;background-image:url({url(art)})"></div>
<div id="fit" style="position:absolute;left:0;top:560px;width:1080px;background:#F7F0DE;border-radius:40px 40px 0 0;padding:52px 72px 0">
  <span class="pill" style="background:#B5552E">Save this checklist</span>
  <h1 style="font-size:58px;margin:22px 0 34px">{e(p['headline'])}</h1>
  <ul style="list-style:none;padding:0;margin:0;font-weight:600;line-height:1.2;color:#243447">{items}</ul>
</div>
<div style="position:absolute;left:0;right:0;top:1290px;bottom:0;background:#F7F0DE"></div>
{brand('position:absolute;right:56px;bottom:40px')}""")


def steps(p, hook, spot):
    lines = p["lines"][:5]
    n = len(lines) + 1
    dots = lambda k: "".join(
        f'<span style="width:14px;height:14px;border-radius:50%;background:{"#1E3A5F" if i == k else "#C9BFA3"}"></span>' for i in range(n))
    out = [page(1080, 1080, f"""
<div class="art" style="left:0;bottom:0;width:1080px;height:762px;background-image:url({url(hook)})"></div>
<div style="position:absolute;left:0;top:318px;width:1080px;height:80px;background:linear-gradient(180deg,#F7F0DE,rgba(247,240,222,0))"></div>
<div id="fit" style="position:absolute;left:72px;top:64px;width:900px">
  <span class="pill">{n - 1} steps</span>
  <h1 style="font-size:76px;margin-top:20px">{e(p['headline'])}</h1>
</div>
<div id="stop" style="position:absolute;left:0;top:330px"></div>
<div style="position:absolute;right:56px;bottom:48px;background:#1E3A5F;color:#FEFDF9;border-radius:999px;padding:14px 30px;font-family:Nunito,Arial,sans-serif;font-weight:800;font-size:32px">Swipe &rarr;</div>
<div style="position:absolute;left:72px;bottom:62px;display:flex;gap:10px">{dots(0)}</div>""")]
    for i, line in enumerate(lines):
        out.append(page(1080, 1080, f"""
<div style="position:absolute;left:72px;top:72px;font-family:Nunito,Arial,sans-serif;font-weight:800;font-size:220px;line-height:1;color:#E6D9B8">{i + 1}</div>
<div id="fit" style="position:absolute;left:72px;top:300px;width:600px">
  <div class="t" style="font-size:26px;font-weight:600;color:#B5552E;letter-spacing:1px;text-transform:uppercase">Step {i + 1} of {n - 1}</div>
  <h1 style="font-size:70px;margin-top:16px">{e(line)}</h1>
</div>
<div class="art" style="right:-30px;bottom:60px;width:500px;height:500px;background-image:url({url(spot)});border-radius:50%"></div>
<div style="position:absolute;left:72px;bottom:62px;display:flex;gap:10px">{dots(i + 1)}</div>
{brand('position:absolute;left:72px;bottom:110px;transform:scale(.85);transform-origin:left')}"""))
    return out


def problem_fix(p, art):
    myth = p["format"] == "myth"
    lines = p["lines"]
    key = "truth" if myth else "fix"
    k = next((i for i, l in enumerate(lines) if l.lower().startswith(key)), max(1, len(lines) // 2))

    def strip(l):
        l = l.split(":", 1)[1].strip() if ":" in l[:10] else l
        return l[:1].upper() + l[1:]

    first = "".join(f"<p style='margin:0 0 10px;font-size:36px'>{e(strip(l))}</p>" for l in lines[:k])
    second = "".join(f"<p style='margin:0 0 10px;font-size:36px'>{e(strip(l))}</p>" for l in lines[k:])
    card = lambda label, color, bg, body: f"""<div style="background:{bg};border-radius:28px;padding:30px 36px;margin:0 0 22px">
<div class="t" style="font-family:Nunito,Arial,sans-serif;font-weight:800;font-size:30px;color:{color};text-transform:uppercase;letter-spacing:1px;margin-bottom:10px">{label}</div>
<div style="font-weight:600;line-height:1.25;color:#243447">{body}</div></div>"""
    return page(1080, 1350, f"""
<div class="art" style="left:0;top:0;width:1080px;height:560px;background-image:url({url(art)})"></div>
<div id="fit" style="position:absolute;left:0;top:520px;width:1080px;background:#F7F0DE;border-radius:40px 40px 0 0;padding:48px 64px 0">
  <h1 style="font-size:62px;margin:0 0 30px">{e(p['headline'])}</h1>
  {card('The myth' if myth else 'The problem', '#9A3F1F', '#F3E1D3', first)}
  {card('The truth' if myth else 'The fix', '#2F6475', '#DCEAE9', second)}
</div>
<div style="position:absolute;left:0;right:0;top:1290px;bottom:0;background:#F7F0DE"></div>
{brand('position:absolute;right:56px;bottom:36px;transform:scale(.85);transform-origin:right')}""")


def question(p, art):
    sub = " ".join(p["lines"][1:]) if len(p["lines"]) > 1 else ""
    return page(1080, 1080, f"""
<div class="art" style="inset:0;background-image:url({url(art)})"></div>
<div id="fit" data-top="360" style="position:absolute;left:48px;right:48px;bottom:48px;background:rgba(254,253,249,.96);border-radius:36px;padding:44px 52px;box-shadow:0 12px 40px rgba(30,58,95,.18)">
  <span class="pill" style="background:#B5552E">Your turn</span>
  <h1 style="font-size:66px;margin-top:20px">{e(p['headline'])}</h1>
  {f'<p style="font-size:34px;margin:16px 0 0;color:#2F5261">{e(sub)}</p>' if sub else ''}
</div>
<div id="stop" style="position:absolute;left:0;top:1056px"></div>""")


def render(doc, w, h, out_jpg):
    tmp_html = out_jpg + ".html"
    tmp_png = out_jpg + ".png"
    open(tmp_html, "w").write(doc)
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--window-size={w},{h}",
                    "--virtual-time-budget=8000", "--allow-file-access-from-files", f"--screenshot={tmp_png}",
                    f"file://{tmp_html}"], check=True, capture_output=True, timeout=120)
    subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "84", tmp_png, "--out", out_jpg],
                   check=True, capture_output=True)
    os.remove(tmp_html)
    os.remove(tmp_png)
    if os.path.getsize(out_jpg) < 20000:
        raise RuntimeError(f"{os.path.basename(out_jpg)} came out empty")
    return out_jpg


# ---------------------------------------------------------------------------
# One draft

def plan(d):
    """Every scene to draw: (raw file name, art, size key)."""
    jobs = []
    if d["banner"].get("art"):
        jobs.append(("banner", d["banner"]["art"], "banner"))
    for i, p in enumerate(d["social"]):
        n = i + 1
        if not p.get("art"):
            continue
        fmt = p["format"]
        if fmt == "checklist" or fmt in ("problem_fix", "myth"):
            jobs.append((f"post{n}", p["art"], "wide"))
        elif fmt == "steps":
            jobs.append((f"post{n}", p["art"], "hook"))
            if p.get("spot"):
                jobs.append((f"post{n}-spot", p["spot"], "spot"))
        elif fmt == "question":
            jobs.append((f"post{n}", p["art"], "square"))
    return jobs


def make(d, outdir):
    """Draws and lays out one draft into outdir/raw and outdir/final.
    Returns the finished file names (without folders)."""
    raw_dir, final_dir = os.path.join(outdir, "raw"), os.path.join(outdir, "final")
    os.makedirs(raw_dir, exist_ok=True)
    os.makedirs(final_dir, exist_ok=True)

    raw = {}
    for name, art, size in plan(d):
        path = os.path.join(raw_dir, name + ".png")
        if not os.path.exists(path):  # resume after a failed run
            while not comfy_idle():
                time.sleep(20)
            prompt, refs = scene_prompt(art)
            draw(prompt, refs, path, *SIZES[size])
        raw[name] = path

    finals = []
    fin = lambda name: os.path.join(final_dir, name + ".jpg")
    if "banner" in raw:
        render(banner(d, raw["banner"]), 1200, 630, fin("banner"))
        finals.append("banner.jpg")
    for i, p in enumerate(d["social"]):
        n = i + 1
        art = raw.get(f"post{n}")
        if not art:
            continue
        fmt = p["format"]
        if fmt == "checklist":
            render(checklist(p, art), 1080, 1350, fin(f"post{n}"))
            finals.append(f"post{n}.jpg")
        elif fmt in ("problem_fix", "myth"):
            render(problem_fix(p, art), 1080, 1350, fin(f"post{n}"))
            finals.append(f"post{n}.jpg")
        elif fmt == "question":
            render(question(p, art), 1080, 1080, fin(f"post{n}"))
            finals.append(f"post{n}.jpg")
        elif fmt == "steps" and raw.get(f"post{n}-spot"):
            # Same names as blog-publish.mjs: post2-image1.jpg is the hook.
            for j, doc in enumerate(steps(p, art, raw[f"post{n}-spot"])):
                render(doc, 1080, 1080, fin(f"post{n}-image{j + 1}"))
                finals.append(f"post{n}-image{j + 1}.jpg")
    for f in finals:
        log("laid out", f)
    return raw, finals


def jpeg(src, dst):
    subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "84", src, "--out", dst], check=True, capture_output=True)
    return dst


def publish(env, d, outdir, raw, finals):
    for name, path in raw.items():
        upload(env, d["id"], f"raw/{name}.jpg", jpeg(path, path[:-4] + ".jpg"))
    for name in finals:
        upload(env, d["id"], f"final/{name}", os.path.join(outdir, "final", name))
    manifest = os.path.join(outdir, "manifest.json")
    json.dump({"made": time.strftime("%Y-%m-%dT%H:%M:%S"), "final": finals, "raw": sorted(raw)}, open(manifest, "w"))
    upload(env, d["id"], "manifest.json", manifest)
    log("uploaded", d["id"], f"{len(finals)} images")


def main():
    args = sys.argv[1:]
    if args[:1] == ["--local"]:
        d = json.load(open(args[1]))
        raw, finals = make(d, args[2])
        print(json.dumps(finals))
        return
    env = config()
    try:
        comfy_idle()
    except Exception as err:  # ComfyUI not running: try again next run
        log("ComfyUI not reachable, skipping:", err)
        report(env, False, "The drawing software (ComfyUI) isn't running.")
        return
    payload = {"action": "art-queue"}
    if args[:1] == ["--id"]:
        payload["id"] = args[1]
    drafts = call(env, payload).get("drafts", [])
    problem = ""
    for d in drafts:
        outdir = os.path.join(CACHE, d["id"])
        try:
            log("drawing", d["id"], d.get("status"))
            raw, finals = make(d, outdir)
            if finals:
                publish(env, d, outdir, raw, finals)
        except Exception as err:
            # Leave what was drawn in the cache; the next run resumes.
            log("FAILED", d["id"], err)
            problem = f"Drawing failed: {err}"
    report(env, not problem, problem)


if __name__ == "__main__":
    main()
