import 'dart:math' as math;

import 'package:swing/swing.dart';

typedef Motion = ({int us, V3 gyro, V3 acceleration});

const double webDegToRad = math.pi / 180.0;

/// Converts a W3C `DeviceMotionEvent` sample (`deg/s`, `m/s²`) into [Motion]
/// (`rad/s`, `m/s²`). Returns `null` for incomplete, non-finite, or all-zero
/// placeholder events.
Motion? parseWebDeviceMotion({
  required int us,
  required double? ax,
  required double? ay,
  required double? az,
  required double? alphaDegS,
  required double? betaDegS,
  required double? gammaDegS,
}) {
  if (ax == null ||
      ay == null ||
      az == null ||
      alphaDegS == null ||
      betaDegS == null ||
      gammaDegS == null) {
    return null;
  }
  if (!ax.isFinite ||
      !ay.isFinite ||
      !az.isFinite ||
      !alphaDegS.isFinite ||
      !betaDegS.isFinite ||
      !gammaDegS.isFinite) {
    return null;
  }
  final acc = V3(ax, ay, az);
  if (acc.length < 0.5) return null;
  return (
    us: us,
    gyro: V3(
      betaDegS * webDegToRad,
      gammaDegS * webDegToRad,
      alphaDegS * webDegToRad,
    ),
    acceleration: acc,
  );
}
