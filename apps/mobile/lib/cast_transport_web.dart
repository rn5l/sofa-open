import 'dart:async';
import 'dart:convert';
import 'dart:js_interop';

import 'package:material_ui/material_ui.dart';
import 'package:web/web.dart' as web;

import 'cast_transport.dart';

CastTransport createDefaultCastTransport() => WebRelayTransport();

class WebRelayTransport implements CastTransport {
  final _connectionController =
      StreamController<CastConnectionPhase>.broadcast();
  final _messageController = StreamController<String>.broadcast();
  web.WebSocket? _socket;
  Completer<String?>? _joinCompleter;
  String? _roomCode;
  bool _disposed = false;

  @override
  bool get isWebRelay => true;

  @override
  bool get sdkConfigured => false;

  @override
  String? get roomCode => _roomCode;

  @override
  Stream<CastConnectionPhase> get connectionStream =>
      _connectionController.stream;

  @override
  Stream<String> get messageStream => _messageController.stream;

  Uri _wsUri() {
    final base = Uri.base;
    final scheme = base.scheme == 'https' ? 'wss' : 'ws';
    final port = base.hasPort ? ':${base.port}' : '';
    return Uri.parse('$scheme://${base.host}$port/ws');
  }

  void _closeSocket() {
    final ws = _socket;
    _socket = null;
    if (ws != null) {
      try {
        ws.close();
      } catch (_) {}
    }
  }

  Future<String?> _joinRoom(String rawCode) async {
    final code = rawCode.replaceAll(RegExp(r'\D'), '').trim();
    if (code.length != 4) return 'Bitte 4-stelligen Raumcode eingeben.';

    _closeSocket();
    final completer = Completer<String?>();
    _joinCompleter = completer;
    if (!_disposed) _connectionController.add(CastConnectionPhase.connecting);

    final ws = web.WebSocket(_wsUri().toString());
    _socket = ws;

    final timeout = Timer(const Duration(seconds: 8), () {
      if (!completer.isCompleted) {
        completer.complete('Verbindung zum Server hat zu lange gedauert.');
        _closeSocket();
        if (!_disposed) {
          _connectionController.add(CastConnectionPhase.disconnected);
        }
      }
    });

    ws.addEventListener(
      'open',
      ((web.Event _) {
        if (_socket != ws) return;
        ws.send(jsonEncode({'type': 'join', 'code': code}).toJS);
      }).toJS,
    );

    ws.addEventListener(
      'message',
      ((web.MessageEvent event) {
        if (_socket != ws) return;
        final text = (event.data as JSString?)?.toDart;
        if (text == null) return;
        Map<String, dynamic> msg;
        try {
          final parsed = jsonDecode(text);
          if (parsed is! Map<String, dynamic>) return;
          msg = parsed;
        } on FormatException {
          return;
        }
        final type = msg['type'];
        if (type == 'joined') {
          timeout.cancel();
          _roomCode = code;
          if (!completer.isCompleted) completer.complete(null);
          if (!_disposed) {
            _connectionController.add(CastConnectionPhase.connected);
          }
        } else if (type == 'error') {
          timeout.cancel();
          final reason = (msg['reason'] as String?) ?? 'Raum nicht gefunden';
          if (!completer.isCompleted) completer.complete(reason);
          _closeSocket();
          if (!_disposed) {
            _connectionController.add(CastConnectionPhase.disconnected);
          }
        } else if (type == 'message' && msg['payload'] != null) {
          _messageController.add(jsonEncode(msg['payload']));
        } else if (type == 'hostDisconnected') {
          _closeSocket();
          if (!_disposed) {
            _connectionController.add(CastConnectionPhase.disconnected);
          }
        }
      }).toJS,
    );

    ws.addEventListener(
      'close',
      ((web.Event _) {
        if (_socket != ws) return;
        timeout.cancel();
        _socket = null;
        if (!completer.isCompleted) {
          completer.complete('Verbindung getrennt.');
        }
        if (!_disposed) {
          _connectionController.add(CastConnectionPhase.disconnected);
        }
      }).toJS,
    );

    ws.addEventListener(
      'error',
      ((web.Event _) {
        if (_socket != ws) return;
        timeout.cancel();
        if (!completer.isCompleted) {
          completer.complete('WebSocket-Verbindung fehlgeschlagen.');
        }
      }).toJS,
    );

    final err = await completer.future;
    if (_joinCompleter == completer) _joinCompleter = null;
    return err;
  }

  @override
  Future<void> configure(String appId, String channel) async {}

  @override
  Future<void> autoConnectIfAvailable() async {
    final code = Uri.base.queryParameters['room'];
    if (code == null || code.trim().isEmpty) return;
    await _joinRoom(code);
  }

  @override
  Future<String?> chooseAndConnect(
    BuildContext context, {
    required String appId,
    required String channel,
    required bool connected,
    required Future<void> Function() onBeforeDisconnect,
  }) async {
    if (connected) {
      await onBeforeDisconnect();
      _closeSocket();
      _roomCode = null;
      if (!_disposed) {
        _connectionController.add(CastConnectionPhase.disconnected);
      }
      return null;
    }

    final controller = TextEditingController(text: _roomCode ?? '');
    String? errorText;
    bool joining = false;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Mit Fernseher verbinden'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'Gib den 4-stelligen Raumcode vom Fernseher ein (oder scanne den QR-Code).',
              ),
              const SizedBox(height: 12),
              TextField(
                controller: controller,
                keyboardType: TextInputType.number,
                maxLength: 4,
                autofocus: true,
                decoration: InputDecoration(
                  labelText: 'Raumcode',
                  hintText: 'z. B. 4821',
                  errorText: errorText,
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: joining ? null : () => Navigator.pop(ctx, false),
              child: const Text('Abbrechen'),
            ),
            FilledButton(
              onPressed: joining
                  ? null
                  : () async {
                      setDialogState(() {
                        joining = true;
                        errorText = null;
                      });
                      final err = await _joinRoom(controller.text);
                      if (!ctx.mounted) return;
                      if (err == null) {
                        Navigator.pop(ctx, true);
                      } else {
                        setDialogState(() {
                          joining = false;
                          errorText = err;
                        });
                      }
                    },
              child: Text(joining ? 'Verbinde …' : 'Verbinden'),
            ),
          ],
        ),
      ),
    );
    controller.dispose();
    return ok == true ? 'Raum $_roomCode' : null;
  }

  @override
  Future<void> sendMessage(String channel, String jsonPayload) async {
    final ws = _socket;
    if (ws == null || ws.readyState != web.WebSocket.OPEN) {
      throw StateError('Nicht mit dem Fernseher verbunden.');
    }
    final decoded = jsonDecode(jsonPayload);
    ws.send(jsonEncode({'type': 'message', 'payload': decoded}).toJS);
  }

  @override
  void dispose() {
    _disposed = true;
    _closeSocket();
    final pending = _joinCompleter;
    if (pending != null && !pending.isCompleted) {
      pending.complete('Geschlossen');
    }
    _connectionController.close();
    _messageController.close();
  }
}
