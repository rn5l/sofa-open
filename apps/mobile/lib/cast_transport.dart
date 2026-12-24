import 'package:material_ui/material_ui.dart';

export 'cast_transport_io.dart'
    if (dart.library.js_interop) 'cast_transport_web.dart';

enum CastConnectionPhase { disconnected, connecting, connected }

/// Transport abstraction shared between native Google Cast and WebSocket relay.
abstract class CastTransport {
  bool get isWebRelay;
  bool get sdkConfigured;
  String? get roomCode;

  Stream<CastConnectionPhase> get connectionStream;
  Stream<String> get messageStream;

  Future<void> configure(String appId, String channel);
  Future<void> autoConnectIfAvailable();

  /// Returns a device label if a launch started, or null if canceled/closed/error.
  Future<String?> chooseAndConnect(
    BuildContext context, {
    required String appId,
    required String channel,
    required bool connected,
    required Future<void> Function() onBeforeDisconnect,
  });

  Future<void> sendMessage(String channel, String jsonPayload);
  void dispose();
}
