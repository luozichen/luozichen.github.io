from datetime import datetime, timezone
from flask import Flask, jsonify, request
from flask_cors import CORS
import json
import os
import re

try:
    import fcntl
except ImportError:  # pragma: no cover - Windows fallback
    fcntl = None

app = Flask(__name__)
# Enable CORS restricted to the GitHub Pages domain
CORS(app, resources={r"/api/*": {"origins": "https://luozichen.github.io"}})

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
COUNTER_FILE = os.path.join(BASE_DIR, 'counter.json')
LOCK_FILE = os.path.join(BASE_DIR, 'counter.lock')
TRACK_LOG_FILE = os.path.join(BASE_DIR, 'visits.jsonl')

SCREEN_RE = re.compile(r'^\d{1,5}x\d{1,5}$')
LANG_RE = re.compile(r'^[A-Za-z0-9_-]{1,32}$')


@app.after_request
def add_security_headers(response):
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    response.headers['Content-Security-Policy'] = "default-src 'none'; frame-ancestors 'none'"
    return response


def increment_count():
    # TODO(security): Public anonymous visitor counter; add proxy/WSGI rate limiting
    # if abuse or counter inflation becomes a concern.
    lock_fd = open(LOCK_FILE, 'w')
    try:
        if fcntl is not None:
            fcntl.flock(lock_fd.fileno(), fcntl.LOCK_EX)
        count = 0
        if os.path.exists(COUNTER_FILE):
            try:
                with open(COUNTER_FILE, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    if isinstance(data, dict) and isinstance(data.get('count'), int):
                        count = data['count']
            except (OSError, ValueError):
                count = 0
        count += 1
        tmp_path = COUNTER_FILE + '.tmp'
        with open(tmp_path, 'w', encoding='utf-8') as f:
            json.dump({'count': count}, f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, COUNTER_FILE)
        return count
    finally:
        if fcntl is not None:
            fcntl.flock(lock_fd.fileno(), fcntl.LOCK_UN)
        lock_fd.close()


def _clean_str(value, max_len=200, default='unknown'):
    if not isinstance(value, str):
        return default
    cleaned = ''.join(ch for ch in value.strip() if 32 <= ord(ch) < 127)
    return cleaned[:max_len] or default


@app.route('/api/counter', methods=['GET'])
def counter():
    return jsonify({"count": increment_count()})


@app.route('/api/track', methods=['POST'])
def track():
    # TODO(security): Public anonymous page-visit ping; enforce rate limits at the
    # hosting layer (PythonAnywhere/Cloudflare) to prevent log flooding.
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Invalid JSON payload"}), 400

    page = _clean_str(payload.get('page'), max_len=120, default='index.html')
    referrer = _clean_str(payload.get('referrer'), max_len=200, default='direct')
    screen_res = payload.get('screen_resolution', 'unknown')
    if not isinstance(screen_res, str) or not SCREEN_RE.match(screen_res):
        screen_res = 'unknown'
    language = payload.get('language', 'unknown')
    if not isinstance(language, str) or not LANG_RE.match(language):
        language = 'unknown'

    entry = {
        'ts': datetime.now(timezone.utc).isoformat(),
        'page': page,
        'referrer': referrer,
        'screen_resolution': screen_res,
        'language': language,
    }
    try:
        with open(TRACK_LOG_FILE, 'a', encoding='utf-8') as f:
            f.write(json.dumps(entry) + '\n')
    except OSError:
        return jsonify({"error": "Unable to record visit"}), 500
    return jsonify({"status": "ok"}), 202


@app.route('/', methods=['GET'])
def home():
    return "Visitor Counter API is running!"


if __name__ == '__main__':
    app.run(host='127.0.0.1', debug=False)
