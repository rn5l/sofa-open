import 'dart:convert';
import 'dart:io';
import 'dart:ui';

import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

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
