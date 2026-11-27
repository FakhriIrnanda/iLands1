"""Download the elevation grid drawn behind each station page and save it to public/terrain/<ID>.json.

Run from frontend/ when a station is added or moved:  python3 scripts/fetch_terrain.py
Source: Open-Meteo elevation API (Copernicus DEM). Sampled about every 200 m, so it is a picture, not survey data.
Existing files are skipped. Delete one to download it again.
"""
import json, pathlib, re, time, urllib.error, urllib.request

NX, NY = 34, 14
DLON, DLAT = 0.060, 0.022      # degrees covered, about 6.7 km x 2.4 km
PIN_X = 0.64                   # the station sits this far from the west edge, halfway down

source = pathlib.Path('lib/stations.ts').read_text()
stations = re.findall(r"id: '(\w+)'.*?lat:\s*([\d.]+),\s*lon:\s*([\d.]+)", source, re.S)
expected = re.findall(r"\{ id: '(\w+)'", source)
if [s[0] for s in stations] != expected:
    raise SystemExit(f'Could not read every station from lib/stations.ts: got {[s[0] for s in stations]}, expected {expected}')
out_dir = pathlib.Path('public/terrain')


def fetch(batch):
    url = 'https://api.open-meteo.com/v1/elevation?latitude=%s&longitude=%s' % (
        ','.join('%.5f' % p[0] for p in batch), ','.join('%.5f' % p[1] for p in batch))
    for attempt in range(5):
        try:
            return json.load(urllib.request.urlopen(url, timeout=60))['elevation']
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 4:
                raise
            time.sleep(70)


for sid, lat, lon in stations:
    target = out_dir / f'{sid}.json'
    if target.exists():
        continue
    lat, lon = float(lat), float(lon)
    pts = [(lat + DLAT / 2 - DLAT * j / (NY - 1), lon - DLON * PIN_X + DLON * i / (NX - 1)) for j in range(NY) for i in range(NX)]
    z = []
    for k in range(0, len(pts), 100):
        z += fetch(pts[k:k + 100])
        time.sleep(12)
    target.write_text(json.dumps({'nx': NX, 'ny': NY, 'pinX': PIN_X, 'widthKm': round(DLON * 110.9, 2),
                                  'heightKm': round(DLAT * 110.6, 2), 'z': [round(v) for v in z]}))
    print('saved', sid, min(z), max(z), flush=True)
print('done')
