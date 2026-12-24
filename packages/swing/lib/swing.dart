import 'dart:math' as math;

class V3 {
  const V3(this.x, this.y, this.z);
  final double x, y, z;
  static const zero = V3(0, 0, 0);
  V3 operator +(V3 v) => V3(x + v.x, y + v.y, z + v.z);
  V3 operator -(V3 v) => V3(x - v.x, y - v.y, z - v.z);
  V3 scaled(double k) => V3(x * k, y * k, z * k);
  double dot(V3 v) => x * v.x + y * v.y + z * v.z;
  V3 cross(V3 v) => V3(
        y * v.z - z * v.y,
        z * v.x - x * v.z,
        x * v.y - y * v.x,
      );
  double get length => math.sqrt(dot(this));
}

class _Quat {
  const _Quat(this.w, this.x, this.y, this.z);
  final double w, x, y, z;
  static const identity = _Quat(1, 0, 0, 0);

  _Quat operator *(_Quat o) => _Quat(
        w * o.w - x * o.x - y * o.y - z * o.z,
        w * o.x + x * o.w + y * o.z - z * o.y,
        w * o.y - x * o.z + y * o.w + z * o.x,
        w * o.z + x * o.y - y * o.x + z * o.w,
      );

  _Quat normalized() {
    final n = math.sqrt(w * w + x * x + y * y + z * z);
    if (!n.isFinite || n < 1e-12) return identity;
    final inv = 1 / n;
    return _Quat(w * inv, x * inv, y * inv, z * inv);
  }

  V3 rotate(V3 v) {
    final u = V3(x, y, z);
    final t = u.cross(v).scaled(2);
    return v + t.scaled(w) + u.cross(t);
  }

  static _Quat fromOmegaDt(V3 omega, double dt) {
    final speed = omega.length;
    final angle = speed * dt;
    if (!angle.isFinite || angle < 1e-12) return identity;
    final half = angle * 0.5;
    final s = math.sin(half) / speed;
    return _Quat(math.cos(half), omega.x * s, omega.y * s, omega.z * s);
  }
}

/// Streaming 3x3 symmetric covariance accumulator with Jacobi dominant eigenvector.
class _Cov3 {
  double xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;

  double get trace => xx + yy + zz;

  void reset() {
    xx = xy = xz = yy = yz = zz = 0;
  }

  void copyFrom(_Cov3 o) {
    xx = o.xx;
    xy = o.xy;
    xz = o.xz;
    yy = o.yy;
    yz = o.yz;
    zz = o.zz;
  }

  void add(V3 v, double w) {
    xx += v.x * v.x * w;
    xy += v.x * v.y * w;
    xz += v.x * v.z * w;
    yy += v.y * v.y * w;
    yz += v.y * v.z * w;
    zz += v.z * v.z * w;
  }

  V3 principalAxis() {
    final a = [
      [xx, xy, xz],
      [xy, yy, yz],
      [xz, yz, zz],
    ];
    final v = [
      [1.0, 0.0, 0.0],
      [0.0, 1.0, 0.0],
      [0.0, 0.0, 1.0],
    ];
    for (var iter = 0; iter < 12; iter++) {
      // Pick largest off-diagonal entry.
      var p = 0, q = 1;
      var maxVal = a[0][1].abs();
      if (a[0][2].abs() > maxVal) {
        p = 0;
        q = 2;
        maxVal = a[0][2].abs();
      }
      if (a[1][2].abs() > maxVal) {
        p = 1;
        q = 2;
        maxVal = a[1][2].abs();
      }
      if (maxVal < 1e-12) break;
      final diff = a[q][q] - a[p][p];
      final double t;
      if (diff.abs() < 1e-12) {
        t = a[p][q] >= 0 ? 1.0 : -1.0;
      } else {
        final phi = diff / (2 * a[p][q]);
        t = (phi >= 0 ? 1.0 : -1.0) /
            (phi.abs() + math.sqrt(phi * phi + 1.0));
      }
      final c = 1.0 / math.sqrt(1.0 + t * t);
      final s = t * c;
      final app = a[p][p];
      final aqq = a[q][q];
      final apq = a[p][q];
      a[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq;
      a[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq;
      a[p][q] = a[q][p] = 0.0;
      for (var k = 0; k < 3; k++) {
        if (k != p && k != q) {
          final akp = a[k][p];
          final akq = a[k][q];
          a[k][p] = a[p][k] = c * akp - s * akq;
          a[k][q] = a[q][k] = s * akp + c * akq;
        }
        final vkp = v[k][p];
        final vkq = v[k][q];
        v[k][p] = c * vkp - s * vkq;
        v[k][q] = s * vkp + c * vkq;
      }
    }
    var best = 0;
    if (a[1][1] > a[best][best]) best = 1;
    if (a[2][2] > a[best][best]) best = 2;
    final axis = V3(v[0][best], v[1][best], v[2][best]);
    final len = axis.length;
    return len > 1e-12 ? axis.scaled(1 / len) : const V3(1, 0, 0);
  }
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
        'detectorVersion': '0.5.2',
      };
}

/// Sensor timestamps are monotonic microseconds. Rates use device axes and rad/s.
class Detector {
  Phase phase = Phase.rest;
  String notice = '';
  V3 _bias = V3.zero, _sum = V3.zero, _axis = V3.zero, _shaft = const V3(0, 1, 0);
  V3? _prevW;
  _Quat _q = _Quat.identity;
  final _Cov3 _dsCov = _Cov3(), _bottomDsCov = _Cov3();
  V3 _dsSum = V3.zero, _bottomDsSum = V3.zero;
  int? _last, _since, _ignoreMotionUntil;
  int _count = 0, _start = 0, _turn = 0, _downswingBeginUs = 0, _bottomUs = 0;
  double _angle = 0, _cross = 0, _backswingAngle = 0;
  double _peakShaftAngle = 0, _minDownShaftAngle = double.infinity;
  double _rrNum = 0, _rrDen = 0, _bottomRrNum = 0, _bottomRrDen = 0;
  double _fullDeviationDeg = 0, _fullSideSpin = 0;
  bool _putt = false, _chip = false, _left = false;

