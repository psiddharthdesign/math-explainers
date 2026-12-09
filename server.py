#!/usr/bin/env python3
"""Serves the Math Explainer app on localhost, saves exports, and writes scripts with a model you choose.

Script writers (all run on this Mac unless you point one at a remote URL):
  ollama   -> http://localhost:11434          (any model you already have installed)
  openai   -> any OpenAI-compatible server    (LM Studio, llama.cpp, vLLM, ...; set the base URL in the app)
  claude   -> the Claude Code CLI on this Mac (uses your own login)
Nothing is downloaded by this server.
"""
import json, os, re, shlex, shutil, subprocess, sys, tempfile, time, urllib.error, urllib.request, uuid
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5191
FALLBACK = Path.home() / "Downloads"
OLLAMA = os.environ.get("OLLAMA_HOST", "http://localhost:11434").rstrip("/")
if not OLLAMA.startswith("http"):
    OLLAMA = "http://" + OLLAMA
CLAUDE = shutil.which("claude") or shutil.which("claude", path=f"{Path.home()}/.local/bin:/opt/homebrew/bin:/usr/local/bin")
CODEX = (shutil.which("codex") or shutil.which("codex", path=f"{Path.home()}/.local/bin:/opt/homebrew/bin:/usr/local/bin")
         or next((str(c) for c in (Path("/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex"),
                                   Path("/Applications/Codex.app/Contents/Resources/codex-cli/bin/codex")) if c.exists()), None))
FFMPEG = shutil.which("ffmpeg") or shutil.which("ffmpeg", path="/opt/homebrew/bin:/usr/local/bin")
SPARE = int(os.environ.get("EXPORT_SPARE_BYTES") or 700_000_000)


def export_folder():
    """EXPORT_DIR, else the folder named in export-folder.txt, else Downloads. A missing folder is never created."""
    if os.environ.get("EXPORT_DIR"):
        return Path(os.environ["EXPORT_DIR"])
    setting = ROOT / "export-folder.txt"
    if setting.is_file():
        chosen = Path(setting.read_text().strip()).expanduser()
        if chosen.is_absolute() and chosen.is_dir():
            return chosen
    return FALLBACK


def skill_text(name):
    """Body of skills/<name>/SKILL.md without its front matter: the single source of truth for script writing."""
    path = ROOT / "skills" / name / "SKILL.md"
    text = path.read_text() if path.is_file() else ""
    return re.sub(r"\A---.*?---\s*", "", text, flags=re.S).strip()


def system_prompt():
    example = (ROOT / "projects" / "multiply-fractions.json")
    shot = example.read_text() if example.is_file() else "{}"
    return (
        "You are the script writer and storyboard artist inside a math-explainer video tool.\n\n"
        + skill_text("math-explainer-script")
        + "\n\n=== STORYBOARD FORMAT AND VISUAL VOCABULARY ===\n\n"
        + skill_text("math-explainer-motion")
        + "\n\n=== A COMPLETE, CORRECT EXAMPLE STORYBOARD ===\n\n"
        + shot
        + "\n\nReply with ONE JSON object (the storyboard) and nothing else: no prose, no markdown fences."
    )


def user_prompt(data):
    lines = [f"Concept: {data['concept']}"]
    if data.get("script", "").strip():
        lines.append("The author's own script (keep their words and order; only trim for TTS and add the visuals):\n" + data["script"].strip())
    lines.append(f"Target length: about {data.get('minutes', 1)} minute(s) of narration.")
    if data.get("audience"):
        lines.append(f"Audience: {data['audience']}.")
    if data.get("_retry"):
        lines.append(f"Your previous answer was rejected for this reason: {data['_retry']}. Fix exactly that and keep everything else good.")
    lines.append("Write the storyboard JSON now.")
    return "\n".join(lines)


def http_json(url, payload=None, headers=None, timeout=600):
    request = urllib.request.Request(url, data=json.dumps(payload).encode() if payload is not None else None,
                                     headers={"Content-Type": "application/json", **(headers or {})})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read())


def ollama_models():
    try:
        return [m["name"] for m in http_json(f"{OLLAMA}/api/tags", timeout=2).get("models", [])]
    except (urllib.error.URLError, OSError, ValueError):
        return None


def clean_url(url, fallback):
    url = (url or "").strip().rstrip("/") or fallback
    if not url.startswith("http"):
        url = "http://" + url
    return url


