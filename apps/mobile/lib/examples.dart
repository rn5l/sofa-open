import 'dart:convert';
import 'dart:io';
import 'dart:ui';

import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import 'motion.dart';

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

Future<Directory> exampleFolder() async {
  final root = await getApplicationDocumentsDirectory();
  return Directory('${root.path}/swing-examples').create(recursive: true);
}

Future<void> saveExample(Map<String, Object> example, String eventId) async {
  final dir = await exampleFolder();
  final file = File('${dir.path}/swing-example-$eventId.json');
  final tmp = File('${file.path}.tmp');
  await tmp.writeAsString(jsonEncode(example), flush: true);
  await tmp.rename(file.path);
}

Future<void> shareExamples(
  List<Map<String, dynamic>> summaries,
  Rect anchor,
) async {
  final dir = await exampleFolder();
  final examples = <dynamic>[];
  await for (final f in dir.list()) {
    if (f is File && f.path.endsWith('.json')) {
      examples.add(jsonDecode(await f.readAsString()));
    }
  }
  final bytes = utf8.encode(
    jsonEncode({'format': 1, 'summaries': summaries, 'examples': examples}),
  );
  await SharePlus.instance.share(
    ShareParams(
      files: [XFile.fromData(bytes, mimeType: 'application/json')],
      fileNameOverrides: ['swingclub-training.json'],
      sharePositionOrigin: anchor,
    ),
  );
}