  bool get _isPendulum => _putt || _chip;

  // Normalized gameplay spin (-1..1).
  // Putt and chip use a straight pendulum model without side spin.
  double get sideSpin => _isPendulum ? 0 : _fullSideSpin;

  double rateHz = 0;
  int gapMs = 0;

  static const fullSwingDeg = 130.0;
  static const fullChipDeg = 64.0;
  static const chipScale = fullChipDeg / fullSwingDeg;
  static const fullPuttDeg = 34.0;
  static const _fullDeviationDeadzoneDeg = 3.0;
  static const _fullDeviationGain = 1.05;
  static const _fullSpinDeadzoneRatio = 0.065;
  static const _fullSpinRangeRatio = 0.25;
  double referenceDeg = fullSwingDeg;

  double get backswingDeg =>
      (_isPendulum ? _backswingAngle : _peakShaftAngle) * 180 / math.pi;

  double get powerCeiling => (backswingDeg / referenceDeg).clamp(0.0, 1.0);

  double get deviationDeg => _isPendulum
      ? (_cross * 180 / math.pi * (_left ? -1 : 1)).clamp(-25.0, 25.0)
      : _fullDeviationDeg;

  static V3 _pickShaft(V3 axis) {
    if (axis.y.abs() < 0.75) return const V3(0, 1, 0);
    final perp = const V3(1, 0, 0) - axis.scaled(axis.x);
    final len = perp.length;
    return len > 1e-6 ? perp.scaled(1 / len) : const V3(0, 0, 1);
  }

  static double _signedAngleDeg(V3 from, V3 to, V3 normal) {
    final up = from - normal.scaled(from.dot(normal));
    final vp = to - normal.scaled(to.dot(normal));
    final nu = up.length;
    final nv = vp.length;
    if (nu < 1e-6 || nv < 1e-6) return 0;
    final u = up.scaled(1 / nu);
    final v = vp.scaled(1 / nv);
    return math.atan2(u.cross(v).dot(normal), u.dot(v)) * 180 / math.pi;
  }

  static double _deadzone(double value, double deadzone, double maxAbs) {
    final abs = value.abs();
    if (abs <= deadzone) return 0;
    final out = (abs - deadzone) * (value >= 0 ? 1.0 : -1.0);
    return out.clamp(-maxAbs, maxAbs);
  }

