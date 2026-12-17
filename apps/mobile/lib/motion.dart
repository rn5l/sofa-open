import 'dart:async';

import 'package:sensors_plus/sensors_plus.dart';
import 'package:swing/swing.dart';

typedef Motion = ({int us, V3 gyro, V3 acceleration});

Stream<Motion> deviceMotion() {
  const period = Duration(milliseconds: 10);
  late final StreamController<Motion> samples;
  StreamSubscription<AccelerometerEvent>? accelerometer;
  StreamSubscription<GyroscopeEvent>? gyroscope;
  AccelerometerEvent? latest;
  samples = StreamController(
    onListen: () {
      accelerometer = accelerometerEventStream(samplingPeriod: period)
          .listen((a) => latest = a, onError: samples.addError);
      gyroscope = gyroscopeEventStream(samplingPeriod: period).listen((g) {
        final a = latest;
        if (a == null ||
            g.timestamp.difference(a.timestamp).abs().inMilliseconds > 100) {
          return;
        }
        samples.add((
          us: g.timestamp.microsecondsSinceEpoch,
          gyro: V3(g.x, g.y, g.z),
          acceleration: V3(a.x, a.y, a.z),
        ));
      }, onError: samples.addError);
    },
    onCancel: () async {
      await Future.wait([
        if (accelerometer != null) accelerometer!.cancel(),
        if (gyroscope != null) gyroscope!.cancel(),
      ]);
    },
  );
  return samples.stream.timeout(const Duration(seconds: 2));
}
