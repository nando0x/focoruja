"""Páginas e continuações locais para o teste de adição pelas listas."""
import json
from pathlib import Path
from urllib.parse import urlparse, parse_qs


def items(first, last, token=None):
    videos = [{'playlistVideoRenderer': {
        'videoId': f'aula{i:07d}', 'title': {'simpleText': f'Aula {i}'}, 'lengthSeconds': str(60 + i)
    }} for i in range(first, last + 1)]
    if token:
        videos.append({'continuationItemRenderer': {
            'continuationEndpoint': {'continuationCommand': {'token': token}}
        }})
    return videos


def page(server):
    url = urlparse(server.path)
    body = Path(__file__).with_name('quickadd.html').read_text(encoding='utf-8')
    if url.path == '/playlist':
        key = parse_qs(url.query).get('list', [''])[0]
        owner = {'text': 'Canal Escola', 'navigationEndpoint': {'browseEndpoint': {'canonicalBaseUrl': '/@escola'}}}
        data = {
            'metadata': {'playlistMetadataRenderer': {'title': 'Curso de desenho'}},
            'header': {'playlistHeaderRenderer': {'ownerText': {'runs': [owner]}}},
            'contents': {'playlistVideoListRenderer': {
                'contents': [] if key == 'privada' else items(1, 100, 'erro' if key == 'parcial' else 'segunda')
            }}
        }
        body = body.replace('<!-- playlist -->', '<ytd-playlist-header-renderer><h1>Curso de desenho</h1>'
                            '</ytd-playlist-header-renderer><script>var ytInitialData = ' + json.dumps(data) +
                            '; var config = {"INNERTUBE_CONTEXT":{"client":{"clientName":"WEB","clientVersion":"teste"}}};</script>')
    server.send_body(body, 'text/html; charset=utf-8')


def continuation(server):
    payload = json.loads(server.rfile.read(int(server.headers['Content-Length'])))
    token = payload.get('continuation')
    if token not in ('segunda', 'terceira') or payload['context']['client']['clientVersion'] != 'teste':
        return server.send_body('', 'text/plain', 503)
    # O primeiro vídeo da segunda página também apareceu no fim da primeira.
    more = items(100, 104, 'terceira') if token == 'segunda' else items(105, 107)
    data = {'onResponseReceivedActions': [{'appendContinuationItemsAction': {'continuationItems': more}}]}
    server.send_body(json.dumps(data), 'application/json')
