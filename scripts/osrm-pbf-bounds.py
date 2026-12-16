"""Validate actual public OSM node bounds when the PBF header omits its bbox."""
import json
import math
import sys
import osmium

class Bounds(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.bbox = [math.inf, math.inf, -math.inf, -math.inf]
        self.count = 0
    def node(self, node):
        if node.location.valid():
            x, y = node.location.lon, node.location.lat
            self.bbox = [min(self.bbox[0], x), min(self.bbox[1], y), max(self.bbox[2], x), max(self.bbox[3], y)]
            self.count += 1

handler = Bounds()
handler.apply_file(sys.argv[1])
if not handler.count:
    raise ValueError('No usable OSM nodes')
print(json.dumps(handler.bbox))
