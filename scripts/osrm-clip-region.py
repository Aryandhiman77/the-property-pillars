"""Build a small real OSM road extract without changing road geometry or IDs."""
import argparse
import json
from pathlib import Path
import osmium

parser = argparse.ArgumentParser()
parser.add_argument("--output", required=True)
parser.add_argument("--bbox", required=True, help="west,south,east,north")
parser.add_argument("sources", nargs="+")
args = parser.parse_args()
output = Path(args.output).resolve()
root = Path(__file__).resolve().parent.parent / ".runtime" / "osrm"
if not output.is_relative_to(root.resolve()):
    raise ValueError("The extract must stay inside the project's routing runtime")
west, south, east, north = map(float, args.bbox.split(","))
if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
    raise ValueError("Invalid region bounds")
output.parent.mkdir(parents=True, exist_ok=True)

class SelectRoads(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.ways = set()
        self.nodes = set()

    def way(self, way):
        if "highway" not in way.tags:
            return
        if any(node.location.valid() and west <= node.lon <= east
               and south <= node.lat <= north for node in way.nodes):
            self.ways.add(way.id)
            self.nodes.update(node.ref for node in way.nodes)

class WriteRoads(osmium.SimpleHandler):
    def __init__(self, selected, writer):
        super().__init__()
        self.selected = selected
        self.writer = writer

    def node(self, node):
        if node.id in self.selected.nodes:
            self.writer.add_node(node)

    def way(self, way):
        if way.id in self.selected.ways:
            self.writer.add_way(way)

    def relation(self, relation):
        if relation.tags.get("type") != "restriction":
            return
        members = list(relation.members)
        if members and all((member.type == "w" and member.ref in self.selected.ways)
                           or (member.type == "n" and member.ref in self.selected.nodes)
                           for member in members):
            self.writer.add_relation(relation)

merge = osmium.MergeInputReader()
for index, source in enumerate(args.sources):
    selected = SelectRoads()
    selected.apply_file(source, locations=True, idx="flex_mem")
    clipped = output.parent / ("source-" + str(index) + ".osm.pbf")
    with osmium.SimpleWriter(str(clipped)) as writer:
        WriteRoads(selected, writer).apply_file(source)
    merge.add_file(str(clipped))
    print(json.dumps({"source": Path(source).name, "roads": len(selected.ways),
                      "nodes": len(selected.nodes)}), flush=True)
with osmium.SimpleWriter(str(output)) as writer:
    merge.apply(writer, simplify=True)
print(json.dumps({"output": output.name, "bytes": output.stat().st_size}), flush=True)
