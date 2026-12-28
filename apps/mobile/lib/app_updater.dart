import 'dart:convert';

import 'package:flutter/services.dart';

import 'app_updater_io.dart'
    if (dart.library.js_interop) 'app_updater_web.dart';

const defaultAndroidUpdateUrl = String.fromEnvironment(
  'ANDROID_UPDATE_URL',
  defaultValue:
      'https://github.com/rn5l/sofa-open/releases/latest/download/android-latest.json',
);
const compiledBuildName = String.fromEnvironment(
  'APP_BUILD_NAME',
  defaultValue: '0.1.0',
);
const compiledBuildNumber = int.fromEnvironment(
  'APP_BUILD_NUMBER',
  defaultValue: 1,
);

const _updaterChannel = MethodChannel('us.ludewig.sofaopen/updater');

class InstalledAppVersion {
  const InstalledAppVersion({
    required this.versionName,
    required this.buildNumber,
  });

  final String versionName;
  final int buildNumber;
}

class AppReleaseInfo {
  const AppReleaseInfo({
    required this.buildName,
    required this.buildNumber,
    required this.tag,
    required this.apkUrl,
    this.publishedAt,
  });

  factory AppReleaseInfo.fromJson(Map<String, dynamic> json) {
    final buildName = (json['buildName'] as String? ?? '').trim();
    final rawBuildNumber = json['buildNumber'];
    final buildNumber = rawBuildNumber is int
        ? rawBuildNumber
        : int.tryParse('$rawBuildNumber') ?? 0;
    final tag = (json['tag'] as String? ?? '').trim();
    final apkUrl = (json['apkUrl'] as String? ?? '').trim();
    final publishedAt = (json['publishedAt'] as String?)?.trim();
    if (buildName.isEmpty || buildNumber <= 0 || !apkUrl.startsWith('https://')) {
      throw const FormatException(
        'Ungültige Update-Metadaten vom Release-Server.',
      );
    }
    return AppReleaseInfo(
      buildName: buildName,
      buildNumber: buildNumber,
      tag: tag,
      apkUrl: apkUrl,
      publishedAt: publishedAt?.isEmpty == true ? null : publishedAt,
    );
  }

  final String buildName;
  final int buildNumber;
  final String tag;
  final String apkUrl;
  final String? publishedAt;
}

class UpdateCheckResult {
  const UpdateCheckResult({required this.installed, required this.latest});

  final InstalledAppVersion installed;
  final AppReleaseInfo latest;

  bool get hasUpdate => latest.buildNumber > installed.buildNumber;
}

enum UpdateInstallStatus { started, needsPermission, failed }

class AppUpdater {
  const AppUpdater({
    this.isAndroidOverride,
    this.readInstalledVersion,
    this.fetchText,
    this.launchUrl,
    this.installApk,
    this.metadataUrl = defaultAndroidUpdateUrl,
  });

  final bool? isAndroidOverride;
  final Future<InstalledAppVersion> Function()? readInstalledVersion;
  final Future<String> Function(Uri uri)? fetchText;
  final Future<bool> Function(Uri uri)? launchUrl;
  final Future<UpdateInstallStatus> Function(
    Uri uri, {
    void Function(int percent)? onProgress,
  })? installApk;
  final String metadataUrl;

  bool get isAndroid => isAndroidOverride ?? platformIsAndroid;

  Future<InstalledAppVersion> getInstalledVersion() async {
    final override = readInstalledVersion;
    if (override != null) return override();
    if (isAndroid) {
      try {
        final raw = await _updaterChannel.invokeMapMethod<String, dynamic>(
          'getInstalledVersion',
        );
        final name = (raw?['versionName'] as String? ?? '').trim();
        final number = raw?['buildNumber'];
        if (name.isNotEmpty && number is int && number > 0) {
          return InstalledAppVersion(versionName: name, buildNumber: number);
        }
      } on MissingPluginException {
        // Fallback for tests or non-Android hosts.
      } on PlatformException {
        // Fallback to compile-time version constants.
      }
    }
    return const InstalledAppVersion(
      versionName: compiledBuildName,
      buildNumber: compiledBuildNumber,
    );
  }

  Future<UpdateCheckResult> checkForUpdate() async {
    final uri = Uri.parse(metadataUrl);
    final body = await (fetchText != null
        ? fetchText!(uri)
        : platformHttpGet(uri));
    final decoded = jsonDecode(body);
    if (decoded is! Map<String, dynamic>) {
      throw const FormatException(
        'Ungültige Update-Metadaten vom Release-Server.',
      );
    }
    final latest = AppReleaseInfo.fromJson(decoded);
    final installed = await getInstalledVersion();
    return UpdateCheckResult(installed: installed, latest: latest);
  }

  void listenInstallProgress(void Function(int percent)? onProgress) {
    if (!isAndroid || installApk != null) return;
    if (onProgress == null) {
      _updaterChannel.setMethodCallHandler(null);
      return;
    }
    _updaterChannel.setMethodCallHandler((call) async {
      if (call.method == 'onUpdateProgress') {
        final args = call.arguments;
        if (args is Map && args['percent'] is int) {
          onProgress((args['percent'] as int).clamp(0, 100));
        }
      }
    });
  }

  Future<UpdateInstallStatus> installUpdate(
    AppReleaseInfo release, {
    void Function(int percent)? onProgress,
  }) async {
    if (!release.apkUrl.startsWith('https://')) {
      return UpdateInstallStatus.failed;
    }
    final uri = Uri.parse(release.apkUrl);
    final override = installApk;
    if (override != null) {
      return override(uri, onProgress: onProgress);
    }
    listenInstallProgress(onProgress);
    try {
      final raw = await _updaterChannel.invokeMethod<String>(
        'downloadAndInstallApk',
        {'url': release.apkUrl},
      );
      if (raw == 'needs_permission') return UpdateInstallStatus.needsPermission;
      if (raw == 'started') return UpdateInstallStatus.started;
      return UpdateInstallStatus.failed;
    } on MissingPluginException {
      return UpdateInstallStatus.failed;
    } on PlatformException {
      return UpdateInstallStatus.failed;
    }
  }

  Future<bool> openDownload(AppReleaseInfo release) async {
    if (!release.apkUrl.startsWith('https://')) return false;
    final uri = Uri.parse(release.apkUrl);
    final override = launchUrl;
    if (override != null) return override(uri);
    try {
      final ok = await _updaterChannel.invokeMethod<bool>('openUrl', {
        'url': release.apkUrl,
      });
      return ok ?? false;
    } on PlatformException {
      return false;
    }
  }
}
