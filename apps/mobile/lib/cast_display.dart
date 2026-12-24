import 'dart:async';
import 'dart:convert';

import 'package:material_ui/material_ui.dart';

import 'cast_game_bridge.dart';
import 'cast_transport.dart';

class CastDisplay extends StatefulWidget {
  const CastDisplay({
    super.key,
    required this.shot,
    required this.hint,
    this.livePower,
    this.cast,
  });
  final String hint;
  final double? livePower;
  final Map<String, dynamic>? shot;
  final CastGameBridge? cast;

  @override
  State<CastDisplay> createState() => _CastDisplayState();
}

class _CastDisplayState extends State<CastDisplay> {
  CastTransport? _ownTransport;
  StreamSubscription<CastConnectionPhase>? sessionEvents;
  StreamSubscription<String>? replies;
  Timer? retry, launchTimeout;
  String? pendingDevice;

  void launchFailed() {
    final name = pendingDevice;
    if (!mounted || name == null) return;
    launchTimeout?.cancel();
    setState(() {
      pendingDevice = null;
      status = 'TV-Start fehlgeschlagen';
    });
    final id = widget.cast?.appId ?? defaultCastAppId;
    debugPrint('Sofa Open Cast: Keine Sitzung mit $name ($id).');
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('$name hat den Start von Sofa Open nicht bestätigt.'),
      ),
    );
  }

  String status = 'Fernseher verbinden';
  bool initialized = false, busy = false, connected = false, sending = false;
  int revision = 0, ack = -1;
  int attemptedRevision = -1;
  final sendClock = Stopwatch()..start();
  int lastAttemptMs = -3000;

  @override
  void initState() {
    super.initState();
    widget.cast?.addListener(_onSharedCastChanged);
    if (widget.cast != null) {
      retry = Timer.periodic(const Duration(milliseconds: 100), (_) => send());
    }
  }

  void _onSharedCastChanged() {
    if (!mounted) return;
    setState(() {});
    if (widget.cast?.connected == true) {
      unawaited(send());
    }
  }

  @override
  void didUpdateWidget(CastDisplay old) {
    super.didUpdateWidget(old);
    if (old.cast != widget.cast) {
      old.cast?.removeListener(_onSharedCastChanged);
      widget.cast?.addListener(_onSharedCastChanged);
    }
    if (widget.shot != old.shot ||
        widget.hint != old.hint ||
        widget.livePower != old.livePower) {
      revision++;
      unawaited(send());
    }
  }

  Future<void> send() async {
    final shared = widget.cast;
    final isConnected = shared != null ? shared.connected : connected;
    final currentAck = shared != null ? shared.labAck : ack;
    if (!isConnected || currentAck == revision || sending) return;
    final now = sendClock.elapsedMilliseconds;
    final interval = attemptedRevision == revision ? 3000 : 100;
    if (now - lastAttemptMs < interval) return;
    attemptedRevision = revision;
    lastAttemptMs = now;
    sending = true;
    try {
      if (shared != null) {
        await shared.sendLabSnapshot(
          revision: revision,
          shot: widget.shot,
          hint: widget.hint,
          livePower: widget.livePower,
        );
      } else if (_ownTransport != null) {
        final shot = widget.shot;
        final data = {
          'version': 1,
          'revision': revision,
          'hint': widget.hint,
          'livePower': widget.livePower,
          'shot': shot == null
              ? null
              : {
                  for (final k in ['club', 'power', 'deviationDeg', 'sideSpin'])
                    k: shot[k],
                },
        };
        await _ownTransport!
            .sendMessage(castChannel, jsonEncode(data))
            .timeout(const Duration(seconds: 3));
      }
    } catch (_) {
      // The timer retries the latest snapshot after a transport interruption.
    } finally {
      sending = false;
    }
  }

  Future<void> configure() async {
    final transport = _ownTransport ??= createDefaultCastTransport();
    final id = widget.cast?.appId ?? defaultCastAppId;
    await transport.configure(id, castChannel);
    if (!mounted) return;
    sessionEvents = transport.connectionStream.listen((phase) {
      if (!mounted) return;
      final online = phase == CastConnectionPhase.connected;
      if (!online &&
          pendingDevice != null &&
          phase == CastConnectionPhase.disconnected) {
        launchFailed();
        return;
      }
      if (online) {
        launchTimeout?.cancel();
        pendingDevice = null;
      } else if (status == 'TV-Start fehlgeschlagen' && pendingDevice == null) {
        return;
      }
      setState(() {
        connected = online;
        ack = -1;
        attemptedRevision = -1;
        lastAttemptMs = -3000;
        status = online
            ? 'TV verbunden · warte auf Anzeige'
            : phase == CastConnectionPhase.connecting
            ? 'TV verbindet …'
            : 'Fernseher verbinden';
      });
      if (online) unawaited(send());
    });
    replies = transport.messageStream.listen((message) {
      if (!mounted) return;
      try {
        final data = jsonDecode(message);
        if (data is Map &&
            data['ack'] is int &&
            connected &&
            (data['ack'] as int) > ack &&
            (data['ack'] as int) <= revision) {
          setState(() {
            ack = revision;
            status = 'TV-Anzeige bestätigt';
          });
        }
      } on FormatException {
        return;
      }
    });
    retry = Timer.periodic(const Duration(milliseconds: 100), (_) => send());
    initialized = true;
  }

  Future<void> choose() async {
    if (widget.cast case final shared?) {
      await shared.chooseDevice(context);
      return;
    }
    setState(() => busy = true);
    try {
      if (!initialized) await configure();
      if (!initialized || !mounted) return;
      final transport = _ownTransport!;
      final launched = await transport.chooseAndConnect(
        context,
        appId: widget.cast?.appId ?? defaultCastAppId,
        channel: castChannel,
        connected: connected,
        onBeforeDisconnect: () async {},
      );
      if (launched == null || !mounted) return;
      if (launched.isEmpty) {
        launchFailed();
        return;
      }
      if (!connected) {
        setState(() {
          pendingDevice = launched;
          status = 'TV wird gestartet …';
        });
        launchTimeout = Timer(const Duration(seconds: 15), launchFailed);
      }
    } catch (e) {
      launchFailed();
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('Verbindung: $e')));
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  void dispose() {
    widget.cast?.removeListener(_onSharedCastChanged);
    launchTimeout?.cancel();
    retry?.cancel();
    sessionEvents?.cancel();
    replies?.cancel();
    _ownTransport?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final shared = widget.cast;
    final isConnected = shared != null ? shared.connected : connected;
    final isBusy = shared != null ? shared.busy : busy;
    final pending = shared != null ? shared.pendingDevice : pendingDevice;
    final label = shared != null
        ? (shared.connected
              ? (shared.labAck == revision
                    ? 'TV-Anzeige bestätigt'
                    : 'TV verbunden')
              : shared.status)
        : status;
    final onPressed = isBusy || pending != null ? null : choose;
    final icon = Icon(isConnected ? Icons.cast_connected : Icons.cast);
    if (MediaQuery.textScalerOf(context).scale(14) > 18) {
      return IconButton(onPressed: onPressed, icon: icon, tooltip: label);
    }
    return TextButton.icon(
      onPressed: onPressed,
      icon: icon,
      label: Text(label),
    );
  }
}