  void arm(
      {required bool putt,
      required bool left,
      bool chip = false,
      double? fullAngleDeg,
      int ignoreMotionUs = 0}) {
    if (phase != Phase.ready && phase != Phase.contact) return;
    final reference = fullAngleDeg ??
        (putt ? fullPuttDeg : (chip ? fullChipDeg : fullSwingDeg));
    if (!reference.isFinite || reference <= 0) {
      throw ArgumentError.value(reference);
    }
    referenceDeg = reference;
    _putt = putt;
    _chip = !putt && chip;
    _left = left;
    _shaft = _pickShaft(_axis);
    _q = _Quat.identity;
    _prevW = null;
    _dsCov.reset();
    _bottomDsCov.reset();
    _dsSum = _bottomDsSum = V3.zero;
    _angle = _cross = _backswingAngle = 0;
    _peakShaftAngle = 0;
    _minDownShaftAngle = double.infinity;
    _rrNum = _rrDen = _bottomRrNum = _bottomRrDen = 0;
    _bottomUs = 0;
    _fullDeviationDeg = _fullSideSpin = 0;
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
    if (!axis.length.isFinite ||
        axis.length < 0.9 ||
        !bias.length.isFinite ||
        bias.length > 1) {
      throw ArgumentError('Invalid swing calibration');
    }
    _axis = axis.scaled(1 / axis.length);
    _bias = bias;
    _shaft = _pickShaft(_axis);
    phase = Phase.ready;
  }

  Detector.forReplay(
      {required V3 axis,
      required V3 bias,
      required bool putt,
      bool chip = false,
      required bool left,
      required double fullAngleDeg}) {
    _axis = axis.scaled(1 / axis.length);
    _bias = bias;
    _last = 0;
    phase = Phase.ready;
    arm(putt: putt, chip: chip, left: left, fullAngleDeg: fullAngleDeg);
  }

  void cancel() {
    if (phase.index >= Phase.armed.index) phase = Phase.ready;
    notice = 'Versuch beendet';
  }

  double _tempoFactor(double meanRate) {
    final refRate = _putt ? 1.5 : (_chip ? 3.0 : 4.5);
    final tempoRatio = meanRate / refRate;
    // Backswing primarily determines power; normal downswing tempos keep 100%.
    // Only very slow or very fast downswings gently adjust distance.
    if (tempoRatio < 0.55) {
      return 0.78 + 0.22 * (tempoRatio / 0.55).clamp(0.0, 1.0);
    } else if (tempoRatio > 1.65) {
      return 1.0 + ((tempoRatio - 1.65) / 1.0).clamp(0.0, 1.0) * 0.10;
    }
    return 1.0;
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
        _shaft = _pickShaft(_axis);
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
      _prevW = w;
    }
    if (phase != Phase.backswing && phase != Phase.downswing) return null;
    _angle += along * dt;
    if (us - _start > 3000000) {
      cancel();
      notice = 'Zeitfenster abgelaufen';
      return null;
    }

    if (_isPendulum) {
      // Relative twist about the device's longitudinal axis for pendulum putt/chip.
      final roll = w.y - along * _axis.y;
      _cross += roll * dt;
      if (phase == Phase.backswing) {
        _backswingAngle = math.max(_backswingAngle, _angle);
      }
      if (phase == Phase.backswing && along < -threshold) {
        if (_backswingAngle < (_putt ? 0.045 : 0.09) || us - _start < 60000) {
          cancel();
          notice = 'Ausholen zu kurz';
          return null;
        }
        phase = Phase.downswing;
        _turn = us;
        _downswingBeginUs = us - delta;
      }
      if (phase == Phase.downswing &&
          _angle <= 0.02 &&
          along < -threshold &&
          us > _turn) {
        phase = Phase.contact;
        final elapsed = (us - _downswingBeginUs) / 1e6;
        final overshootTime = math.max(0.0, 0.02 - _angle) / -along;
        final travel = _backswingAngle - 0.02;
        final meanRate = travel / math.max(0.001, elapsed - overshootTime);
        return SwingResult(
          (powerCeiling * _tempoFactor(meanRate)).clamp(0.01, 1.0),
          deviationDeg,
          (_turn - _start) ~/ 1000,
          math.max(1, (us - _turn) ~/ 1000),
          sideSpin: 0,
        );
      }
      return null;
    }

    // Full swing: 3D quaternion tracking to avoid premature/late follow-through contact
    // and separate natural forearm/wrist release from true swing plane and path.
    final prevW = _prevW;
    final wm = prevW == null ? w : (prevW + w).scaled(0.5);
    _prevW = w;
    _q = (_q * _Quat.fromOmegaDt(wm, dt)).normalized();
    final wWorld = _q.rotate(w);
    final shaftNow = _q.rotate(_shaft);
    final shaftAngle = math.acos(shaftNow.dot(_shaft).clamp(-1.0, 1.0));

