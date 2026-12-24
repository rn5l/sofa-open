import 'motion.dart';

export 'examples_io.dart' if (dart.library.js_interop) 'examples_web.dart';

enum SwingRating {
  matches('Guter Schwung · Anzeige passt'),
  misread('Guter Schwung · Anzeige weicht ab'),
  poorSwing('Eigener Schwung misslungen');

  const SwingRating(this.label);
  final String label;
}

class SwingTrace {
  final rows = <List<num>>[];
  final Map<String, Object> calibration;
  final int startUs;
  SwingTrace(this.calibration, this.startUs);

  void add(Motion m) {
    rows.add([
      m.us - startUs,
      m.gyro.x,
      m.gyro.y,
      m.gyro.z,
      m.acceleration.x,
      m.acceleration.y,
      m.acceleration.z,
    ]);
  }

  Map<String, Object> example(
    Map<String, dynamic> summary,
    int intended,
    bool good, {
    SwingRating? rating,
  }) => {
    'format': 1,
    'summary': summary,
    'calibration': calibration,
    'intendedPowerPct': intended,
    'feltRight': good,
    if (rating != null) 'rating': rating.name,
    'columns': ['us', 'gxRadS', 'gyRadS', 'gzRadS', 'axMS2', 'ayMS2', 'azMS2'],
    'samples': rows,
  };
}
