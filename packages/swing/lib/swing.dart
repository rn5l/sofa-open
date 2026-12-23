import 'dart:math' as math;

class V3 {
  const V3(this.x, this.y, this.z);
  final double x, y, z;
  static const zero = V3(0, 0, 0);
  V3 operator +(V3 v) => V3(x + v.x, y + v.y, z + v.z);
  V3 operator -(V3 v) => V3(x - v.x, y - v.y, z - v.z);
  V3 scaled(double k) => V3(x * k, y * k, z * k);
  double dot(V3 v) => x * v.x + y * v.y + z * v.z;
  double get length => math.sqrt(dot(this));
}

enum Phase { rest, learn, ready, armed, backswing, downswing, contact }

class SwingResult {
  const SwingResult(this.power, this.deviationDeg, this.backMs, this.downMs,
      {this.sideSpin = 0});
  final double power, deviationDeg, sideSpin;
  final int backMs, downMs;

  Map<String, Object> event({
    required String eventId,
    required String sessionId,
    required String turnId,
    required String playerId,
    required String club,
    required double aimDeg,
  }) =>
      {
        'version': 2,
        'eventId': eventId,
        'sessionId': sessionId,
        'turnId': turnId,
        'playerId': playerId,
        'club': club,
        'aimDeg': aimDeg,
        'deviationDeg': deviationDeg,
        'power': power,
        'sideSpin': sideSpin,
        'backswingMs': backMs,
        'downswingMs': downMs,
        'detectorVersion': '0.4.0',
      };
}

/// Sensor timestamps are monotonic microseconds. Rates use device axes and rad/s.
class Detector {
  Phase phase = Phase.rest;
  String notice = '';
  V3 _bias = V3.zero, _sum = V3.zero, _axis = V3.zero;
  int? _last, _since, _ignoreMotionUntil;
  int _count = 0, _start = 0, _turn = 0, _downswingBeginUs = 0;
  double _angle = 0, _cross = 0, _backswingAngle = 0;
  bool _putt = false, _chip = false, _left = false;
  double _rollRate = 0;
  // Normalized gameplay spin from recent downswing roll (rad/s).
  double get sideSpin {
    if (_putt) return 0;
    final amount = ((_rollRate.abs() - 0.08) / 1.6).clamp(0.0, 1.0);
    return amount * _rollRate.sign * (_left ? -1 : 1);
  }

  double rateHz = 0;
  int gapMs = 0;

  static const fullSwingDeg = 130.0;
  static const fullChipDeg = 64.0;
  static const chipScale = fullChipDeg / fullSwingDeg;
  static const fullPuttDeg = 34.0;
  double referenceDeg = fullSwingDeg;
  double get backswingDeg => _backswingAngle * 180 / math.pi;
  double get powerCeiling => (backswingDeg / referenceDeg).clamp(0.0, 1.0);
  double get deviationDeg =>
      (_cross * 180 / math.pi * (_left ? -1 : 1)).clamp(-25, 25);

  void arm(
      {required bool putt,
      required bool left,
      bool chip = false,
      double? fullAngleDeg,
      int ignoreMotionUs = 0}) {
    if (phase != Phase.ready && phase != Phase.contact) return;
    final reference = fullAngleDeg ??
        (putt ? fullPuttDeg : (chip ? fullChipDeg : fullSwingDeg));
    if (!reference.isFinite || reference <= 0)
      throw ArgumentError.value(reference);
    referenceDeg = reference;
    _putt = putt;
    _chip = !putt && chip;
    _left = left;
    _angle = _cross = _backswingAngle = _rollRate = 0;
    notice = '';
    _ignoreMotionUntil = (_last ?? 0) + ignoreMotionUs;
    phase = Phase.armed;
  }

  Map<String, Object> get calibration => {
        'axis': [_axis.x, _axis.y, _axis.z],
        'bias': [_bias.x, _bias.y, _bias.z],
        'putt': _putt,
        'left': _left,
        'referenceDeg': referenceDeg,
      };
  Detector();

  /// Reuses a learned device axis and bias without arming a swing.
  Detector.calibrated({required V3 axis, required V3 bias}) {
    if (!axis.length.isFinite || axis.length < 0.9 ||
        !bias.length.isFinite || bias.length > 1) {
      throw ArgumentError('Invalid swing calibration');
    }
    _axis = axis.scaled(1 / axis.length);
    _bias = bias;
    phase = Phase.ready;
  }

  Detector.forReplay(
      {required V3 axis,
      required V3 bias,
      required bool putt,
      required bool left,
      required double fullAngleDeg}) {
    _axis = axis;
    _bias = bias;
    _last = 0;
    phase = Phase.ready;
    arm(putt: putt, left: left, fullAngleDeg: fullAngleDeg);
  }

