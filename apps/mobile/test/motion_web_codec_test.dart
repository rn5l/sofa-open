import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:sofa_open/address_pose.dart';
import 'package:sofa_open/motion_codec.dart';
import 'package:swing/swing.dart';

void main() {
  test('parseWebDeviceMotion converts deg/s to rad/s and maps W3C axes', () {
    final motion = parseWebDeviceMotion(
      us: 16667,
      ax: 0.2,
      ay: -0.4,
      az: -9.81,
      alphaDegS: 180,
      betaDegS: 90,
      gammaDegS: -45,
    );

    expect(motion, isNotNull);
    expect(motion!.us, 16667);
    expect(motion.gyro.x, closeTo(math.pi / 2, 1e-9));
    expect(motion.gyro.y, closeTo(-math.pi / 4, 1e-9));
    expect(motion.gyro.z, closeTo(math.pi, 1e-9));
    expect(motion.acceleration.x, closeTo(0.2, 1e-9));
    expect(motion.acceleration.y, closeTo(-0.4, 1e-9));
    expect(motion.acceleration.z, closeTo(-9.81, 1e-9));
  });

  test('parseWebDeviceMotion filters null, non-finite, and zero placeholders', () {
    expect(
      parseWebDeviceMotion(
        us: 1000,
        ax: null,
        ay: 0,
        az: -9.81,
        alphaDegS: 0,
        betaDegS: 0,
        gammaDegS: 0,
      ),
      isNull,
    );
    expect(
      parseWebDeviceMotion(
        us: 1000,
        ax: 0,
        ay: 0,
        az: double.nan,
        alphaDegS: 0,
        betaDegS: 0,
        gammaDegS: 0,
      ),
      isNull,
    );
    expect(
      parseWebDeviceMotion(
        us: 1000,
        ax: 0,
        ay: 0,
        az: -9.81,
        alphaDegS: double.infinity,
        betaDegS: 0,
        gammaDegS: 0,
      ),
      isNull,
    );
    expect(
      parseWebDeviceMotion(
        us: 1000,
        ax: 0,
        ay: 0,
        az: 0,
        alphaDegS: 0,
        betaDegS: 0,
        gammaDegS: 0,
      ),
      isNull,
    );
  });

  test('60 Hz iOS Safari DeviceMotion simulation produces valid swing', () {
    const dtUs = 16667;
    final detector = Detector();
    final address = AddressPose();
    var us = 0;
    SwingResult? result;

    void feed({
      required int count,
      double ax = 0,
      double ay = 0,
      double az = -9.81,
      double alpha = 0,
      double beta = 0,
      double gamma = 0,
    }) {
      for (var i = 0; i < count; i++) {
        us += dtUs;
        final sample = parseWebDeviceMotion(
          us: us,
          ax: ax,
          ay: ay,
          az: az,
          alphaDegS: alpha,
          betaDegS: beta,
          gammaDegS: gamma,
        );
        expect(sample, isNotNull);
        address.update(
          sample!.us,
          sample.gyro,
          sample.acceleration,
          detector.phase,
        );
        final hit = detector.sample(
          sample.us,
          sample.gyro,
          sample.acceleration,
        );
        if (hit != null) result = hit;
      }
    }

    // Rest calibration (~1s at 60 Hz) with iOS-style negated gravity on Z.
    feed(count: 60);
    expect(detector.phase, Phase.learn);

    // Axis learning (~0.4s twisting around X / beta).
    feed(count: 24, beta: 60);
    expect(detector.phase, Phase.ready);

    // Hold calm address pose (~0.6s).
    feed(count: 36);
    expect(address.ready, isTrue);

    // Arm swing and perform ~90° backswing at 90 deg/s (~1.0s), then downswing at -180 deg/s (~0.6s).
    detector.arm(putt: false, left: false);
    expect(detector.phase, Phase.armed);

    feed(count: 60, beta: 90);
    expect(detector.phase, Phase.backswing);

    feed(count: 36, beta: -180);
    expect(detector.phase, Phase.contact);
    expect(result, isNotNull);
    expect(result!.power, greaterThan(0.4));
    expect(result!.power, lessThan(0.9));
  });
}
