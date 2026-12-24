import 'dart:convert';
import 'dart:io';

bool get platformIsAndroid => Platform.isAndroid;

Future<String> platformHttpGet(Uri uri) async {
  final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
  try {
    final request = await client
        .getUrl(uri)
        .timeout(const Duration(seconds: 10));
    request.followRedirects = true;
    request.headers.set(HttpHeaders.acceptHeader, 'application/json');
    final response = await request.close().timeout(
      const Duration(seconds: 10),
    );
    if (response.statusCode == HttpStatus.notFound) {
      throw const HttpException(
        'Noch kein Android-Release auf GitHub veröffentlicht.',
      );
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw HttpException(
        'Update-Prüfung fehlgeschlagen (HTTP ${response.statusCode}).',
      );
    }
    return await response.transform(utf8.decoder).join();
  } finally {
    client.close(force: true);
  }
}
