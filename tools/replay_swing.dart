// Run with dart tools/replay_swing.dart captures/swing-example-....json
import 'dart:convert';
import 'dart:io';

import '../packages/swing/lib/swing.dart';

void main(List<String> paths) {
  for (final path in paths) {
    final data = jsonDecode(File(path).readAsStringSync());
    final c = data['calibration'];
    V3 vector(List v) => V3(v[0].toDouble(), v[1].toDouble(), v[2].toDouble());
    final detector = Detector.forReplay(
      axis: vector(c['axis']),
      bias: vector(c['bias']),
      putt: c['putt'],
      left: c['left'],
      fullAngleDeg: c['referenceDeg'].toDouble(),
    );
    SwingResult? hit;
    for (final List row in data['samples']) {
      final result = detector.sample(
        row[0],
        vector(row.sublist(1, 4)),
        vector(row.sublist(4, 7)),
      );
      if (result != null) hit = result;
    }
    print(
      jsonEncode({
        'eventId': data['summary']['eventId'],
        'intendedPowerPct': data['intendedPowerPct'],
        'feltRight': data['feltRight'],
        'originalPower': data['summary']['power'],
        'replayedPower': hit?.power,
      }),
    );
  }
}
