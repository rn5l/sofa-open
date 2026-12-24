import 'dart:async';
import 'dart:io';

import 'package:flutter_chrome_cast/flutter_chrome_cast.dart';
import 'package:material_ui/material_ui.dart';

import 'cast_transport.dart';

CastTransport createDefaultCastTransport() => NativeCastTransport();

class NativeCastTransport implements CastTransport {
  static bool _sdkConfigured = false;

  late final _sessions = GoogleCastSessionManager.instance;
  late final _discovery = GoogleCastDiscoveryManager.instance;

  final _connectionController =
      StreamController<CastConnectionPhase>.broadcast();
  final _messageController = StreamController<String>.broadcast();
  StreamSubscription<GoogleCastSession?>? _sessionSub;
  StreamSubscription<GoogleCastMessage>? _messageSub;
  String _channel = '';
  bool _initialized = false;

  @override
  bool get isWebRelay => false;

  @override
  bool get sdkConfigured => _sdkConfigured;

  @override
  String? get roomCode => null;

  @override
  Stream<CastConnectionPhase> get connectionStream =>
      _connectionController.stream;

  @override
  Stream<String> get messageStream => _messageController.stream;

  @override
  Future<void> configure(String appId, String channel) async {
    _channel = channel;
    if (_initialized) return;
    if (!_sdkConfigured) {
      await GoogleCastContext.instance.setSharedInstanceWithOptions(
        Platform.isIOS
            ? IOSGoogleCastOptions(
                GoogleCastDiscoveryCriteriaInitialize.initWithApplicationID(
                  appId,
                ),
              )
            : GoogleCastOptionsAndroid(appId: appId),
      );
      await _sessions.addMessageChannel(channel);
      _sdkConfigured = true;
    }

    _sessionSub = _sessions.currentSessionStream.listen((session) {
      final state = session?.connectionState;
      final phase = state == GoogleCastConnectState.connected
          ? CastConnectionPhase.connected
          : state == GoogleCastConnectState.connecting
          ? CastConnectionPhase.connecting
          : CastConnectionPhase.disconnected;
      _connectionController.add(phase);
    });

    _messageSub = _sessions.messageStream.listen((msg) {
      if (msg.namespace != _channel) return;
      _messageController.add(msg.message);
    });

    _initialized = true;
  }

  @override
  Future<void> autoConnectIfAvailable() async {}

  @override
  Future<String?> chooseAndConnect(
    BuildContext context, {
    required String appId,
    required String channel,
    required bool connected,
    required Future<void> Function() onBeforeDisconnect,
  }) async {
    await configure(appId, channel);
    if (connected) {
      await onBeforeDisconnect();
      await _sessions.endSessionAndStopCasting();
      return null;
    }
    try {
      await _discovery.startDiscovery(activeScan: true);
      if (!context.mounted) return null;
      final device = await showDialog<GoogleCastDevice>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Cast-Fernseher wählen'),
          content: StreamBuilder<List<GoogleCastDevice>>(
            stream: _discovery.devicesStream,
            initialData: _discovery.devices,
            builder: (_, snap) => SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if ((snap.data ?? []).isEmpty) const Text('Suche im WLAN …'),
                  for (final d in snap.data ?? <GoogleCastDevice>[])
                    ListTile(
                      title: Text(d.friendlyName),
                      onTap: () => Navigator.pop(ctx, d),
                    ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Schließen'),
            ),
          ],
        ),
      );
      if (device == null) return null;
      final started = await _sessions.startSessionWithDevice(device);
      return started ? device.friendlyName : '';
    } finally {
      if (_initialized) await _discovery.stopDiscovery();
    }
  }

  @override
  Future<void> sendMessage(String channel, String jsonPayload) {
    return _sessions.sendMessage(channel, jsonPayload);
  }

  @override
  void dispose() {
    _sessionSub?.cancel();
    _messageSub?.cancel();
    _connectionController.close();
    _messageController.close();
  }
}
