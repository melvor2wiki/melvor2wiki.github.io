import json
import sys
import time
from pathlib import Path
from urllib.request import urlopen

endpoint = 'https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=3218350'
output = Path(sys.argv[1]) / 'steam.json'
with urlopen(endpoint, timeout=20) as response:
    snapshot = json.load(response)['response']
count = snapshot.get('player_count')
if snapshot.get('result') != 1 or type(count) is not int or count < 0:
    raise ValueError('Steam did not return a valid player count')
now = int(time.time())
bucket = now // 900
points = json.loads(output.read_text(encoding='utf-8')) if output.is_file() else []
points = [[at, players] for at, players in points if bucket - 2688 < at // 900 < bucket]
points.append([now, count])
output.write_text(json.dumps(points, separators=(',', ':')) + '\n', encoding='utf-8')