  void cancel() {
    if (phase.index >= Phase.armed.index) phase = Phase.ready;
    notice = 'Versuch beendet';
  }

  SwingResult? sample(int us, V3 gyro, V3 acceleration) {
    final delta = us - (_last ?? us);
    if (_last != null && delta <= 0) return null;
    _last = us;
    if (delta > 120000 ||
        !gyro.length.isFinite ||
        !acceleration.length.isFinite ||
        gyro.length > 32) {
      cancel();
      _since = null;
      _count = 0;
      _sum = V3.zero;
      rateHz = 0;
      gapMs = delta ~/ 1000;
      notice = 'Messung unterbrochen';
      return null;
    }
    final dt = delta / 1e6;
    if (dt > 0) rateHz = rateHz == 0 ? 1 / dt : 0.95 * rateHz + 0.05 / dt;
    if (phase == Phase.rest) {
      if (gyro.length > 0.12 || (acceleration.length - 9.81).abs() > 1.0) {
        _since = null;
        _count = 0;
        _sum = V3.zero;
        return null;
      }
      _since ??= us;
      _sum = _sum + gyro;
      _count++;
      if (us - _since! >= 800000 && _count >= 16) {
        _bias = _sum.scaled(1 / _count);
        _sum = V3.zero;
        _since = null;
        phase = Phase.learn;
      }
      return null;
    }
    final w = gyro - _bias;
    if (phase == Phase.learn) {
      if (w.length < 0.3) {
        _sum = V3.zero;
        return null;
      }
      _sum = _sum + w.scaled(dt);
      if (_sum.length >= 0.22) {
        _axis = _sum.scaled(1 / _sum.length);
        phase = Phase.ready;
      }
      return null;
    }
    final along = w.dot(_axis);
    final threshold = _putt ? 0.22 : (_chip ? 0.42 : 0.72);
    if (phase == Phase.armed && us < (_ignoreMotionUntil ?? 0)) return null;
    if (phase == Phase.armed && along > threshold) {
      phase = Phase.backswing;
      _start = us;
    }
    if (phase != Phase.backswing && phase != Phase.downswing) return null;
    _angle += along * dt;
    // Relative twist about the device's longitudinal axis, excluding swing motion.
    final roll = w.y - along * _axis.y;
    _cross += roll * dt;
    if (us - _start > 3000000) {
      cancel();
      notice = 'Zeitfenster abgelaufen';
      return null;
    }
    if (phase == Phase.backswing) {
      _backswingAngle = math.max(_backswingAngle, _angle);
    }
    if (phase == Phase.backswing && along < -threshold) {
      if (_backswingAngle < (_putt ? 0.045 : (_chip ? 0.09 : 0.15)) ||
          us - _start < 60000) {
        cancel();
        notice = 'Ausholen zu kurz';
        return null;
      }
      phase = Phase.downswing;
      _turn = us;
      _downswingBeginUs = us - delta;
    }
    if (phase == Phase.downswing) {
      _rollRate += (roll - _rollRate) * (1 - math.exp(-dt / 0.065));
      if (_angle <= 0.02 && along < -threshold && us > _turn) {
        phase = Phase.contact;
        // Include the first reversal sample; discount travel past contact.
        final elapsed = (us - _downswingBeginUs) / 1e6;
        final overshootTime = math.max(0.0, 0.02 - _angle) / -along;
        final travel = _backswingAngle - 0.02;
        final meanRate = travel / math.max(0.001, elapsed - overshootTime);
        final refRate = _putt ? 1.5 : (_chip ? 3.0 : 4.5);
        final tempoRatio = meanRate / refRate;
        // Backswing primarily determines power; normal downswing tempos keep 100%.
        // Only very slow or very fast downswings gently adjust distance.
        final double tempoFactor;
        if (tempoRatio < 0.55) {
          tempoFactor = 0.78 + 0.22 * (tempoRatio / 0.55).clamp(0.0, 1.0);
        } else if (tempoRatio > 1.65) {
          tempoFactor = 1.0 + ((tempoRatio - 1.65) / 1.0).clamp(0.0, 1.0) * 0.10;
        } else {
          tempoFactor = 1.0;
        }
        return SwingResult((powerCeiling * tempoFactor).clamp(0.01, 1.0), deviationDeg,
            (_turn - _start) ~/ 1000, math.max(1, (us - _turn) ~/ 1000),
            sideSpin: sideSpin);
      }
    }
    return null;
  }
}