    if (phase == Phase.backswing) {
      _backswingAngle = math.max(_backswingAngle, _angle);
      _peakShaftAngle = math.max(_peakShaftAngle, shaftAngle);
      if (along < -threshold) {
        if (math.max(_backswingAngle, _peakShaftAngle) < 0.15 ||
            us - _start < 60000) {
          cancel();
          notice = 'Ausholen zu kurz';
          return null;
        }
        phase = Phase.downswing;
        _turn = us;
        _downswingBeginUs = us - delta;
        _minDownShaftAngle = shaftAngle;
        _rrNum = _rrDen = _bottomRrNum = _bottomRrDen = 0;
        _bottomUs = us;
        _bottomDsCov.reset();
        _bottomDsSum = V3.zero;
      }
      return null;
    }

    // Phase.downswing (full swing)
    _dsCov.add(wWorld, dt);
    _dsSum = _dsSum + wWorld.scaled(dt);
    // Speed-normalized shaft twist ratio: twisting phone right (+w·shaft) -> slice (+),
    // twisting left (-w·shaft) -> hook (-). Ramps weight from 0.4 at top to 1.6 near impact
    // so early open drop and late release balance out around neutral.
    final wMag = w.length;
    final progress =
        (1.0 - shaftAngle / math.max(0.01, _peakShaftAngle)).clamp(0.0, 1.0);
    final rrWeight = dt * (0.4 + 1.2 * progress) * (wMag / 4.0).clamp(0.0, 1.0);
    _rrNum += (w.dot(_shaft) / math.max(2.5, wMag)) * rrWeight;
    _rrDen += rrWeight;
    if (shaftAngle <= _minDownShaftAngle) {
      _minDownShaftAngle = shaftAngle;
      _bottomUs = us;
      _bottomDsCov.copyFrom(_dsCov);
      _bottomDsSum = _dsSum;
      _bottomRrNum = _rrNum;
      _bottomRrDen = _rrDen;
    }

    final nearBottom =
        _minDownShaftAngle <= math.min(0.45, _peakShaftAngle * 0.35);
    final passedBottom = nearBottom && shaftAngle > _minDownShaftAngle + 0.015;
    final fallback = _angle <= 0.02 && along < -threshold;
    if ((passedBottom || fallback) && us > _turn) {
      phase = Phase.contact;
      final dsCov = _bottomDsCov.trace > 1e-6 ? _bottomDsCov : _dsCov;
      final dsSum = _bottomDsSum.length > 1e-6 ? _bottomDsSum : _dsSum;
      var dsAx = dsCov.trace > 1e-6 ? dsCov.principalAxis() : _axis.scaled(-1);
      if (dsAx.dot(dsSum.scaled(-1)) < 0) dsAx = dsAx.scaled(-1);

      final sign = _left ? -1.0 : 1.0;
      final devRaw = _signedAngleDeg(_axis, dsAx, _shaft) * sign;
      _fullDeviationDeg = _deadzone(devRaw, _fullDeviationDeadzoneDeg, 25.0) *
          _fullDeviationGain;
      _fullDeviationDeg = _fullDeviationDeg.clamp(-25.0, 25.0);

      final rrDen = _bottomRrDen > 1e-6 ? _bottomRrDen : _rrDen;
      final rrNum = _bottomRrDen > 1e-6 ? _bottomRrNum : _rrNum;
      final rrRatio = (rrDen > 1e-6 ? rrNum / rrDen : 0.0) * sign;
      final rrAbs = rrRatio.abs();
      _fullSideSpin = rrAbs <= _fullSpinDeadzoneRatio
          ? 0.0
          : ((rrAbs - _fullSpinDeadzoneRatio) / _fullSpinRangeRatio)
                  .clamp(0.0, 1.0) *
              (rrRatio >= 0 ? 1.0 : -1.0);

      final int contactUs;
      final double meanRate;
      if (passedBottom) {
        contactUs = _bottomUs > _turn ? _bottomUs : us;
        final elapsed = (contactUs - _downswingBeginUs) / 1e6;
        final travel = math.max(0.01, _peakShaftAngle - _minDownShaftAngle);
        meanRate = travel / math.max(0.001, elapsed);
      } else {
        contactUs = us;
        final elapsed = (us - _downswingBeginUs) / 1e6;
        final overshootTime = math.max(0.0, 0.02 - _angle) / -along;
        final travel = math.max(0.01, _peakShaftAngle - 0.02);
        meanRate = travel / math.max(0.001, elapsed - overshootTime);
      }
      return SwingResult(
        (powerCeiling * _tempoFactor(meanRate)).clamp(0.01, 1.0),
        _fullDeviationDeg,
        (_turn - _start) ~/ 1000,
        math.max(1, (contactUs - _turn) ~/ 1000),
        sideSpin: _fullSideSpin,
      );
    }
    return null;
  }
}