def list_models(provider, url):
    """Models available on this Mac or on another computer's Ollama / OpenAI-compatible server."""
    if provider == "ollama":
        base = clean_url(url, OLLAMA)
        return [m["name"] for m in http_json(f"{base}/api/tags", timeout=5).get("models", [])]
    base = clean_url(url, "http://localhost:1234/v1")
    return [m["id"] for m in http_json(f"{base}/models", timeout=5).get("data", [])]


def add_usage(data, inp=0, out=0, cost=None, model=None):
    """Adds one model call's tokens to this request's running total (a retry costs tokens too)."""
    u = data.setdefault("_usage", {"input": 0, "output": 0, "calls": 0, "cost": None, "model": None, "reported": False})
    u["calls"] += 1
    if inp or out:
        u["input"] += int(inp or 0)
        u["output"] += int(out or 0)
        u["reported"] = True
    if cost is not None:
        u["cost"] = (u["cost"] or 0) + float(cost)
    if model:
        u["model"] = model


def usage_summary(data):
    u = data.get("_usage") or {"input": 0, "output": 0, "calls": 0, "cost": None, "model": None, "reported": False}
    return {**u, "total": u["input"] + u["output"], "writer": data.get("provider")}


def write_ollama(data):
    reply = http_json(f"{clean_url(data.get('baseUrl'), OLLAMA)}/api/chat", {
        "model": data["model"], "stream": False, "format": "json",
        "options": {"temperature": 0.5, "num_ctx": 16384},
        "messages": [{"role": "system", "content": system_prompt()}, {"role": "user", "content": user_prompt(data)}],
    })
    add_usage(data, reply.get("prompt_eval_count"), reply.get("eval_count"), model=data.get("model"))
    return reply["message"]["content"]


def write_openai(data):
    base = (data.get("baseUrl") or "http://localhost:1234/v1").rstrip("/")
    headers = {"Authorization": f"Bearer {data['apiKey']}"} if data.get("apiKey") else {}
    reply = http_json(f"{base}/chat/completions", {
        "model": data.get("model") or "local-model", "temperature": 0.5,
        "messages": [{"role": "system", "content": system_prompt()}, {"role": "user", "content": user_prompt(data)}],
    }, headers)
    usage = reply.get("usage") or {}
    add_usage(data, usage.get("prompt_tokens"), usage.get("completion_tokens"), model=reply.get("model") or data.get("model"))
    return reply["choices"][0]["message"]["content"]


