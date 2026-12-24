import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'cast_game_bridge.dart';
import 'main.dart';
import 'play_controller_page.dart';

class GolfHomeShell extends StatefulWidget {
  const GolfHomeShell({super.key, this.prefs});
  final SharedPreferences? prefs;
  @override
  State<GolfHomeShell> createState() => _GolfHomeShellState();
}

class _GolfHomeShellState extends State<GolfHomeShell> {
  late final CastGameBridge _cast;

  @override
  void initState() {
    super.initState();
    _cast = CastGameBridge(
      initialAppId: widget.prefs?.getString(castAppIdPrefKey),
      initialTvQuality: widget.prefs?.getString(tvQualityPrefKey),
    );
    unawaited(_cast.autoConnectIfAvailable());
  }

  @override
  void dispose() {
    _cast.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => PlayControllerPage(
    cast: _cast,
    prefs: widget.prefs,
    openLab: () async {
      _cast.labAck = -1;
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => SensorLab(prefs: widget.prefs, cast: _cast),
        ),
      );
    },
  );
}
