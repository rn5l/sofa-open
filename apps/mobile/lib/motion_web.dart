import 'dart:async';
import 'dart:js_interop';

import 'package:web/web.dart' as web;

import 'motion_codec.dart';

Stream<Motion> deviceMotion() {
  late final StreamController<Motion> samples;
  final stopwatch = Stopwatch();
  JSFunction? listener;
  int? lastUs;
  samples = StreamController(
    onListen: () {
      stopwatch.start();
      listener = ((web.Event raw) {
        final event = raw as web.DeviceMotionEvent;
        final acc = event.accelerationIncludingGravity;
        final rot = event.rotationRate;
        final us = stopwatch.elapsedMicroseconds;
        if (lastUs != null && us <= lastUs!) return;
        final motion = parseWebDeviceMotion(
          us: us,
          ax: acc?.x,
          ay: acc?.y,
          az: acc?.z,
          alphaDegS: rot?.alpha,
          betaDegS: rot?.beta,
          gammaDegS: rot?.gamma,
        );
        if (motion != null) {
          lastUs = us;
          samples.add(motion);
        }
      }).toJS;
      web.window.addEventListener('devicemotion', listener);
    },
    onCancel: () {
      if (listener != null) {
        web.window.removeEventListener('devicemotion', listener);
        listener = null;
      }
      stopwatch.stop();
    },
  );
  return samples.stream.timeout(const Duration(seconds: 3));
}