def write_claude(data):
    if not CLAUDE:
        raise RuntimeError("Claude Code is not installed on this Mac")
    env = {k: v for k, v in os.environ.items() if not k.startswith(("CLAUDE", "ANTHROPIC"))}
    model = str(data.get("model") or "")
    if not re.match(r"^(claude-[\w.\-\[\]]+|opus|sonnet|haiku|fable|best|default)(\[1m\])?$", model):
        model = "sonnet"  # a name left over from another writer (llama3:latest...) would be refused
    command = [CLAUDE, "-p", "--model", model, "--output-format", "json", "--tools", "", "--strict-mcp-config",
               "--setting-sources", "", "--no-session-persistence", "--system-prompt", system_prompt()]
    done = subprocess.run(command, input=user_prompt(data), capture_output=True, text=True, env=env,
                          cwd=tempfile.gettempdir(), timeout=420)
    if done.returncode:
        raise RuntimeError((done.stderr or done.stdout).strip()[:300] or "Claude stopped unexpectedly")
    try:
        reply = json.loads(done.stdout)
        usage = reply.get("usage") or {}
        used_in = sum(usage.get(k) or 0 for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"))
        add_usage(data, used_in, usage.get("output_tokens"), reply.get("total_cost_usd"), model)
        if reply.get("is_error"):
            raise RuntimeError(str(reply.get("result"))[:300])
        return str(reply.get("result") or "")
    except ValueError:
        return done.stdout


def codex_models():
    """The models Codex lists for this login (it rejects ones its account cannot use)."""
    try:
        cache = json.loads((Path.home() / ".codex" / "models_cache.json").read_text())
        return [m["slug"] for m in cache.get("models", []) if m.get("visibility") == "list"]
    except (OSError, ValueError, KeyError):
        return []


def run_agent(command, prompt, timeout=420):
    done = subprocess.run(command, input=prompt, capture_output=True, text=True, cwd=tempfile.mkdtemp(), timeout=timeout)
    return done


def write_codex(data):
    if not CODEX:
        raise RuntimeError("Codex is not installed on this Mac")
    allowed = codex_models()
    # a model name left over from another writer (e.g. an Ollama one) is not valid for this login
    model = data.get("model") if data.get("model") in allowed or not allowed else None
    model = model or (allowed or [None])[0]
    out = Path(tempfile.mkdtemp()) / "answer.txt"
    command = [CODEX, "exec", "-s", "read-only", "--ephemeral", "--skip-git-repo-check", "--json", "-o", str(out)]
    if model:
        command += ["-m", model]
    done = run_agent(command + ["-"], system_prompt() + "\n\n---\n\n" + user_prompt(data))
    used_in = used_out = 0
    for line in (done.stdout or "").splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if event.get("type") == "turn.completed":
            usage = event.get("usage") or {}
            used_in += usage.get("input_tokens") or 0
            used_out += (usage.get("output_tokens") or 0) + (usage.get("reasoning_output_tokens") or 0)
    add_usage(data, used_in, used_out, model=model)
    if out.exists() and out.read_text().strip():
        return out.read_text()
    plain = re.sub(r"\x1b\[[0-9;]*m", "", done.stderr or "")
    message = [l for l in plain.splitlines() if l.startswith("ERROR")]
    raise RuntimeError((message[-1] if message else (plain or done.stdout).strip()[-300:]) or "Codex returned no answer")


def write_command(data):
    """Any command-line tool that reads a prompt on stdin and prints its answer, e.g. `gemini -p -` or `ollama run llama3`."""
    command = shlex.split(data.get("command") or "")
    if not command:
        raise RuntimeError("Type the command to run")
    if not shutil.which(command[0]):
        raise RuntimeError(f"'{command[0]}' was not found on this Mac")
    done = run_agent(command, system_prompt() + "\n\n---\n\n" + user_prompt(data))
    if done.returncode or not done.stdout.strip():
        raise RuntimeError(re.sub(r"\x1b\[[0-9;]*m", "", (done.stderr or done.stdout)).strip()[-300:] or "the command returned no answer")
    add_usage(data, model=data.get("command", "").split()[0] if data.get("command") else None)
    return done.stdout


WRITERS = {"ollama": write_ollama, "openai": write_openai, "claude": write_claude, "codex": write_codex, "command": write_command}


def first_json(text):
    fenced = re.search(r"```(?:json)?\s*(.*?)```", text, re.S)
    body = fenced.group(1) if fenced else text
    start, end = body.find("{"), body.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("the model did not return a storyboard")
    return json.loads(body[start:end + 1])



# ---------- math sanity: a wrong equation on screen is worse than no equation ----------
from fractions import Fraction

_TOK = re.compile(r"\s*(\d+(?:\.\d+)?|[()+\-*/^])")


def _evaluate(text):
    """Exact value of a purely numeric expression, or None when it holds letters, blanks or anything we cannot verify."""
    text = re.sub(r"\{(\d+)\s+(\d+)/(\d+)\}", r"(\1+\2/\3)", text)
    text = re.sub(r"\{(\d+)/(\d+)\}(?::\w+)?", r"(\1/\2)", text)
    text = re.sub(r"\^\{(-?\d+)\}", r"^(\1)", text)
    text = re.sub(r"(?<=\d)\s*:\w+", "", text)
    text = text.replace("×", "*").replace("÷", "/").replace("−", "-")
    tokens, pos = [], 0
    while pos < len(text):
        if text[pos].isspace():
            pos += 1
            continue
        m = _TOK.match(text, pos)
        if not m:
            return None
        tokens.append(m.group(1))
        pos = m.end()
    if not tokens:
        return None
    i = 0

    def peek():
        return tokens[i] if i < len(tokens) else None

    def atom():
        nonlocal i
        t = peek()
        if t is None:
            raise ValueError
        i += 1
        if t == "(":
            v = expr()
            if peek() != ")":
                raise ValueError
            i += 1
            return v
        if t == "-":
            return -power()
        return Fraction(t)

    def power():
        nonlocal i
        base = atom()
        if peek() == "^":
            i += 1
            exp = power()
            if exp.denominator != 1 or abs(exp) > 12:
                raise ValueError
            return base ** int(exp)
        return base

    def term():
        nonlocal i
        v = power()
        while peek() in ("*", "/"):
            op = tokens[i]
            i += 1
            r = power()
            if op == "/" and r == 0:
                raise ValueError
            v = v * r if op == "*" else v / r
        return v

    def expr():
        nonlocal i
        v = term()
        while peek() in ("+", "-"):
            op = tokens[i]
            i += 1
            r = term()
            v = v + r if op == "+" else v - r
        return v

    try:
        value = expr()
        return value if i == len(tokens) else None
    except (ValueError, ZeroDivisionError, OverflowError):
        return None


def _show(v):
    return str(v.numerator) if v.denominator == 1 else f"{v.numerator}/{v.denominator}"


def equation_problem(expr):
    """Returns a sentence when a numeric chain such as '3 x 2 = 6 + 1 = 1' is not true; None when fine or unverifiable."""
    sides = [part.strip() for part in " ".join(str(expr).split("|")).split("=")]
    values = [_evaluate(side) for side in sides]
    for k in range(len(sides) - 1):
        a, b = values[k], values[k + 1]
        if a is not None and b is not None and a != b:
            return f'the equation "{expr}" is not true: "{sides[k]}" is {_show(a)} but "{sides[k + 1]}" is {_show(b)}'
    return None


def _token_count(stage):
    return len(re.findall(r"\{[^}]+\}(?::\w+)?|\S+", stage))


def check(storyboard):
    """Structural and "pictures first" checks so a weak or lazy answer is retried, with the reason, instead of shown."""
    if not isinstance(storyboard.get("scenes"), list) or not storyboard["scenes"]:
        raise ValueError('storyboard has no "scenes"')
    flat = 0
    page = None
    problems = []
    pages = []

    def judge(p):
        if p["emoji"] == 0:
            problems.append(f"the page starting at beat {p['start']} has no emoji item (every page needs at least one emoji picture)")
        if p["text"] > 2:
            problems.append(f"the page starting at beat {p['start']} has {p['text']} text/label lines (at most 2; use emoji, pies, bars and the equation instead)")

    for scene in storyboard["scenes"]:
        for b, beat in enumerate(scene.get("beats", [])):
            flat += 1
            if not str(beat.get("say", "")).strip():
                raise ValueError("a beat has no say text")
            if not beat.get("show"):
                problems.append(f"beat {flat} shows nothing (every beat must change something on screen)")
            if b == 0 or beat.get("new"):
                if page:
                    judge(page)
                page = {"start": flat, "emoji": 0, "text": 0, "maths": {}, "marks": []}
                pages.append(page)
            for item in beat.get("show") or []:
                if item.get("t") == "emoji":
                    page["emoji"] += 1
                if item.get("t") in ("text", "label"):
                    page["text"] += 1
                if item.get("t") == "math":
                    page["maths"][item.get("id") or f"_{flat}"] = str(item.get("expr", ""))
                    wrong = equation_problem(item.get("expr", ""))
                    if wrong:
                        problems.append(f"beat {flat}: {wrong}")
                if item.get("t") == "mark":
                    page["marks"].append((flat, item))
    if page:
        judge(page)
    for p in pages:
        for beat_no, mark in p["marks"]:
            target = mark.get("on")
            if target is None:
                continue
            if target not in p["maths"]:
                problems.append(f'beat {beat_no}: a mark points at math id "{target}", which is not on that page')
                continue
            stages = [x.strip() for x in p["maths"][target].split("|")]
            if "stage" in mark and not 0 <= mark["stage"] < len(stages):
                problems.append(f'beat {beat_no}: a mark uses stage {mark["stage"]} but "{target}" has {len(stages)} stages (0 to {len(stages) - 1})')
            elif "tok" in mark and "stage" in mark and not 0 <= mark["tok"] < _token_count(stages[mark["stage"]]):
                problems.append(f'beat {beat_no}: a mark uses token {mark["tok"]} of stage {mark["stage"]}, which has only {_token_count(stages[mark["stage"]])} tokens')
    if problems:
        raise ValueError("; ".join(problems[:5]))


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".js": "text/javascript"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def reply(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def local(self):
        """Only this page may ask for files to be written or models to be run."""
        allowed = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}
        origin = self.headers.get("Origin")
        return self.headers.get("Host") in allowed and (origin is None or origin.split("//")[-1] in allowed)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/health":
            models = ollama_models()
            return self.reply(200, {
                "folder": str(export_folder()), "ffmpeg": bool(FFMPEG), "claude": bool(CLAUDE), "codex": bool(CODEX), "codexModels": codex_models(),
                "ollama": models is not None, "ollamaModels": models or [], "ollamaUrl": OLLAMA,
            })
        if path == "/projects":
            return self.reply(200, sorted(p.name for p in (ROOT / "projects").glob("*.json")))
        super().do_GET()

    def do_POST(self):
        url = urlparse(self.path)
        if not self.local() or self.headers.get("X-Local") != "1":
            return self.reply(403, {"error": "not allowed"})
        if url.path == "/save":
            return self.save_file({k: v[0] for k, v in parse_qs(url.query).items()})
        if url.path == "/script":
            return self.write_script()
        if url.path == "/models":
            try:
                data = json.loads(self.rfile.read(min(int(self.headers.get("Content-Length") or 0), 10_000)))
                return self.reply(200, {"models": list_models(data.get("provider", "ollama"), data.get("baseUrl"))})
            except urllib.error.URLError as error:
                return self.reply(502, {"error": f"could not reach that server: {error.reason}"})
            except (ValueError, KeyError, TypeError, OSError) as error:
                return self.reply(502, {"error": f"that server did not answer like Ollama or an OpenAI-compatible server ({error})"})
        if url.path == "/project":
            return self.save_project({k: v[0] for k, v in parse_qs(url.query).items()})
        self.reply(404, {"error": "unknown request"})

    def write_script(self):
        try:
            data = json.loads(self.rfile.read(min(int(self.headers.get("Content-Length") or 0), 400_000)))
            if not str(data.get("concept", "")).strip():
                raise KeyError("concept")
            writer = WRITERS[data.get("provider", "ollama")]
        except (ValueError, KeyError, TypeError):
            return self.reply(400, {"error": "bad request: give a concept and a provider (ollama, openai, claude, codex or command)"})
        last = "no attempt was made"
        for attempt in range(3):
            if attempt:
                data["_retry"] = last
            try:
                storyboard = first_json(writer(data))
                check(storyboard)
                return self.reply(200, {"storyboard": storyboard, "attempts": attempt + 1, "usage": usage_summary(data)})
            except urllib.error.URLError as error:
                return self.reply(502, {"error": f"could not reach the model server: {error.reason}", "usage": usage_summary(data)})
            except subprocess.TimeoutExpired:
                return self.reply(504, {"error": "the model took too long", "usage": usage_summary(data)})
            except (ValueError, RuntimeError, KeyError) as error:
                last = str(error)
        self.reply(502, {"error": f"the model's answer was not a usable storyboard ({last}). Try again or choose a larger model.", "usage": usage_summary(data)})

    def save_project(self, query):
        name = re.sub(r"[^a-z0-9-]", "", query.get("name", "").lower()) or "project"
        body = self.rfile.read(min(int(self.headers.get("Content-Length") or 0), 2_000_000))
        try:
            json.loads(body)
        except ValueError:
            return self.reply(400, {"error": "not JSON"})
        (ROOT / "projects" / f"{name}.json").write_bytes(body)
        self.reply(200, {"name": f"{name}.json"})

    def save_file(self, query):
        match = re.fullmatch(r"([A-Za-z0-9_-]{1,80})", query.get("name", ""))
        length = int(self.headers.get("Content-Length") or 0)
        out = export_folder()
        if not match or not 0 < length < 20_000_000_000:
            self.close_connection = True
            return self.reply(400, {"error": "bad file"})
        if shutil.disk_usage(out).free < length + SPARE:
            self.close_connection = True
            return self.reply(507, {"error": f"not enough disk space in {out}"})
        target = out / f"{match.group(1)}.mp4"
        if target.exists():
            target = out / f"{match.group(1)}-{time.strftime('%H%M%S')}-{uuid.uuid4().hex[:3]}.mp4"
        partial = target.with_suffix(".mp4.part")
        try:
            with open(partial, "wb") as handle:
                while length:
                    chunk = self.rfile.read(min(length, 1 << 20))
                    if not chunk:
                        raise OSError("the upload stopped early")
                    handle.write(chunk)
                    length -= len(chunk)
            partial.rename(target)
        except OSError as error:
            partial.unlink(missing_ok=True)
            self.close_connection = True
            return self.reply(500, {"error": f"could not save: {error}"})
        self.reply(200, {"path": str(target)})


if __name__ == "__main__":
    sys.stdout.reconfigure(line_buffering=True)
    print(f"Math Explainer: http://localhost:{PORT}")
    print(f"Exports go to: {export_folder()}")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
