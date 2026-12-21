"""Run a GolfRange Dortmund hole preview (holes 1-9) on a registered Cast device."""
import argparse
import math
import os
import time
from queue import Empty, Queue

import pychromecast
from pychromecast.controllers import BaseController

APP_ID = os.environ.get("CAST_APP_ID", "235C7E4E")
NAMESPACE = os.environ.get("CAST_NAMESPACE", "urn:x-cast:us.ludewig.sofaopen.game")


class Preview(BaseController):
    def __init__(self, app_id=APP_ID, namespace=NAMESPACE):
        super().__init__(namespace, app_id)
        self.replies = Queue()

    def receive_message(self, message, data):
        if "golfPreview" in data:
            self.replies.put(data)
            return True
        return False

    def request(self, command, shot=None, **extra):
        revision = time.monotonic_ns() // 1_000_000
        payload = {"golfPreview": command, "revision": revision, **extra}
        if shot is not None:
            payload["shot"] = shot
        self.send_message(payload)
        until = time.monotonic() + 30
        result = None
        try:
            while time.monotonic() < until:
                reply = self.replies.get(timeout=max(0.01, until - time.monotonic()))
                if reply["golfPreview"] == revision and reply["type"] != "started":
                    result = reply
                    break
        except Empty:
            pass
        expected = {"reset": "reset", "shot": "complete", "close": "closed"}[command]
        if result is None or result["type"] != expected:
            raise SystemExit(f"Cast {command} failed ({result})")
        return result


