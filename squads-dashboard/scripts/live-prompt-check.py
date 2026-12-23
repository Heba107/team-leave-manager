# TC-L-21: the hidden token prompt of live/squads-live.cjs in a real terminal, against a local fake Jira. Linux/macOS.
import http.server, json, os, pathlib, pty, select, signal, sys, threading, time

class H(http.server.BaseHTTPRequestHandler):
    def do_GET(s):
        s.send_response(200); s.end_headers()
        s.wfile.write(json.dumps([] if "field" in s.path else {"issues": []}).encode())
    def log_message(*a): pass

srv = http.server.ThreadingHTTPServer(("127.0.0.1", 54333), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
root = pathlib.Path(__file__).resolve().parent.parent
env = {"PATH": os.environ["PATH"], "PORT": "3139", "JIRA_SITE": "http://127.0.0.1:54333", "SQUAD_KEYS": ""}
pid, fd = pty.fork()
if pid == 0:
    os.execvpe("node", ["node", str(root / "live" / "squads-live.cjs")], env)
out = b""
def until(text, secs=20):
    global out
    end = time.time() + secs
    while text not in out and time.time() < end:
        if select.select([fd], [], [], 0.2)[0]:
            try: out += os.read(fd, 4096)
            except OSError: break
    return text in out
asked = until(b"Atlassian email"); os.write(fd, b"me@example.com\r")
asked = until(b"stays hidden") and asked; time.sleep(0.5); os.write(fd, b"SECRET-TOKEN-XYZ\r")
started = until(b"Open http://localhost:3139")
os.kill(pid, signal.SIGTERM); srv.shutdown()
saved = any(b"SECRET-TOKEN-XYZ" in p.read_bytes() for p in (root / "live").iterdir() if p.is_file())
ok = asked and started and b"SECRET-TOKEN-XYZ" not in out and not saved
print("PASS" if ok else f"FAIL asked={asked} started={started} saved={saved}")
sys.exit(0 if ok else 1)
