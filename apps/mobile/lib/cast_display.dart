import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_chrome_cast/flutter_chrome_cast.dart';
import 'package:material_ui/material_ui.dart';

import 'cast_game_bridge.dart';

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
  late final sessions = GoogleCastSessionManager.instance;
  late final discovery = GoogleCastDiscoveryManager.instance;
  StreamSubscription<GoogleCastSession?>? sessionEvents;
  StreamSubscription<GoogleCastMessage>? replies;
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
      } else {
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
        await sessions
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
    final id = widget.cast?.appId ?? defaultCastAppId;
    await GoogleCastContext.instance.setSharedInstanceWithOptions(
      Platform.isIOS
          ? IOSGoogleCastOptions(
              GoogleCastDiscoveryCriteriaInitialize.initWithApplicationID(id),
            )
          : GoogleCastOptionsAndroid(appId: id),
    );
    await sessions.addMessageChannel(castChannel);
    if (!mounted) return;
    sessionEvents = sessions.currentSessionStream.listen((session) {
      if (!mounted) return;
      final online =
          session?.connectionState == GoogleCastConnectState.connected;
      if (!online &&
          pendingDevice != null &&
          (session == null ||
              session.connectionState == GoogleCastConnectState.disconnected)) {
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
            : session?.connectionState == GoogleCastConnectState.connecting
            ? 'TV verbindet …'
            : 'Fernseher verbinden';
      });
      if (online) unawaited(send());
    });
    replies = sessions.messageStream.listen((msg) {
      if (!mounted || msg.namespace != castChannel) return;
      try {
        final data = jsonDecode(msg.message);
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
      if (connected) {
        await sessions.endSessionAndStopCasting();
        return;
      }
      await discovery.startDiscovery(activeScan: true);
      if (!mounted) return;
      final device = await showDialog<GoogleCastDevice>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Cast-Fernseher wählen'),
          content: StreamBuilder<List<GoogleCastDevice>>(
            stream: discovery.devicesStream,
            initialData: discovery.devices,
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
      if (device != null && mounted) {
        setState(() {
          pendingDevice = device.friendlyName;
          status = 'TV wird gestartet …';
        });
        launchTimeout = Timer(const Duration(seconds: 15), launchFailed);
        debugPrint(
          'Sofa Open Cast: Start von ${widget.cast?.appId ?? defaultCastAppId} auf ${device.friendlyName} angefragt.',
        );
        if (!await sessions.startSessionWithDevice(device)) launchFailed();
      }
    } catch (e) {
      launchFailed();
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('Cast: $e')));
      }
    } finally {
      if (initialized) await discovery.stopDiscovery();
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