def choose_shot(state):
    distance = float(state.get("distance", 100))
    lie = state.get("lie", "tee")
    if lie == "green":
        effective_max = max(5, min(28, math.ceil(distance * 1.65 + 1.5)))
        power = max(0.12, min(0.98, round(math.sqrt(min(1.0, distance / effective_max)), 2)))
        return ("putter", power)
    if distance > 205:
        return ("driver", 0.96)
    if distance > 180:
        return ("3w", 0.94)
    if distance > 155:
        return ("4i", 0.94)
    if distance > 125:
        return ("7i", min(1.0, round(distance / 142, 2)))
    if distance > 100:
        return ("9i", min(1.0, round(distance / 115, 2)))
    if distance > 74:
        return ("pw", min(1.0, round(distance / 92, 2)))
    if distance > 48:
        return ("sw", min(1.0, round(distance / 64, 2)))
    if distance > 26:
        return ("lw", min(1.0, round(distance / 42, 2)))
    return ("chip", max(0.25, min(1.0, round(distance / 24, 2))))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("device", help="Cast device name, for example OLED")
    parser.add_argument(
        "--course",
        choices=["dortmund", "castrop"],
        default="dortmund",
        help="Course id (default: dortmund)",
    )
    parser.add_argument("--hole", type=int, default=8, help="Hole number (1-9 Dortmund, 1-27 Castrop, default 8)")
    parser.add_argument("--max-shots", type=int, default=6, help="Maximum shots to play (default 6)")
    parser.add_argument("--host", help="Direct Cast TV IP address fallback when mDNS discovery is unavailable")
    parser.add_argument(
        "--app-id",
        default=APP_ID,
        help="Google Cast receiver App ID (default: CAST_APP_ID env or 235C7E4E)",
    )
    parser.add_argument(
        "--namespace",
        default=NAMESPACE,
        help="Google Cast custom message namespace (default: CAST_NAMESPACE env or urn:x-cast:us.ludewig.sofaopen.game)",
    )
    parser.add_argument("--bench", action="store_true", help="Show live FPS overlay on TV")
    parser.add_argument(
        "--res",
        type=int,
        default=None,
        help="TV internal vertical resolution cap in px (default: 1080 for medium/high, 720 for low; e.g. 540, 720, 1080)",
    )
    parser.add_argument(
        "--shadows",
        type=str,
        choices=["0", "1", "basic", "vsm", "soft"],
        default=None,
        help="TV shadow mode: vsm (default soft 1-tap), basic, soft, 1 (alias for soft), 0 (off)",
    )
    parser.add_argument("--no-shadows", action="store_true", help="Shortcut for --shadows 0")
    parser.add_argument(
        "--fps",
        type=int,
        choices=[30, 60],
        default=None,
        help="TV frame pacing cap (60 default, 30 optional)",
    )
    parser.add_argument(
        "--quality",
        choices=["low", "tv", "medium", "high"],
        default=None,
        help="TV graphics preset (medium default: 1080p/60fps/vsm@2048; low/tv: 720p/60fps/vsm@1024; high: desktop quality)",
    )
    parser.add_argument(
        "--aa",
        choices=["0", "1"],
        default=None,
        help="Override WebGL antialiasing (0=off, 1=on)",
    )
    parser.add_argument(
        "--theme",
        choices=["golden-hour", "sunlit", "nordic"],
        default=None,
        help="Visual style pack",
    )
    parser.add_argument("--close", action="store_true", help="Return to the sensor lab")
    args = parser.parse_args()

    browser = None
    if args.host:
        tv = pychromecast.get_chromecast_from_host((args.host, 8009, None, None, args.device))
        devices = [tv]
    else:
        devices, browser = pychromecast.get_listed_chromecasts(
            friendly_names=[args.device], discovery_timeout=8,
        )
    try:
        if len(devices) != 1:
            raise SystemExit(f"Expected one Cast device named {args.device!r}, found {len(devices)}")
        tv = devices[0]
        tv.wait(10)
        preview = Preview(args.app_id, args.namespace)
        tv.register_handler(preview)
        tv.start_app(args.app_id, timeout=20)
        if args.close:
            preview.request("close")
            return
        reset_opts = {"course": args.course, "hole": args.hole, "bench": args.bench}
        if args.res is not None:
            reset_opts["res"] = args.res
        if args.no_shadows or args.shadows == "0":
            reset_opts["shadows"] = 0
        elif args.shadows in ("basic", "vsm", "soft"):
            reset_opts["shadows"] = args.shadows
        elif args.shadows == "1":
            reset_opts["shadows"] = "soft"
        if args.fps is not None:
            reset_opts["fps"] = args.fps
        if args.quality is not None:
            reset_opts["quality"] = args.quality
        if args.aa is not None:
            reset_opts["aa"] = int(args.aa)
        if args.theme is not None:
            reset_opts["theme"] = args.theme
        ready = preview.request("reset", **reset_opts)
        buf = f"{ready['bufW']}x{ready['bufH']}" if "bufW" in ready and "bufH" in ready else "tv"
        if "cssW" in ready and "cssH" in ready:
            dpr = f"@{ready['dpr']:.1f}x" if isinstance(ready.get("dpr"), (int, float)) else ""
            buf = f"{buf} [css {ready['cssW']}x{ready['cssH']}{dpr}]"
        if not ready.get("shadows", True):
            sh = "off"
        elif "shadowMode" in ready and "shadowRes" in ready:
            sh = f"{ready['shadowMode']}@{ready['shadowRes']}"
        else:
            sh = "on"
        extras = []
        if "quality" in ready:
            extras.append(f"quality={ready['quality']}")
        if "antialias" in ready:
            extras.append(f"aa={'on' if ready['antialias'] else 'off'}")
        extras.append(f"shadows={sh}")
        if "fpsCap" in ready:
            extras.append(f"cap={ready['fpsCap']}fps")
        print(
            f"{tv.name}: renderer {ready['engine']} "
            f"(Hole {ready.get('hole', args.hole)}, {buf}, {', '.join(extras)})",
            flush=True,
        )

        state = ready
        for _ in range(args.max_shots):
            club, power = choose_shot(state)
            result = preview.request("shot", {
                "club": club, "power": power, "deviationDeg": 0, "sideSpin": 0,
            })
            seconds = result["milliseconds"] / 1000
            fps = (result["frames"] - 1) / seconds if seconds else 0
            print(
                f"{club} ({int(round(power * 100))}%): {result['lie']}, "
                f"{result['distance']:.1f} m remaining, {result['strokes']} strokes, "
                f"{fps:.1f} frames/s",
                flush=True,
            )
            state = result
            if result.get("holed"):
                break
    finally:
        if browser is not None:
            browser.stop_discovery()
        for device in devices:
            device.disconnect()


if __name__ == "__main__":
    main()
