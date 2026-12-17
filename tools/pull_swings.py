"""Export SwingClub debug recordings over the existing authorized ADB connection."""
import argparse
import json
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET

parser = argparse.ArgumentParser()
parser.add_argument("--device", help="ADB serial, if multiple devices are connected")
args = parser.parse_args()
adb = ["adb"] + (["-s", args.device] if args.device else [])
base = adb + ["exec-out", "run-as", "de.swingclub.swingclub"]
dest = Path(__file__).resolve().parents[1] / "captures"
dest.mkdir(exist_ok=True)
prefs = subprocess.check_output(base + ["cat", "shared_prefs/FlutterSharedPreferences.xml"])
node = ET.fromstring(prefs).find("*[@name='flutter.swings-v1']")
rows = []
if node is not None:
    encoded = node.text.split("!", 1)[-1]
    rows = [json.loads(row) for row in json.loads(encoded)]
for row in rows:
    key = row["eventId"]
    if not key.replace("-", "").isalnum():
        raise ValueError("Invalid event ID")
    (dest / (key + ".summary.json")).write_text(json.dumps(row, indent=2))
recordings = subprocess.check_output(base + ["find", "app_flutter", "-name", "swing-example-*.json"], text=True).splitlines()
for name in recordings:
    data = subprocess.check_output(base + ["cat", name])
    json.loads(data)
    (dest / Path(name).name).write_bytes(data)
print(f"{len(rows)} Schlagprotokolle und {len(recordings)} markierte Sensoraufnahmen nach {dest} exportiert.")
