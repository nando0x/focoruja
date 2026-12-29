# Servidor da página de teste: "/" abre o harness (o content.js só monta o painel em location.pathname === "/")
# e "/watch?v=ID" imita a página de um vídeo, com um <video> tocando /tone.wav.
# "/@canal" imita a página de um canal (só o id dele) e "/feeds/videos.xml?channel_id=UC..." o feed público,
# com 6 vídeos recentes (o 3º é um Short) e ids que dependem do canal.
import http.server, os, re, sys, hashlib, base64, time
from urllib.parse import urlparse, parse_qs
sys.dont_write_bytecode = True
import quickadd
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def do_GET(self):
        if self.path == '/' or self.path.startswith('/?'):
            self.path = '/tests/harness/index.html'
        elif self.path == '/watch' or self.path.startswith('/watch?'):
            self.path = '/tests/harness/watch.html'
        elif urlparse(self.path).path in ('/results', '/playlist'):
            return quickadd.page(self)
        elif self.path == '/tone.wav' or self.path.startswith('/tone.wav?'):
            return self.send_tone()
        elif self.path.startswith('/@'):
            return self.send_channel()
        elif self.path.startswith('/feeds/videos.xml'):
            return self.send_feed()
        return super().do_GET()
    def do_POST(self):
        if urlparse(self.path).path == '/youtubei/v1/browse':
            return quickadd.continuation(self)
        self.send_error(404)
    def send_tone(self):
        # 2 minutos de silêncio em WAV (8 kHz, mono): o <video> da página /watch toca isso.
        import struct
        rate, secs = 8000, 120
        data = bytes(rate * secs)
        head = b'RIFF' + struct.pack('<I', 36 + len(data)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, rate, rate, 1, 8) + b'data' + struct.pack('<I', len(data))
        body = head + bytes([128]) * len(data)
        # com Range o <video> consegue pular (sem isso, mudar currentTime volta ao começo)
        total = len(body)
        r = re.match(r'bytes=(\d+)-(\d*)$', self.headers.get('Range') or '')
        if r:
            start = min(int(r.group(1)), total - 1)
            end = min(int(r.group(2) or total - 1), total - 1)
            body = body[start:end + 1]
        self.send_response(206 if r else 200)
        self.send_header('Content-Type', 'audio/wav')
        self.send_header('Accept-Ranges', 'bytes')
        if r:
            self.send_header('Content-Range', f'bytes {start}-{end}/{total}')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def send_body(self, body, ctype, code=200):
        data = body.encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    @staticmethod
    def fake_id(handle):
        h = base64.urlsafe_b64encode(hashlib.sha1(handle.lower().encode()).digest()).decode()
        return 'UC' + h[:22]
    def send_channel(self):
        handle = urlparse(self.path).path.split('/')[1]
        if handle.lower() == '@quebrado':
            return self.send_body('não achei', 'text/plain', 404)
        cid = self.fake_id(handle)
        self.send_body(f'<!doctype html><html><head><link rel="canonical" href="https://www.youtube.com/channel/{cid}"></head>'
                       f'<body><script>var ytInitialData = {{"metadata":{{"channelMetadataRenderer":{{"externalId":"{cid}"}}}}}};</script></body></html>', 'text/html; charset=utf-8')
    def send_feed(self):
        cid = (parse_qs(urlparse(self.path).query).get('channel_id') or [''])[0]
        if not cid.startswith('UC'):
            return self.send_body('', 'text/plain', 404)
        now = time.time()
        entries = []
        for i in range(6):
            vid = (cid[2:8] + 'n' + str(i) + '____')[:11].replace('-', '_')
            pub = time.strftime('%Y-%m-%dT%H:%M:%S+00:00', time.gmtime(now - i * 1.5 * 86400 - 3600))
            kind = 'shorts/' if i == 2 else 'watch?v='
            entries.append(f'''<entry><id>yt:video:{vid}</id><yt:videoId>{vid}</yt:videoId><yt:channelId>{cid}</yt:channelId>
<title>Vídeo novo {i + 1} &amp; exercícios</title><link rel="alternate" href="https://www.youtube.com/{kind}{vid}"/>
<published>{pub}</published></entry>''')
        self.send_body('<?xml version="1.0" encoding="UTF-8"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" '
                       'xmlns="http://www.w3.org/2005/Atom"><title>Canal</title>' + ''.join(entries) + '</feed>', 'application/atom+xml; charset=utf-8')
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def log_message(self, *a): pass
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8766
class Server(http.server.ThreadingHTTPServer):
    # o padrão é 5: o Chromium pede vários arquivos de uma vez e o Windows recusa o excesso (a página abria sem um script)
    request_queue_size = 128
Server(('127.0.0.1', port), H).serve_forever()
