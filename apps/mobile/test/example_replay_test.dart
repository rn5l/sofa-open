import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:swing/swing.dart';
import 'package:sofa_open/examples.dart';

void main() {
  test(
    'Gespeicherte Messreihe reproduziert die Wertung einschließlich Spin',
    () {
      final live = Detector();
      var us = 41000000;
      const gravity = V3(0, 0, 9.81);
      const bias = V3(0.01, -0.01, 0);
      void setup(int count, V3 w) {
        for (var i = 0; i < count; i++) {
          live.sample(us += 10000, w + bias, gravity);
        }
      }

      setup(100, V3.zero);
      setup(30, const V3(1, 0, 0));
      live.arm(putt: false, left: true, fullAngleDeg: 75);
      final trace = SwingTrace(live.calibration, us);
      SwingResult? original;
      for (var i = 0; i < 100 && original == null; i++) {
        final gyro = (i < 40 ? const V3(1, 0, 0) : const V3(-2, 1.3, 0)) + bias;
        us += i.isEven ? 8000 : 12000;
        original = live.sample(us, gyro, gravity);
        trace.add((us: us, gyro: gyro, acceleration: gravity));
      }
      expect(original, isNotNull);
      final data = jsonDecode(
        jsonEncode(
          trace.example(
            {'power': original!.power},
            50,
            false,
            rating: SwingRating.misread,
          ),
        ),
      );
      expect(data['feltRight'], false);
      expect(data['rating'], 'misread');
      expect(data['intendedPowerPct'], 50);
      final c = data['calibration'];
      V3 vec(List a) => V3(a[0], a[1], a[2]);
      final replay = Detector.forReplay(
        axis: vec(c['axis']),
        bias: vec(c['bias']),
        putt: c['putt'],
        left: c['left'],
        fullAngleDeg: c['referenceDeg'],
      );
      SwingResult? result;
      for (final List row in data['samples']) {
        result = replay.sample(
          row[0],
          vec(row.sublist(1, 4)),
          vec(row.sublist(4, 7)),
        );
      }
      expect(result!.power, original.power);
      expect(result.deviationDeg, original.deviationDeg);
      expect(result.sideSpin, original.sideSpin);
      expect(result.backMs, original.backMs);
      expect(result.downMs, original.downMs);
    },
  );
}
