// Run with dart tools/replay_swing.dart path/to/swingclub-training.json
import 'dart:convert';
import 'dart:io';

import '../packages/swing/lib/swing.dart';

void _replayExample(Map<String, dynamic> data) {
  final c = data['calibration'] as Map<String, dynamic>;
  V3 vector(List v) => V3(
        (v[0] as num).toDouble(),
        (v[1] as num).toDouble(),
        (v[2] as num).toDouble(),
      );
  final detector = Detector.forReplay(
    axis: vector(c['axis'] as List),
    bias: vector(c['bias'] as List),
    putt: c['putt'] as bool,
    chip: (c['chip'] as bool?) ?? false,
    left: c['left'] as bool,
    fullAngleDeg: (c['referenceDeg'] as num).toDouble(),
  );
  SwingResult? hit;
  for (final row in data['samples'] as List) {
    final list = row as List;
    final result = detector.sample(
      list[0] as int,
      vector(list.sublist(1, 4)),
      vector(list.sublist(4, 7)),
    );
    if (result != null) {
      hit = result;
      break;
    }
  }
  final summary = data['summary'] as Map<String, dynamic>;
  print(
    jsonEncode({
      'eventId': summary['eventId'],
      'intendedPowerPct': data['intendedPowerPct'],
      'feltRight': data['feltRight'],
      'original': {
        'power': (summary['power'] as num).toDouble(),
        'deviationDeg': (summary['deviationDeg'] as num).toDouble(),
        'sideSpin': (summary['sideSpin'] as num).toDouble(),
        'backMs': summary['backswingMs'],
        'downMs': summary['downswingMs'],
        'backswingDeg': (summary['backswingDeg'] as num).toDouble(),
      },
      'replayed': hit == null
          ? null
          : {
              'power': hit.power,
              'deviationDeg': hit.deviationDeg,
              'sideSpin': hit.sideSpin,
              'backMs': hit.backMs,
              'downMs': hit.downMs,
              'backswingDeg': detector.backswingDeg,
            },
    }),
  );
}

void main(List<String> paths) {
  for (final path in paths) {
    final data = jsonDecode(File(path).readAsStringSync()) as Map<String, dynamic>;
    if (data.containsKey('examples')) {
      for (final example in data['examples'] as List) {
        _replayExample(example as Map<String, dynamic>);
      }
    } else {
      _replayExample(data);
    }
  }
}
