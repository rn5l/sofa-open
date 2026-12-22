import 'package:swing/swing.dart';

/// Uses gravity to compare tilt with the still pose used during calibration.
class AddressPose {
  AddressPose({V3? baseline}) : _gravity = baseline;

  V3? _gravity;
  V3? get baseline => _gravity;
  int? _stableSince, _outsideSince, _lastUs;
  bool ready = false;

  void update(int us, V3 gyro, V3 gravity, Phase phase) {
    final previousUs = _lastUs;
    _lastUs = us;
    final magnitude = gravity.length;
    final speed = gyro.length;
    final gap = previousUs != null && us - previousUs > 120000;
    final eligible = phase == Phase.ready || phase == Phase.contact;
    if (gap || !eligible || !magnitude.isFinite || !speed.isFinite) {
      _stableSince = _outsideSince = null;
      ready = false;
      if (phase == Phase.rest &&
          speed < 0.25 &&
          (magnitude - 9.81).abs() < 0.8) {
        _gravity = gravity;
      }
      return;
    }
    final baseline = _gravity;
    if (baseline == null) return;
    final tiltCos = gravity.dot(baseline) / (magnitude * baseline.length);
    final accelerationError = (magnitude - 9.81).abs();
    if (ready) {
      // Keep the button enabled through short disturbances such as a thumb tap.
      if (tiltCos >= 0.90 && accelerationError <= 2.5) {
        _outsideSince = null;
      } else {
        _outsideSince ??= us;
        if (us - _outsideSince! >= 350000) {
          ready = false;
          _stableSince = _outsideSince = null;
        }
      }
      return;
    }
    // Require a brief calm hold at the calibrated start pose before enabling swings.
    if (tiltCos < 0.96 ||
        accelerationError > 1.0 ||
        speed > 0.35 ||
        magnitude == 0) {
      _stableSince = null;
      return;
    }
    _stableSince ??= us;
    ready = us - _stableSince! >= 450000;
  }
}
