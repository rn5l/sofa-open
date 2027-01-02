import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:swing/swing.dart';

import 'address_pose.dart';
import 'app_updater.dart';
import 'course_banner.dart';
import 'cast_game_bridge.dart';
import 'motion.dart';
import 'motion_permission.dart';
import 'putt_power.dart';
import 'swipe_shot_pad.dart';

class _ClubItem {
  const _ClubItem(this.id, this.shortLabel, this.label, this.nominalM);
  final String id;
  final String shortLabel;
  final String label;
  final int nominalM;
}

const _dortmundClubs = <_ClubItem>[
  _ClubItem('driver', '1W', 'Driver', 225),
  _ClubItem('3w', '3W', 'Holz 3', 198),
  _ClubItem('4i', '4I', '4 Eisen', 172),
  _ClubItem('5i', '5I', '5 Eisen', 162),
  _ClubItem('6i', '6I', '6 Eisen', 152),
  _ClubItem('7i', '7I', '7 Eisen', 142),
  _ClubItem('8i', '8I', '8 Eisen', 129),
  _ClubItem('9i', '9I', '9 Eisen', 115),
  _ClubItem('pw', 'PW', 'Pitching Wedge', 92),
  _ClubItem('gw', 'GW', 'Gap Wedge', 78),
  _ClubItem('sw', 'SW', 'Sand Wedge', 64),
  _ClubItem('lw', 'LW', 'Lob Wedge', 42),
  _ClubItem('chip', 'CH', 'Chipper', 26),
  _ClubItem('pt', 'PT', 'Putter', 18),
];

enum _InputMode { swipe, sensor }

enum _SpinMode { roll, normal, bite }

Color _parseHexColor(String hex, {Color fallback = const Color(0xff38bdf8)}) {
  final clean = hex.replaceFirst('#', '').trim();
  if (clean.length == 6) {
    final v = int.tryParse('ff$clean', radix: 16);
    if (v != null) return Color(v);
  }
  return fallback;
}

/// Streamlined Wii Remote / Switch Sports + Swipe controller for Golfrange Dortmund.
class PlayControllerPage extends StatefulWidget {
  const PlayControllerPage({
    super.key,
    required this.cast,
    this.openLab,
    this.prefs,
    this.source = deviceMotion,
    this.updater = const AppUpdater(),
  });

  final CastGameBridge cast;
  final Future<void> Function()? openLab;
  final SharedPreferences? prefs;
  final Stream<Motion> Function() source;
  final AppUpdater updater;

  @override
  State<PlayControllerPage> createState() => _PlayControllerPageState();
}

class _PlayControllerPageState extends State<PlayControllerPage>
    with WidgetsBindingObserver {
  int _selectedHole = 1;
  static const _lengths = [3, 6, 9, 18];
  int _roundLength = 9;
  bool _music = true;
  int _players = 1;
  int _tab = 0;
  int _rosterRevision = 0;
  static const _saveKey = 'paused-round-v1';
  Map<String, dynamic>? _paused;
  bool _saving = false;
  bool _restoring = false;
  static const _courses = [
    (id: 'dortmund', name: 'Golfrange Dortmund', holes: 9, par: 33),
    (id: 'castrop', name: 'Golfclub Castrop-Rauxel', holes: 27, par: 107),
    (id: 'pebble-beach', name: 'Pebble Beach Golf Links', holes: 18, par: 72),
    (id: 'sylt', name: 'Marine Golf Club Sylt', holes: 18, par: 73),
    (id: 'morsum', name: 'Golfclub Morsum auf Sylt', holes: 18, par: 72),
    (id: 'norderney', name: 'Golf-Club Norderney', holes: 9, par: 36),
    (
      id: 'westerwinkel',
      name: 'Golfclub Wasserschloss Westerwinkel',
      holes: 18,
      par: 72,
    ),
  ];
  var _course = _courses.first;
  static String _holeLabel(int number, String courseId) {
    if (courseId == 'castrop' && number >= 1 && number <= 27) {
      return '${'ABC'[(number - 1) ~/ 9]}${(number - 1) % 9 + 1}';
    }
    if (courseId == 'sylt' && number >= 1 && number <= 18) {
      return '${'BA'[(number - 1) ~/ 9]}${(number - 1) % 9 + 1}';
    }
    return '$number';
  }

  int _clubIdx = 0;
  double _aimOffsetDeg = 0;
  bool _leftHanded = false;
  bool _defaultLeftHanded = false;
  String? _lastPlayerIdentity;
  bool _benchOverlay = false;
  int _lastTurn = -1;
  String _selectedTheme = 'sunlit';
  String _tee = 'men';
  _InputMode _inputMode = _InputMode.swipe;
  bool _straightAssist = false;
  _SpinMode _spinMode = _SpinMode.normal;
  final _playerNames = List.generate(
    playerPalette.length,
    (i) => 'Spieler ${i + 1}',
  );
  final _colors = playerPalette.toList();
  final _handicaps = List.filled(playerPalette.length, 18);
  final _tees = List.filled(playerPalette.length, 'men');

  int _lastTrackedHole = 1;
  int _lastTrackedPlayerIdx = 0;
  String? _lastSwipeSummary;
  String? _sensorError;

  String? _lastSyncedClubId;
  _SpinMode? _lastSyncedSpinMode;
  double? _lastSyncedAimDeg;
  double? _lastSyncedBackswing;
  double? _lastSyncedFaceDeg;
  double? _lastSyncedSpin;
  String? _lastSyncedPractice;
  String? _lastSyncedHint;

  StreamSubscription<Motion>? _motionSub;
  Detector _detector = Detector();
  AddressPose _address = AddressPose();
  bool _practiceSwing = false;
  bool _liveShotQueued = false;
  SwingResult? _practiceResult;
  bool _labOpen = false;
  String? _calibratedPlayerKey;
  final _playerCalibrations = <String, ({V3 axis, V3 bias, V3 gravity})>{};
  int _lastPaintUs = 0;
  final _references = <String, double>{};
  InstalledAppVersion? _installedVersion;
  bool _checkingUpdate = false;
  bool _installingUpdate = false;
  int? _installProgress;
  String? _updateNotice;
  UpdateCheckResult? _updateResult;
  String? _updateError;

  _ClubItem get _club => _dortmundClubs[_clubIdx];
  bool get _isPutt => _club.id == 'pt';
  bool get _isChip => _club.id == 'chip';
  bool get _supportsBite =>
      !_isPutt && _club.id != 'driver' && _club.id != '3w';
  bool get _isShortGame => _isPutt || _isChip;
  bool get _waitingForPractice =>
      _practiceSwing && _detector.phase == Phase.armed;
  double _power(double input) => _isPutt ? puttPower(input) : input;
  bool get _isSwinging =>
      !_waitingForPractice &&
      _motionSub != null &&
      _detector.phase.index >= Phase.armed.index &&
      _detector.phase != Phase.contact;
  String get _profile =>
      '${_leftHanded ? "left" : "right"}-${_isPutt ? "putt" : "swing"}';
  double get _referenceDeg {
    final base = _references[_profile] ??
        (_isPutt ? Detector.fullPuttDeg : Detector.fullSwingDeg);
    return _isChip ? base * Detector.chipScale : base;
  }
  String _profileBadgeText() {
    final mode = _isPutt ? 'Putt' : (_isChip ? 'Chip' : 'Schwung');
    return '${_leftHanded ? "Linkshand" : "Rechtshand"} · $mode · '
        '${_referenceDeg.round()}° (${_references.containsKey(_profile) ? "kalibriert" : "Standard"})';
  }

  List<String> get _activePlayerNames => [
    for (var i = 0; i < _players; i++)
      _playerNames[i].trim().isEmpty
          ? 'Spieler ${i + 1}'
          : _playerNames[i].trim(),
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.cast.addListener(_onCastChanged);
    _leftHanded = _defaultLeftHanded =
        widget.prefs?.getBool('play-left') ?? false;

    final raw = widget.prefs?.getString(_saveKey);
    if (raw != null) {
      try {
        final saved = jsonDecode(raw);
        if (saved is Map<String, dynamic> &&
            saved['version'] == 1 &&
            _courses.any((c) => c.id == saved['course']) &&
            saved['players'] is List &&
            saved['hole'] is int) {
          _paused = saved;
        }
      } on FormatException {
        // A corrupt local save must not block a new game.
      }
    }
    if (widget.prefs?.getString('play-theme') == 'golden-hour') {
      _selectedTheme = 'golden-hour';
    }
    _music = widget.prefs?.getBool('play-music') ?? true;
    final length = widget.prefs?.getInt('play-round-length');
    if (length != null && _lengths.contains(length)) _roundLength = length;
    final savedMode = widget.prefs?.getString('play-input-mode');
    if (savedMode == 'sensor') _inputMode = _InputMode.sensor;
    _straightAssist = widget.prefs?.getBool('play-straight-assist') ?? false;
    final savedTee = widget.prefs?.getString('play-tee');
    if (savedTee != null && (savedTee == 'men' || savedTee == 'women')) {
      _tee = savedTee;
    }
    final savedNames = widget.prefs?.getStringList('play-player-names');
    _players = (widget.prefs?.getInt('play-player-count') ?? 1).clamp(
      1,
      playerPalette.length,
    );
    final colors = widget.prefs?.getStringList('play-player-colors');
    final handicaps = widget.prefs?.getStringList('play-player-handicaps');
    final tees = widget.prefs?.getStringList('play-player-tees');
    for (var i = 0; i < playerPalette.length; i++) {
      if (savedNames != null && i < savedNames.length) {
        _playerNames[i] = savedNames[i];
      }
      if (colors != null &&
          i < colors.length &&
          playerPalette.contains(colors[i])) {
        _colors[i] = colors[i];
      }
      if (handicaps != null && i < handicaps.length) {
        _handicaps[i] = (int.tryParse(handicaps[i]) ?? 18).clamp(0, 54);
      }
      if (tees != null &&
          i < tees.length &&
          (tees[i] == 'men' || tees[i] == 'women')) {
        _tees[i] = tees[i];
      } else {
        _tees[i] = _tee;
      }
    }

    _loadReferences();
    if (widget.updater.isAndroid) {
      unawaited(
        widget.updater.getInstalledVersion().then((v) {
          if (!mounted) return;
          setState(() => _installedVersion = v);
        }),
      );
      widget.updater.listenInstallProgress((pct) {
        if (!mounted) return;
        setState(() {
          _installingUpdate = pct < 100;
          _installProgress = pct < 100 ? pct : null;
          if (pct < 100) _updateNotice = null;
        });
      });
      unawaited(_checkForUpdateSilently());
    }
    if (widget.cast.gameActive) _onCastChanged();
  }

  Future<void> _checkForUpdateSilently() async {
    try {
      final result = await widget.updater.checkForUpdate();
      if (!mounted) return;
      setState(() {
        _installedVersion = result.installed;
        _updateResult = result;
      });
    } catch (_) {
      // Ignore offline/network failures during silent startup check.
    }
  }

  void _loadReferences() {
    _references.clear();
    for (final key in [
      'left-swing',
      'right-swing',
      'left-putt',
      'right-putt',
    ]) {
      final v = widget.prefs?.getDouble('reference-$key');
      if (v != null) _references[key] = v;
    }
  }

  void _saveSetup() {
    widget.prefs?.setInt('play-player-count', _players);
    widget.prefs?.setStringList('play-player-colors', _colors);
    widget.prefs?.setStringList(
      'play-player-handicaps',
      _handicaps.map((h) => h.toString()).toList(),
    );
    widget.prefs?.setStringList('play-player-tees', _tees);
    widget.prefs?.setStringList('play-player-names', _playerNames);
    widget.prefs?.setString('play-tee', _tees.first);
  }

  void _startRound() {
    _saveSetup();
    if (!mounted) return;
    unawaited(
      widget.cast.startGame(
        hole: _selectedHole,
        course: _course.id,
        roundLength: _roundLength,
        music: _music,
        players: _players,
        playerNames: _activePlayerNames,
        playerColors: _colors.take(_players).toList(),
        playerHandicaps: _handicaps.take(_players).toList(),
        playerTees: _tees.take(_players).toList(),
        tee: _tees.first,
        bench: _benchOverlay,
        theme: _selectedTheme,
      ),
    );
  }

  void _clearSyncCache() {
    _lastSyncedClubId = null;
    _lastSyncedSpinMode = null;
    _lastSyncedAimDeg = null;
    _lastSyncedBackswing = null;
    _lastSyncedFaceDeg = null;
    _lastSyncedSpin = null;
    _lastSyncedPractice = null;
    _lastSyncedHint = null;
  }

  void _onCastChanged() {
    if (!mounted) return;
    setState(() {
      final cast = widget.cast;
      if (_restoring && !cast.syncing) {
        _restoring = false;
        // Only consume the slot after the TV confirms the same saved round.
        if (cast.gameActive &&
            cast.checkpoint != null &&
            jsonEncode(cast.checkpoint) == jsonEncode(_paused)) {
          _paused = null;
          unawaited(widget.prefs?.remove(_saveKey));
        }
      }
      if (!cast.gameActive || !cast.connected || cast.holeComplete) {
        if (_motionSub != null) _stopSensors();
        _clearSyncCache();
        _lastTurn = -1;
        return;
      }
      if (!cast.canShoot && (_isSwinging || _practiceSwing || _liveShotQueued)) {
        _detector.cancel();
        _practiceSwing = false;
        _liveShotQueued = false;
        _practiceResult = null;
      }
      if (_lastTurn != cast.turnId ||
          _lastTrackedPlayerIdx != cast.playerIdx ||
          _lastTrackedHole != cast.hole) {
        _aimOffsetDeg = _wrapAimDeg(cast.aimOffsetDeg);
        final playerChanged = _lastTrackedPlayerIdx != cast.playerIdx;
        _lastTurn = cast.turnId;
        _lastTrackedHole = cast.hole;
        _lastTrackedPlayerIdx = cast.playerIdx;
        _players = cast.playerCount;
        _tee = cast.tee;
        for (var i = 0; i < cast.playersSummary.length && i < _players; i++) {
          final player = cast.playersSummary[i];
          _playerNames[i] = player.name;
          if (playerPalette.contains(player.colorHex)) {
            _colors[i] = player.colorHex;
          }
          if (player.handicap != null) {
            _handicaps[i] = player.handicap!.clamp(0, 54);
          }
          if (player.tee == 'men' || player.tee == 'women') {
            _tees[i] = player.tee!;
          }
        }
        final idx = _dortmundClubs.indexWhere((c) => c.id == cast.tvClubId);
        if (idx >= 0) _clubIdx = idx;
        _spinMode = _effectiveSpinMode(
          _SpinMode.values.firstWhere(
            (mode) => mode.name == cast.spinMode,
            orElse: () => _SpinMode.normal,
          ),
        );
        _clearSyncCache();
        if (_lastPlayerIdentity != _playerIdentity) {
          _lastPlayerIdentity = _playerIdentity;
          _leftHanded =
              widget.prefs?.getBool('play-handedness-$_playerIdentity') ??
              _defaultLeftHanded;
        }
        _detector.cancel();
        _practiceSwing = false;
        _practiceResult = null;
        if (playerChanged) {
          _lastSwipeSummary = null;
        }
        if (_motionSub != null &&
            _calibratedPlayerKey != _playerCalibrationKey) {
          _loadPlayerCalibration();
        }
      }
    });
    _ensureSensors();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        !widget.cast.starting &&
        widget.cast.connected &&
        widget.cast.gameActive) {
      unawaited(widget.cast.resumeGame());
    }
    if (state != AppLifecycleState.resumed && _motionSub != null) {
      setState(() {
        _stopSensors();
        _sensorError =
            'Sensoren im Hintergrund pausiert – bitte erneut starten.';
      });
      _syncLiveState(force: true);
    }
  }

  @override
  void dispose() {
    widget.updater.listenInstallProgress(null);
    WidgetsBinding.instance.removeObserver(this);

    widget.cast.removeListener(_onCastChanged);
    _motionSub?.cancel();
    super.dispose();
  }

  void _stopSensors() {
    _motionSub?.cancel();
    _motionSub = null;
    _detector = Detector();
    _address = AddressPose();
    _lastPaintUs = 0;
    _calibratedPlayerKey = null;
    _practiceSwing = false;
    _liveShotQueued = false;
    _practiceResult = null;
  }

  String get _playerIdentity =>
      '${widget.cast.playerIdx}-${Uri.encodeComponent(widget.cast.playerName)}';

  String get _playerCalibrationKey =>
      'play-calibration-$_playerIdentity-${_leftHanded ? 'left' : 'right'}';

  void _loadPlayerCalibration() {
    final key = _playerCalibrationKey;
    _calibratedPlayerKey = key;
    _detector = Detector();
    _address = AddressPose();
    _practiceSwing = false;
    _liveShotQueued = false;
    _practiceResult = null;
    var saved = _playerCalibrations[key];
    if (saved == null) {
      final values = widget.prefs
          ?.getStringList(key)
          ?.map(double.tryParse)
          .toList();
      if (values != null &&
          values.length == 9 &&
          values.every((v) => v != null && v.isFinite)) {
        V3 vector(int i) => V3(values[i]!, values[i + 1]!, values[i + 2]!);
        saved = (axis: vector(0), bias: vector(3), gravity: vector(6));
      }
    }
    if (saved == null || (saved.gravity.length - 9.81).abs() > 1.4) return;
    try {
      _detector = Detector.calibrated(axis: saved.axis, bias: saved.bias);
      _address = AddressPose(baseline: saved.gravity);
      _playerCalibrations[key] = saved;
    } on ArgumentError {
      _playerCalibrations.remove(key);
    }
  }

  void _savePlayerCalibration() {
    final key = _calibratedPlayerKey;
    final gravity = _address.baseline;
    if (key == null ||
        gravity == null ||
        _playerCalibrations.containsKey(key)) {
      return;
    }
    final calibration = _detector.calibration;
    V3 vector(String k) {
      final values = calibration[k] as List<double>;
      return V3(values[0], values[1], values[2]);
    }

    final axis = vector('axis');
    final bias = vector('bias');
    _playerCalibrations[key] = (axis: axis, bias: bias, gravity: gravity);
    unawaited(
      widget.prefs?.setStringList(key, [
        for (final v in [axis, bias, gravity]) ...[
          v.x.toString(),
          v.y.toString(),
          v.z.toString(),
        ],
      ]),
    );
  }

  void _ensureSensors() {
    if (mounted &&
        !_labOpen &&
        _inputMode == _InputMode.sensor &&
        widget.cast.canShoot &&
        _motionSub == null &&
        _sensorError == null) {
      _startSensors();
    }
  }

  void _recalibrate() {
    final key = _playerCalibrationKey;
    _playerCalibrations.remove(key);
    // SharedPreferences updates its cache synchronously before writing to disk.
    unawaited(widget.prefs?.remove(key));
    if (_motionSub == null) {
      _startSensors();
    } else {
      setState(_loadPlayerCalibration);
      _syncLiveState(force: true);
    }
  }

  String _currentHint() {
    if (_inputMode == _InputMode.swipe) {
      if (widget.cast.shotInFlight) return 'Ball fliegt …';
      return widget.cast.playerCount > 1
          ? '${widget.cast.playerName} ist dran'
          : 'Bereit für den Schlag';
    }
    if (_motionSub == null) return 'Sensoren starten für Schwung';
    if (_practiceResult != null) {
      return _liveShotQueued
          ? 'Scharf · kurz in Ausgangslage'
          : 'Probe · ${(_power(_practiceResult!.power) * 100).round()} % · ${_address.ready ? 'erneut ausholen' : 'zurück in Position'}';
    }
    if (_liveShotQueued) {
      return 'Scharf · kurz in Ausgangslage';
    }
    switch (_detector.phase) {
      case Phase.rest:
        return 'Telefon ruhig halten';
      case Phase.learn:
        return 'Kurz in Ausholrichtung drehen';
      case Phase.ready:
      case Phase.contact:
        return _address.ready
            ? 'Bereit · Schlag aktivieren'
            : 'Ausgangslage einnehmen oder aktivieren';
      case Phase.armed:
        return _practiceSwing
            ? 'Probeschwung · bereit'
            : 'Schlag aktiv · jetzt ausholen';
      case Phase.backswing:
        return '${_practiceSwing ? 'Probe' : 'Schlag'} · ${(_power(_detector.powerCeiling) * 100).round()} %';
      case Phase.downswing:
        return 'Abschwung!';
    }
  }

  void _syncLiveState({
    double? swipePower,
    double? swipeFaceDeg,
    bool force = false,
  }) {
    final rawPower = _inputMode == _InputMode.swipe
        ? swipePower
        : (_practiceResult?.power ??
              (_isSwinging ? _detector.powerCeiling : null));
    final liveBackswing = rawPower == null || _inputMode == _InputMode.swipe
        ? rawPower
        : _power(rawPower);
    final liveFace = _inputMode == _InputMode.swipe
        ? swipeFaceDeg
        : (_practiceResult?.deviationDeg ??
              (_isSwinging ? _detector.deviationDeg : null));
    final liveSpin = _inputMode == _InputMode.sensor
        ? (_practiceResult?.sideSpin ??
              (_isSwinging ? _detector.sideSpin : null))
        : (swipePower == null
              ? null
              : ((swipeFaceDeg ?? 0) / 18).clamp(-1.0, 1.0));
    final practice = _practiceResult != null
        ? 'result'
        : (_practiceSwing ? 'active' : null);
    final normBackswing = liveBackswing == null
        ? null
        : (liveBackswing * 100).round() / 100.0;
    final normFace = liveFace == null ? null : (liveFace * 10).round() / 10.0;
    final normSpin = liveSpin == null ? null : (liveSpin * 100).round() / 100.0;
    final hint = _currentHint();

    bool sameOpt(double? a, double? b) =>
        (a == null && b == null) ||
        (a != null && b != null && (a - b).abs() < 0.005);

    if (!force &&
        _lastSyncedClubId == _club.id &&
        _lastSyncedSpinMode == _spinMode &&
        _lastSyncedAimDeg != null &&
        (_lastSyncedAimDeg! - _aimOffsetDeg).abs() < 0.01 &&
        sameOpt(_lastSyncedBackswing, normBackswing) &&
        sameOpt(_lastSyncedFaceDeg, normFace) &&
        sameOpt(_lastSyncedSpin, normSpin) &&
        _lastSyncedPractice == practice &&
        _lastSyncedHint == hint) {
      return;
    }

    _lastSyncedClubId = _club.id;
    _lastSyncedSpinMode = _spinMode;
    _lastSyncedAimDeg = _aimOffsetDeg;
    _lastSyncedBackswing = normBackswing;
    _lastSyncedFaceDeg = normFace;
    _lastSyncedSpin = normSpin;
    _lastSyncedPractice = practice;
    _lastSyncedHint = hint;

    widget.cast.sendLiveState(
      clubId: _club.id,
      aimOffsetDeg: _aimOffsetDeg,
      spinMode: _spinMode.name,
      liveBackswing: liveBackswing,
      liveFaceDeg: liveFace,
      liveSideSpin: _isShortGame ? null : liveSpin,
      practiceSwing: practice,
      hint: hint,
      theme: _selectedTheme,
    );
  }

  Future<void> _startSensors() async {
    _stopSensors();
    final permission = await requestMotionPermissionIfNeeded();
    if (!mounted) return;
    if (permission != MotionPermissionStatus.granted) {
      setState(() {
        _sensorError = permission == MotionPermissionStatus.needsGesture
            ? 'Bitte unten auf „Erneut starten“ tippen, um die Bewegungssensoren freizugeben.'
            : 'Bewegungssensoren wurden im Browser nicht freigegeben.';
      });
      return;
    }
    FocusManager.instance.primaryFocus?.unfocus();
    _loadPlayerCalibration();
    _sensorError = null;
    _motionSub = widget.source().listen(
      (sample) {
        final prevPhase = _detector.phase;
        final wasReady = _address.ready;
        // Waiting for a rehearsal must leave the address check and controls active.
        _address.update(
          sample.us,
          sample.gyro,
          sample.acceleration,
          _waitingForPractice ? Phase.ready : prevPhase,
          relaxed: _isShortGame,
        );
        if (_waitingForPractice && !_address.ready) {
          _detector.cancel();
          _practiceSwing = false;
        }
        final hit = _detector.sample(
          sample.us,
          sample.gyro,
          sample.acceleration,
        );
        if (_address.ready && !wasReady) {
          _savePlayerCalibration();
          _practiceResult = null;
          HapticFeedback.mediumImpact();
        }
        if (_detector.phase == Phase.backswing) _practiceResult = null;
        if (hit != null) {
          HapticFeedback.heavyImpact();
          if (_practiceSwing) {
            _practiceSwing = false;
            _practiceResult = hit;
          } else if (widget.cast.canShoot) {
            _liveShotQueued = false;
            unawaited(
              widget.cast.sendShot(
                clubId: _club.id,
                aimOffsetDeg: _aimOffsetDeg,
                power: _power(hit.power),
                deviationDeg: hit.deviationDeg,
                sideSpin: _isShortGame ? 0 : hit.sideSpin,
                spinMode: _spinMode.name,
              ),
            );
          }
        }
        if (_detector.phase == Phase.ready && _practiceSwing) {
          _practiceSwing = false;
        }
        if (widget.cast.canShoot &&
            _address.ready &&
            (_detector.phase == Phase.ready ||
                _detector.phase == Phase.contact)) {
          if (_liveShotQueued) {
            _liveShotQueued = false;
            _arm(practice: false, ignoreMotionUs: 180000);
          } else {
            _arm(practice: true);
          }
        }
        final phaseChanged =
            prevPhase != _detector.phase || wasReady != _address.ready;
        if (phaseChanged ||
            sample.us - _lastPaintUs >= (_isSwinging ? 33000 : 55000)) {
          _lastPaintUs = sample.us;
          if (phaseChanged || _isSwinging) {
            _syncLiveState(force: phaseChanged);
          }
          if (mounted) setState(() {});
        }
      },
      onError: (_) {
        if (!mounted) return;
        setState(() {
          _stopSensors();
          _sensorError = 'Sensorfehler – bitte Sensoren erneut starten.';
        });
        _syncLiveState(force: true);
      },
    );
    setState(() {});
    _syncLiveState(force: true);
  }

  void _arm({required bool practice, int? ignoreMotionUs}) {
    _practiceSwing = practice;
    _detector.arm(
      putt: _isPutt,
      chip: _isChip,
      left: _leftHanded,
      fullAngleDeg: _referenceDeg,
      ignoreMotionUs: ignoreMotionUs ?? (practice ? 250000 : 0),
    );
  }

  void _armOrCancel() {
    if (!widget.cast.canShoot || (_practiceSwing && _isSwinging)) return;
    final cancel = _liveShotQueued || _isSwinging;
    setState(() {
      _detector.cancel();
      _practiceSwing = false;
      _practiceResult = null;
      if (cancel) {
        _liveShotQueued = false;
      } else if (_address.ready) {
        _arm(practice: false);
        HapticFeedback.selectionClick();
      } else {
        // Pre-arm: switches cleanly into the live shot once address pose is held.
        _liveShotQueued = true;
        HapticFeedback.selectionClick();
      }
    });
    _syncLiveState(force: true);
  }

  double get _limit => widget.cast.swingLimitFor(_club.id);

  int _neighborIndex(int delta) {
    var i = _clubIdx;
    do {
      i = (i + delta) % _dortmundClubs.length;
    } while (!widget.cast.canPlayClub(_dortmundClubs[i].id));
    return i;
  }

  void _stepClub(int delta) {
    if (_isSwinging) return;
    HapticFeedback.selectionClick();
    setState(() {
      if (_waitingForPractice) {
        _detector.cancel();
        _practiceSwing = false;
      }
      _liveShotQueued = false;
      _clubIdx = _neighborIndex(delta);
      _spinMode = _effectiveSpinMode(_spinMode);
      _practiceResult = null;
    });
    _syncLiveState();
  }

  _SpinMode _effectiveSpinMode(_SpinMode mode) =>
      _isShortGame || (mode == _SpinMode.bite && !_supportsBite)
      ? _SpinMode.normal
      : mode;

  void _setSpinMode(_SpinMode mode) {
    if (!widget.cast.canShoot || _isSwinging || mode == _spinMode) return;
    HapticFeedback.selectionClick();
    setState(() {
      _spinMode = _effectiveSpinMode(mode);
      _practiceResult = null;
    });
    _syncLiveState(force: true);
  }

  static double _wrapAimDeg(double deg) {
    final wrapped = ((deg + 180) % 360 + 360) % 360 - 180;
    return wrapped == -180 ? 180 : wrapped;
  }

  void _nudgeAim(double deltaDeg) {
    if ((_aimOffsetDeg + deltaDeg).round() != _aimOffsetDeg.round()) {
      HapticFeedback.selectionClick();
    }
    setState(() {
      _aimOffsetDeg = _wrapAimDeg(_aimOffsetDeg + deltaDeg);
      _practiceResult = null;
    });
    _syncLiveState();
  }

  void _setInputMode(_InputMode mode) {
    if (_inputMode == mode) return;
    setState(() {
      _inputMode = mode;
      if (mode == _InputMode.swipe) {
        _sensorError = null;
        if (_motionSub != null) _stopSensors();
      }
    });
    widget.prefs?.setString(
      'play-input-mode',
      mode == _InputMode.swipe ? 'swipe' : 'sensor',
    );
    _ensureSensors();
    _syncLiveState(force: true);
  }

  double _displayedClubMaxM() {
    if (widget.cast.connected && widget.cast.tvClubId == _club.id) {
      return widget.cast.effectiveMaxM;
    }
    return _club.nominalM.toDouble();
  }

  ({double? power, String? label, bool synced}) _computeTargetGuide() {
    final tv = widget.cast;
    if (tv.tvClubId != _club.id || tv.spinMode != _spinMode.name) {
      return (power: null, label: null, synced: false);
    }
    if (_isShortGame) {
      return (
        power: tv.totalPower,
        label: tv.totalPower != null ? 'Stopp' : null,
        synced: true,
      );
    }
    if (tv.carryPower != null) {
      return (power: tv.carryPower, label: 'Flug', synced: true);
    }
    if (tv.totalPower != null) {
      return (power: tv.totalPower, label: 'Stopp', synced: true);
    }
    return (power: null, label: null, synced: true);
  }

  Widget _buildHoleCompleteCard() {
    final cast = widget.cast;
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          color: const Color(0xfff2f1e2),
          borderRadius: BorderRadius.circular(18),
        ),
        child: DefaultTextStyle(
          style: const TextStyle(color: Color(0xff112e25)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Align(
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: const Color(0xffd99b1e),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    cast.playerCount > 1
                        ? 'LOCH ${_holeLabel(cast.hole, cast.courseId)} BEENDET'
                        : (cast.lastScoreLabel ?? 'LOCH BEENDET'),
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w900,
                      color: Color(0xff111827),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Text(
                'Loch ${_holeLabel(cast.hole, cast.courseId)} · Par ${cast.par}',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.w900,
                ),
              ),
              const SizedBox(height: 12),
              Expanded(
                child: ListView.separated(
                  itemCount: cast.playersSummary.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 8),
                  itemBuilder: (_, idx) {
                    final p = cast.playersSummary[idx];
                    return Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0xffe6e5d2),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          Container(
                            width: 10,
                            height: 10,
                            decoration: BoxDecoration(
                              color: _parseHexColor(p.colorHex),
                              shape: BoxShape.circle,
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              p.stableford == null
                                  ? p.name
                                  : '${p.name}\n${p.stableford} Pkt. netto',
                              style: const TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                          Text(
                            '${p.holeStrokes} Schläge',
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(width: 10),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: const Color(0xff195e44),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text(
                              p.relPar,
                              style: const TextStyle(
                                color: Color(0xffc7f370),
                                fontWeight: FontWeight.w800,
                                fontSize: 12,
                              ),
                            ),
                          ),
                        ],
                      ),
                    );
                  },
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () => widget.cast.toggleScorecard(),
                      icon: const Icon(Icons.scoreboard_outlined),
                      label: Text(
                        cast.scorecardOpen ? 'Scorecard zu' : 'Scorecard TV',
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    flex: 2,
                    child: FilledButton.icon(
                      style: FilledButton.styleFrom(
                        padding: const EdgeInsets.symmetric(vertical: 15),
                      ),
                      onPressed: () {
                        setState(() => _aimOffsetDeg = 0);
                        if (cast.roundComplete) {
                          unawaited(
                            widget.cast.startGame(
                              hole: cast.roundStart,
                              course: cast.courseId,
                              roundLength: cast.holeCount,
                              music: _music,
                              players: _players,
                              playerNames: _activePlayerNames,
                              playerColors: _colors.take(_players).toList(),
                              playerHandicaps: _handicaps
                                  .take(_players)
                                  .toList(),
                              playerTees: _tees.take(_players).toList(),
                              tee: _tees.first,
                              bench: _benchOverlay,
                              theme: _selectedTheme,
                            ),
                          );
                        } else {
                          unawaited(widget.cast.nextHole());
                        }
                      },
                      icon: Icon(
                        cast.roundComplete
                            ? Icons.replay
                            : Icons.arrow_forward_rounded,
                      ),
                      label: Text(
                        cast.roundComplete ? 'Neue Runde' : 'Nächstes Loch →',
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  static const lime = Color(0xffd5f786);
  static const paper = Color(0xfff6f7e9);
  static const muted = Color(0xffb7d5c9);
  static const ink = Color(0xff0d3933);
  static const tile = Color(0xff17483e);
  static const small = TextStyle(
    fontWeight: FontWeight.w700,
    color: muted,
    fontSize: 12,
    letterSpacing: 1,
  );

  String _distance(double v) => v < 1
      ? '${(v * 100).round()} cm'
      : "${v.toStringAsFixed(v < 10 ? 2 : 0).replaceAll('.', ',')} m";

  Widget _modeSwitch({bool enabled = true}) => SegmentedButton<_InputMode>(
    showSelectedIcon: false,
    style: const ButtonStyle(
      padding: WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: 3)),
    ),
    segments: const [
      ButtonSegment(
        value: _InputMode.swipe,
        icon: Icon(Icons.swipe_vertical_rounded),
        label: Text('Swipe'),
      ),
      ButtonSegment(
        value: _InputMode.sensor,
        icon: Icon(Icons.sports_golf),
        label: Text('Schwung'),
      ),
    ],
    selected: {_inputMode},
    onSelectionChanged: enabled
        ? (values) => _setInputMode(values.first)
        : null,
  );

  Future<void> _lab() async {
    _labOpen = true;
    if (_motionSub != null) {
      setState(_stopSensors);
      _syncLiveState(force: true);
    }
    await widget.openLab?.call();
    _labOpen = false;
    if (mounted) {
      setState(_loadReferences);
      _ensureSensors();
    }
  }

  void _removePlayer(int index) {
    if (_players <= 1) return;
    setState(() {
      // Keep the removed profile in the first inactive slot for quick undo.
      for (final list in <List<dynamic>>[
        _playerNames,
        _colors,
        _handicaps,
        _tees,
      ]) {
        final removed = list[index];
        for (int i = index; i < _players - 1; i++) {
          list[i] = list[i + 1];
        }
        list[_players - 1] = removed;
      }
      _players--;
      _rosterRevision++;
    });
    _saveSetup();
  }

  Future<void> _tvOptions(CastGameBridge tv) async {
    final action = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.pause_circle_outline),
              title: const Text('Pausieren und TV trennen'),
              subtitle: Text(
                tv.canPause
                    ? 'Auf diesem Handy speichern und später an einem TV fortsetzen.'
                    : 'Kein pausierbarer Spielstand verfügbar.',
              ),
              enabled: tv.canPause,
              onTap: () => Navigator.pop(ctx, 'pause'),
            ),
            ListTile(
              leading: const Icon(Icons.sync),
              title: const Text('TV abgleichen'),
              onTap: () => Navigator.pop(ctx, 'sync'),
            ),
          ],
        ),
      ),
    );
    if (!mounted || !tv.connected || tv.syncing || tv.shotInFlight) return;
    if (action == 'pause') await _pauseRound();
    if (action == 'sync') await tv.resumeGame();
  }

  Future<void> _pauseRound() async {
    final tv = widget.cast;
    final save = tv.checkpoint;
    if (!tv.canPause || save == null || _saving) return;
    if (_paused != null) {
      final replace = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Spielstand ersetzen?'),
          content: const Text(
            'Die bisher pausierte Runde wird durch diese Runde ersetzt.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Zurück'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Ersetzen'),
            ),
          ],
        ),
      );
      if (!mounted ||
          replace != true ||
          !tv.canPause ||
          tv.checkpoint != save) {
        return;
      }
    }
    setState(() => _saving = true);
    try {
      final written = await widget.prefs?.setString(_saveKey, jsonEncode(save));
      if (!mounted) return;
      if (written != true) throw StateError('save');
      setState(() {
        _paused = save;
        _tab = 0;
      });
      if (tv.canPause && tv.checkpoint == save) await tv.chooseDevice(context);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Speichern fehlgeschlagen. Die Runde bleibt geöffnet.',
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _coursePicker() => showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    isScrollControlled: true,
    builder: (ctx) => SafeArea(
      child: ListView(
        shrinkWrap: true,
        children: [
          const ListTile(
            title: Text(
              'Golfplatz wählen',
              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 20),
            ),
          ),
          for (final course in _courses)
            ListTile(
              leading: const Icon(Icons.golf_course),
              title: Text(course.name),
              subtitle: Text('${course.holes} Löcher · Par ${course.par}'),
              trailing: course == _course
                  ? const Icon(Icons.check, color: lime)
                  : null,
              onTap: () {
                if (course != _course) {
                  setState(() {
                    _course = course;
                    if (course.holes >= 18) _roundLength = 18;
                    _selectedHole = 1;
                  });
                }
                Navigator.pop(ctx);
              },
            ),
        ],
      ),
    ),
  );

  void _selectTab(int tab) {
    FocusScope.of(context).unfocus();
    _saveSetup();
    setState(() => _tab = tab);
  }

  Widget _lobby() {
    final cast = widget.cast;
    final waiting = cast.busy || cast.syncing || cast.pendingDevice != null;
    final hasAppUpdate =
        widget.updater.isAndroid && (_updateResult?.hasUpdate ?? false);
    return Scaffold(
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        height: 66,
        onDestinationSelected: _selectTab,
        destinations: [
          const NavigationDestination(
            icon: Icon(Icons.golf_course),
            label: 'Runde',
          ),
          const NavigationDestination(
            icon: Icon(Icons.group_outlined),
            label: 'Spieler',
          ),
          NavigationDestination(
            icon: Badge(
              isLabelVisible: hasAppUpdate,
              backgroundColor: lime,
              textColor: ink,
              label: const Text('1'),
              child: const Icon(Icons.tune),
            ),
            label: 'Mehr',
          ),
        ],
      ),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 540),
            child: ListView(
              key: ValueKey(_tab),
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 22),
              children: [
                Row(
                  children: [
                    ClipOval(
                      child: Image.asset(
                        'assets/sofa-open.png',
                        width: 48,
                        height: 48,
                        excludeFromSemantics: true,
                      ),
                    ),
                    const SizedBox(width: 8),
                    const Expanded(
                      child: FittedBox(
                        alignment: Alignment.centerLeft,
                        fit: BoxFit.scaleDown,
                        child: Text(
                          'Sofa Open',
                          style: TextStyle(
                            fontFamily: 'serif',
                            fontStyle: FontStyle.italic,
                            color: Color(0xfffff8e6),
                            fontSize: 26,
                            fontWeight: FontWeight.w900,
                            letterSpacing: -1,
                          ),
                        ),
                      ),
                    ),
                    IconButton(
                      tooltip: cast.connected ? 'TV trennen' : 'TV verbinden',
                      onPressed: waiting
                          ? null
                          : () => cast.chooseDevice(context),
                      icon: Icon(
                        cast.connected ? Icons.cast_connected : Icons.cast,
                        color: lime,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                if (_tab == 1) ...[
                  Row(
                    children: [
                      const Expanded(
                        child: Text(
                          'Spieler',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                      Text(
                        '$_players',
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      IconButton(
                        tooltip: 'Spieler hinzufügen',
                        onPressed: _players < playerPalette.length
                            ? () => setState(() => _players++)
                            : null,
                        icon: const Icon(Icons.add),
                      ),
                    ],
                  ),
                  for (int i = 0; i < _players; i++)
                    Padding(
                      key: ValueKey('player-$_rosterRevision-$i'),
                      padding: const EdgeInsets.only(top: 10),
                      child: Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: tile,
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: TextFormField(
                                    initialValue: _playerNames[i],
                                    maxLength: 18,
                                    textInputAction: TextInputAction.done,
                                    decoration: InputDecoration(
                                      counterText: '',
                                      isDense: true,
                                      filled: true,
                                      fillColor: ink.withValues(alpha: 0.35),
                                      prefixIcon: PopupMenuButton<String>(
                                        tooltip: 'Farbe für Spieler ${i + 1}',
                                        icon: Icon(
                                          Icons.circle,
                                          color: _parseHexColor(_colors[i]),
                                        ),
                                        onSelected: (color) =>
                                            setState(() => _colors[i] = color),
                                        itemBuilder: (_) => [
                                          for (final (index, color)
                                              in playerPalette.indexed)
                                            PopupMenuItem(
                                              value: color,
                                              child: Row(
                                                children: [
                                                  Icon(
                                                    Icons.circle,
                                                    color: _parseHexColor(
                                                      color,
                                                    ),
                                                  ),
                                                  const SizedBox(width: 10),
                                                  Text(
                                                    const [
                                                      'Blau',
                                                      'Rosa',
                                                      'Gelb',
                                                      'Türkis',
                                                      'Orange',
                                                      'Violett',
                                                      'Rot',
                                                      'Grün',
                                                    ][index],
                                                  ),
                                                  if (_colors[i] == color)
                                                    const Icon(Icons.check),
                                                ],
                                              ),
                                            ),
                                        ],
                                      ),
                                      hintText: 'Spieler ${i + 1}',
                                      border: OutlineInputBorder(
                                        borderRadius: BorderRadius.circular(12),
                                        borderSide: BorderSide.none,
                                      ),
                                    ),
                                    onChanged: (v) => _playerNames[i] = v,
                                  ),
                                ),
                                if (_players > 1)
                                  IconButton(
                                    tooltip: 'Spieler ${i + 1} entfernen',
                                    onPressed: () => _removePlayer(i),
                                    icon: const Icon(
                                      Icons.remove_circle_outline,
                                      color: muted,
                                    ),
                                  ),
                              ],
                            ),
                            const SizedBox(height: 10),
                            Row(
                              children: [
                                Expanded(
                                  child: SegmentedButton<String>(
                                    showSelectedIcon: false,
                                    style: const ButtonStyle(
                                      visualDensity: VisualDensity.compact,
                                      padding: WidgetStatePropertyAll(
                                        EdgeInsets.symmetric(horizontal: 6),
                                      ),
                                    ),
                                    segments: const [
                                      ButtonSegment(
                                        value: 'men',
                                        label: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Icon(
                                              Icons.circle,
                                              size: 10,
                                              color: Color(0xFFEAB308),
                                            ),
                                            SizedBox(width: 6),
                                            Text('Mann'),
                                          ],
                                        ),
                                      ),
                                      ButtonSegment(
                                        value: 'women',
                                        label: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Icon(
                                              Icons.circle,
                                              size: 10,
                                              color: Color(0xFFD65148),
                                            ),
                                            SizedBox(width: 6),
                                            Text('Frau'),
                                          ],
                                        ),
                                      ),
                                    ],
                                    selected: {_tees[i]},
                                    onSelectionChanged: (values) {
                                      setState(() {
                                        _tees[i] = values.single;
                                        _tee = _tees.first;
                                      });
                                      _saveSetup();
                                    },
                                  ),
                                ),
                                const SizedBox(width: 10),
                                SizedBox(
                                  width: 76,
                                  child: DropdownButtonFormField<int>(
                                    initialValue: _handicaps[i],
                                    isDense: true,
                                    decoration: const InputDecoration(
                                      labelText: 'HCP',
                                    ),
                                    menuMaxHeight: 310,
                                    items: [
                                      for (int h = 0; h <= 54; h++)
                                        DropdownMenuItem(
                                          value: h,
                                          child: Text('$h'),
                                        ),
                                    ],
                                    onChanged: (h) {
                                      if (h != null) _handicaps[i] = h;
                                    },
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  const SizedBox(height: 16),
                  const Text(
                    'Tippe auf den Farbpunkt für die Trikotfarbe. Mann (Gelb) oder Frau (Rot) bestimmt Abschlag und Schlägerweiten, das Handicap beeinflusst Weite und Netto-Stableford.',
                    style: small,
                  ),
                  const SizedBox(height: 20),
                  FilledButton(
                    onPressed: () => _selectTab(0),
                    child: const Text('Zur Runde'),
                  ),
                ],
                if (_tab == 0) ...[
                  if (_paused case final saved?) ...[
                    Card(
                      color: tile,
                      child: ListTile(
                        leading: const Icon(
                          Icons.play_circle_outline,
                          color: lime,
                        ),
                        title: const Text('Runde fortsetzen'),
                        subtitle: Text(
                          '${_courses.firstWhere((c) => c.id == saved['course'], orElse: () => _courses.first).name} · Loch ${_holeLabel(saved['hole'] as int, saved['course'] as String? ?? 'dortmund')} · ${(saved['players'] as List).length} Spieler'
                          '${saved['roundLength'] == null ? '' : ' · ${saved['roundHole']}/${saved['roundLength']}'}',
                        ),
                        trailing: Icon(
                          cast.connected ? Icons.chevron_right : Icons.cast,
                        ),
                        onTap: waiting
                            ? null
                            : () {
                                if (!cast.connected) {
                                  cast.chooseDevice(context);
                                } else {
                                  _restoring = true;
                                  cast.startGame(
                                    hole: saved['hole'] as int,
                                    savedRound: saved,
                                    music: _music,
                                    theme: _selectedTheme,
                                  );
                                }
                              },
                      ),
                    ),
                    const SizedBox(height: 14),
                    const Text(
                      'Neue Runde',
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 10),
                  ],
                  Stack(
                    children: [
                      GestureDetector(
                        onTap: _coursePicker,
                        child: CourseBanner(
                          name: _course.name,
                          par: _course.par,
                          holes: _course.holes,
                          evening: _selectedTheme == 'golden-hour',
                        ),
                      ),
                      Positioned(
                        top: 10,
                        right: 10,
                        child: IconButton.filled(
                          tooltip: 'Golfplatz wählen',
                          onPressed: _coursePicker,
                          style: IconButton.styleFrom(
                            backgroundColor: ink,
                            foregroundColor: paper,
                          ),
                          icon: const Icon(Icons.expand_more),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Material(
                    color: tile,
                    borderRadius: BorderRadius.circular(18),
                    child: ListTile(
                      leading: const Icon(Icons.group_outlined, color: lime),
                      title: Text(
                        '$_players Spieler',
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                      subtitle: Text(
                        [
                          for (int i = 0; i < _players; i++)
                            '${_activePlayerNames[i]} (${_tees[i] == 'women' ? 'Rot' : 'Gelb'})',
                        ].join(' · '),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => _selectTab(1),
                    ),
                  ),
                  const SizedBox(height: 18),
                  DropdownButtonFormField<int>(
                    key: ValueKey((_course.id, _roundLength)),
                    isExpanded: true,
                    initialValue: _selectedHole,
                    decoration: const InputDecoration(labelText: 'Startloch'),
                    items: [
                      for (int i = 1; i <= _course.holes; i++)
                        DropdownMenuItem(
                          value: i,
                          child: Text(
                            'Loch ${_holeLabel(i, _course.id)}',
                          ),
                        ),
                    ],
                    onChanged: (v) => setState(() => _selectedHole = v!),
                  ),
                  const SizedBox(height: 18),
                  const Text('Rundenlänge', style: small),
                  const SizedBox(height: 6),
                  SegmentedButton<int>(
                    showSelectedIcon: false,
                    style: const ButtonStyle(
                      padding: WidgetStatePropertyAll(EdgeInsets.zero),
                    ),
                    segments: [
                      for (final n in _lengths)
                        ButtonSegment(
                          value: n,
                          label: Text('$n'),
                          tooltip: '$n Löcher',
                        ),
                    ],
                    selected: {_roundLength},
                    onSelectionChanged: waiting
                        ? null
                        : (values) {
                            setState(() => _roundLength = values.single);
                            widget.prefs?.setInt(
                              'play-round-length',
                              _roundLength,
                            );
                          },
                  ),
                  if (_roundLength > _course.holes)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Text(
                        '2 Durchgänge à ${_course.holes} Löcher',
                        style: small,
                      ),
                    ),
                  const SizedBox(height: 16),
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: lime,
                      foregroundColor: ink,
                      minimumSize: const Size.fromHeight(55),
                    ),
                    onPressed: waiting
                        ? null
                        : cast.connected
                        ? _startRound
                        : () => cast.chooseDevice(context),
                    icon: Icon(cast.connected ? Icons.flag : Icons.cast),
                    label: Text(
                      waiting
                          ? 'Bitte warten …'
                          : cast.connected
                          ? 'Runde starten'
                          : 'Mit Fernseher verbinden',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  if (waiting) ...[
                    const LinearProgressIndicator(),
                    const SizedBox(height: 10),
                    Text(cast.status, textAlign: TextAlign.center),
                  ],
                  if (!waiting &&
                      (cast.status.contains('fehl') ||
                          cast.status.contains('nicht') ||
                          cast.status.contains('Fehler')))
                    TextButton(
                      onPressed: cast.connected
                          ? cast.resumeGame
                          : () => cast.chooseDevice(context),
                      child: Text(cast.status),
                    ),
                ],
                if (_tab == 2) ...[
                  const SizedBox(height: 12),
                  ListTile(
                    contentPadding: const EdgeInsets.symmetric(horizontal: 8),
                    leading: const Icon(
                      Icons.sensors_rounded,
                      color: lime,
                      size: 30,
                    ),
                    title: const Text(
                      'Schwunglabor',
                      style: TextStyle(fontWeight: FontWeight.bold),
                    ),
                    subtitle: const Text(
                      'Kalibrieren, testen und auswerten',
                      style: TextStyle(color: muted),
                    ),
                    trailing: const Icon(Icons.arrow_forward_rounded),
                    onTap: _lab,
                  ),
                  ListTile(
                    contentPadding: const EdgeInsets.symmetric(horizontal: 8),
                    leading: const Icon(
                      Icons.tune_rounded,
                      color: lime,
                      size: 28,
                    ),
                    title: const Text(
                      'Einstellungen',
                      style: TextStyle(fontWeight: FontWeight.bold),
                    ),
                    subtitle: Text(
                      'Grafik: ${cast.tvQualityLabel} · ${cast.appLabel}',
                      style: const TextStyle(color: muted),
                    ),
                    trailing: const Icon(Icons.arrow_forward_rounded),
                    onTap: _openSettings,
                  ),
                  SwitchListTile(
                    secondary: const Icon(
                      Icons.music_note_outlined,
                      color: lime,
                    ),
                    title: const Text('Hintergrundmusik'),
                    subtitle: const Text('Abendrunde · auf dem TV'),
                    value: _music,
                    onChanged: _setMusic,
                  ),
                  if (cast.connected)
                    CheckboxListTile(
                      value: _benchOverlay,
                      title: const Text('TV-Leistung anzeigen'),
                      onChanged: (v) => setState(() => _benchOverlay = v!),
                    ),
                  if (widget.updater.isAndroid) ...[
                    const Divider(height: 24),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text(
                            'App-Update (Android)',
                            style: TextStyle(fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            _installedVersion == null
                                ? 'Installierte Version wird gelesen …'
                                : 'Installiert: v${_installedVersion!.versionName} (Build ${_installedVersion!.buildNumber})',
                            style: const TextStyle(color: muted, fontSize: 12),
                          ),
                          const SizedBox(height: 10),
                          OutlinedButton.icon(
                            onPressed: _checkingUpdate
                                ? null
                                : () async {
                                    setState(() {
                                      _checkingUpdate = true;
                                      _updateError = null;
                                    });
                                    try {
                                      final result = await widget.updater
                                          .checkForUpdate();
                                      if (!mounted) return;
                                      setState(() {
                                        _updateResult = result;
                                        _installedVersion = result.installed;
                                      });
                                    } catch (e) {
                                      if (!mounted) return;
                                      setState(() {
                                        _updateResult = null;
                                        _updateError = e.toString().replaceFirst(
                                          RegExp(r'^[A-Za-z]+Exception:\s*'),
                                          '',
                                        );
                                      });
                                    } finally {
                                      if (mounted) {
                                        setState(() => _checkingUpdate = false);
                                      }
                                    }
                                  },
                            icon: const Icon(
                              Icons.system_update_rounded,
                              size: 18,
                            ),
                            label: Text(
                              _checkingUpdate
                                  ? 'Prüfe Updates …'
                                  : 'Nach Update suchen',
                            ),
                          ),
                          if (_updateError != null) ...[
                            const SizedBox(height: 8),
                            Text(
                              _updateError!,
                              style: const TextStyle(
                                color: Colors.amberAccent,
                                fontSize: 12,
                              ),
                            ),
                          ] else if (_updateResult != null) ...[
                            const SizedBox(height: 8),
                            if (_updateResult!.hasUpdate) ...[
                              Text(
                                'Neue Version verfügbar: v${_updateResult!.latest.buildName} (Build ${_updateResult!.latest.buildNumber})',
                                style: const TextStyle(
                                  color: lime,
                                  fontSize: 13,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(height: 8),
                              FilledButton.icon(
                                onPressed: _installingUpdate
                                    ? null
                                    : () async {
                                        setState(() {
                                          _installingUpdate = true;
                                          _installProgress = 0;
                                          _updateError = null;
                                          _updateNotice = null;
                                        });
                                        final status = await widget.updater
                                            .installUpdate(
                                              _updateResult!.latest,
                                              onProgress: (pct) {
                                                if (!mounted) return;
                                                setState(() {
                                                  _installProgress = pct;
                                                });
                                              },
                                            );
                                        if (!mounted) return;
                                        setState(() {
                                          _installingUpdate = false;
                                          _installProgress = null;
                                          switch (status) {
                                            case UpdateInstallStatus.started:
                                              _updateNotice =
                                                  'Download fertig – bitte Installation bestätigen.';
                                            case UpdateInstallStatus
                                                .needsPermission:
                                              _updateNotice =
                                                  'Bitte einmalig „Aus dieser Quelle zulassen“ aktivieren. Danach startet der Download automatisch.';
                                            case UpdateInstallStatus.failed:
                                              _updateError =
                                                  'Direkte Installation fehlgeschlagen.';
                                          }
                                        });
                                      },
                                icon: const Icon(
                                  Icons.system_update_rounded,
                                  size: 18,
                                ),
                                label: Text(
                                  _installingUpdate
                                      ? 'Lade Update …${_installProgress != null ? ' ${_installProgress!} %' : ''}'
                                      : 'Update installieren',
                                ),
                              ),
                              if (_installingUpdate) ...[
                                const SizedBox(height: 8),
                                LinearProgressIndicator(
                                  value: _installProgress == null
                                      ? null
                                      : _installProgress! / 100.0,
                                  color: lime,
                                ),
                              ],
                              if (_updateNotice != null) ...[
                                const SizedBox(height: 8),
                                Text(
                                  _updateNotice!,
                                  style: const TextStyle(
                                    color: muted,
                                    fontSize: 12,
                                  ),
                                ),
                              ],
                              TextButton.icon(
                                onPressed: _installingUpdate
                                    ? null
                                    : () async {
                                        final ok = await widget.updater
                                            .openDownload(
                                              _updateResult!.latest,
                                            );
                                        if (!ok && mounted) {
                                          setState(() {
                                            _updateError =
                                                'Download-Link konnte nicht geöffnet werden.';
                                          });
                                        }
                                      },
                                icon: const Icon(
                                  Icons.open_in_browser_rounded,
                                  size: 16,
                                ),
                                label: const Text('Im Browser öffnen'),
                              ),
                            ] else
                              Text(
                                'Aktuell (v${_updateResult!.latest.buildName}, Build ${_updateResult!.latest.buildNumber}).',
                                style: const TextStyle(
                                  color: lime,
                                  fontSize: 12,
                                ),
                              ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _openSettings() async {
    final controller = TextEditingController(text: widget.cast.appId);
    String? errorText;
    final selectedId = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final currentId = widget.cast.appId;
          return SafeArea(
            child: SingleChildScrollView(
              padding: EdgeInsets.fromLTRB(
                18,
                0,
                18,
                18 + MediaQuery.of(ctx).viewInsets.bottom,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Einstellungen',
                    style: TextStyle(fontSize: 21, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 10),
                  const Text(
                    'TV-Grafikqualität',
                    style: TextStyle(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 8),
                  SegmentedButton<String>(
                    showSelectedIcon: false,
                    segments: [
                      for (final preset in tvQualityPresets)
                        ButtonSegment<String>(
                          value: preset.id,
                          label: Text(preset.label),
                        ),
                    ],
                    selected: {widget.cast.tvQuality},
                    onSelectionChanged: (selection) {
                      final next = selection.first;
                      widget.cast.setTvQuality(next);
                      unawaited(
                        widget.prefs?.setString(tvQualityPrefKey, next),
                      );
                      setSheetState(() {});
                    },
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '${widget.cast.tvQualityPreset.subtitle} · wird beim nächsten Rundenstart aktiv.',
                    style: const TextStyle(color: muted, fontSize: 12),
                  ),
                  const Divider(height: 24),
                  const Text(
                    'Lichtstimmung',
                    style: TextStyle(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 8),
                  SegmentedButton<String>(
                    showSelectedIcon: false,
                    segments: const [
                      ButtonSegment(value: 'sunlit', label: Text('Tageslicht')),
                      ButtonSegment(
                        value: 'golden-hour',
                        label: Text('Golden Hour'),
                      ),
                    ],
                    selected: {_selectedTheme},
                    onSelectionChanged: (selection) {
                      setState(() => _selectedTheme = selection.single);
                      setSheetState(() {});
                      widget.prefs?.setString('play-theme', _selectedTheme);
                    },
                  ),
                  const Divider(height: 24),
                  if (widget.cast.isWebRelay) ...[
                    const Text(
                      'Web-Controller',
                      style: TextStyle(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      widget.cast.roomCode != null
                          ? 'Verbunden mit Raum ${widget.cast.roomCode}'
                          : 'Nicht verbunden — QR-Code scannen oder Raumcode eingeben.',
                      style: const TextStyle(color: muted, fontSize: 12),
                    ),
                  ] else ...[
                  const Text(
                    'Cast-Empfänger (Application ID)',
                    style: TextStyle(color: muted),
                  ),
                  if (widget.cast.sdkConfigured) ...[
                    const SizedBox(height: 10),
                    const Text(
                      'Hinweis: Die Cast-Verbindung wurde in dieser Sitzung bereits initialisiert. Eine geänderte App-ID wird nach einem App-Neustart aktiv.',
                      style: TextStyle(color: lime, fontSize: 12),
                    ),
                  ],
                  const SizedBox(height: 12),
                  for (final preset in castAppPresets)
                    ListTile(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 6),
                      leading: Icon(
                        preset.id == currentId
                            ? Icons.check_circle_rounded
                            : Icons.radio_button_unchecked_rounded,
                        color: preset.id == currentId ? lime : muted,
                      ),
                      title: Text(
                        preset.name,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      subtitle: Text(
                        preset.subtitle,
                        style: const TextStyle(color: muted, fontSize: 12),
                      ),
                      onTap: () => Navigator.pop(ctx, preset.id),
                    ),
                  const Divider(height: 24),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: TextField(
                          controller: controller,
                          textCapitalization: TextCapitalization.characters,
                          decoration: InputDecoration(
                            labelText: 'Eigene Cast-App-ID',
                            hintText: 'z. B. 235C7E4E',
                            errorText: errorText,
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: FilledButton(
                          onPressed: () {
                            final candidate = controller.text
                                .trim()
                                .toUpperCase();
                            if (!RegExp(r'^[A-Z0-9]{6,16}$')
                                .hasMatch(candidate)) {
                              setSheetState(() {
                                errorText = '6–16 Zeichen (A–Z, 0–9)';
                              });
                              return;
                            }
                            Navigator.pop(ctx, candidate);
                          },
                          child: const Text('Übernehmen'),
                        ),
                      ),
                    ],
                  ),
                  ],
                ],
              ),
            ),
          );
        },
      ),
    );
    controller.dispose();
    if (selectedId == null || !mounted) return;
    await widget.prefs?.setString(castAppIdPrefKey, selectedId);
    final needsRestart = widget.cast.setAppId(selectedId);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          needsRestart
              ? 'Gespeichert ($selectedId) – bitte App kurz neu starten, damit die neue Cast-App-ID aktiv wird.'
              : 'Cast-Empfänger auf ${widget.cast.appLabel} umgestellt.',
        ),
      ),
    );
  }

  void _setMusic(bool value) {
    setState(() => _music = value);
    widget.prefs?.setBool('play-music', value);
    if (widget.cast.gameActive) {
      unawaited(widget.cast.sendCommand('music', {'music': value}));
    }
  }

  void _setLeft(bool value) {
    if (_isSwinging) return;
    setState(() {
      _liveShotQueued = false;
      _leftHanded = value;
      if (_motionSub != null) _loadPlayerCalibration();
    });
    if (widget.cast.gameActive) {
      widget.prefs?.setBool('play-handedness-$_playerIdentity', value);
    } else {
      _defaultLeftHanded = value;
      widget.prefs?.setBool('play-left', value);
    }
    _ensureSensors();
    _syncLiveState(force: true);
  }

  Future<void> _scorecard() async {
    final tv = widget.cast;
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: SingleChildScrollView(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(18, 0, 18, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  '${tv.courseName} · Scorekarte',
                  style: const TextStyle(
                    fontSize: 21,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                for (final player in tv.playersSummary) ...[
                  const SizedBox(height: 14),
                  Text(
                    '${player.name}   ·   ${player.totalStrokes} Schläge   ·   ${player.relPar}',
                    style: const TextStyle(
                      color: lime,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  if (player.stableford != null)
                    Text(
                      'HCP ${player.handicap} · ${player.stableford} Stableford-Punkte netto',
                    ),
                  const SizedBox(height: 8),
                  for (int offset = 0; offset < tv.holeCount; offset += 9) ...[
                    if (tv.holeCount > 9)
                      Text(
                        'Löcher ${offset + 1}–${math.min(offset + 9, tv.holeCount)}',
                        style: small,
                      ),
                    Row(
                      children: [
                        for (
                          int i = offset;
                          i < math.min(tv.holeCount, offset + 9);
                          i++
                        )
                          Expanded(
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 6),
                              decoration: BoxDecoration(
                                color: i + 1 == tv.roundHole
                                    ? tile
                                    : Colors.transparent,
                                borderRadius: BorderRadius.circular(9),
                              ),
                              child: Column(
                                children: [
                                  Text(
                                    _holeLabel(
                                      tv.courseHoleAt(i),
                                      tv.courseId,
                                    ),
                                    style: small,
                                  ),
                                  Text(
                                    i < player.scores.length &&
                                            player.scores[i] != null
                                        ? '${player.scores[i]}'
                                        : '–',
                                  ),
                                ],
                              ),
                            ),
                          ),
                      ],
                    ),
                  ],
                ],
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: () {
                    Navigator.pop(ctx);
                    tv.toggleScorecard();
                  },
                  icon: const Icon(Icons.tv),
                  label: Text(
                    tv.scorecardOpen ? 'Auf TV schließen' : 'Auf TV anzeigen',
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _endRound() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Runde beenden?'),
        content: const Text(
          'Der aktuelle Spielstand auf dem TV geht verloren.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Zurück'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Beenden'),
          ),
        ],
      ),
    );
    if (ok == true && mounted) await widget.cast.endGame();
  }

  Widget _clubPicker(bool enabled) {
    String neighbor(int d) => _dortmundClubs[_neighborIndex(d)].shortLabel;
    return GestureDetector(
      onHorizontalDragEnd: enabled
          ? (e) {
              if (e.primaryVelocity!.abs() > 60) {
                _stepClub(e.primaryVelocity! < 0 ? 1 : -1);
              }
            }
          : null,
      child: Container(
        decoration: BoxDecoration(
          color: tile,
          borderRadius: BorderRadius.circular(18),
        ),
        child: Row(
          children: [
            TextButton(
              onPressed: enabled ? () => _stepClub(-1) : null,
              child: Text('‹  ${neighbor(-1)}', style: small),
            ),
            Expanded(
              child: Column(
                children: [
                  FittedBox(
                    child: Text(
                      _club.label,
                      style: const TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                  Text(
                    _limit < 1
                        ? '${_displayedClubMaxM().round()} m · Sicher bis ${(_limit * 100).round()} %'
                        : '${_displayedClubMaxM().round()} m',
                    style: small,
                  ),
                ],
              ),
            ),
            TextButton(
              onPressed: enabled ? () => _stepClub(1) : null,
              child: Text('${neighbor(1)}  ›', style: small),
            ),
          ],
        ),
      ),
    );
  }

  Widget _spinPicker(bool enabled) => PopupMenuButton<_SpinMode>(
    enabled: enabled,
    tooltip: 'Spin wählen',
    initialValue: _spinMode,
    onSelected: _setSpinMode,
    itemBuilder: (_) => [
      const PopupMenuItem(value: _SpinMode.roll, child: Text('Roll')),
      const PopupMenuItem(value: _SpinMode.normal, child: Text('Normal')),
      PopupMenuItem(
        value: _SpinMode.bite,
        enabled: _supportsBite,
        child: const Text('Bite'),
      ),
    ],
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 12),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.rotate_right, size: 18, color: lime),
          const SizedBox(width: 4),
          Text(switch (_spinMode) {
            _SpinMode.roll => 'Roll',
            _SpinMode.normal => 'Normal',
            _SpinMode.bite => 'Bite',
          }, style: small),
          const Icon(Icons.arrow_drop_down, size: 16),
        ],
      ),
    ),
  );

  Widget _aim(bool enabled) {
    final step = _isPutt ? 0.1 : 0.5;
    return Row(
      children: [
        IconButton(
          tooltip: 'Links',
          onPressed: enabled ? () => _nudgeAim(-step) : null,
          icon: const Icon(Icons.chevron_left),
        ),
        Expanded(
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: enabled ? () => _nudgeAim(-_aimOffsetDeg) : null,
            onHorizontalDragUpdate: enabled
                ? (e) {
                    final dx = e.delta.dx;
                    _nudgeAim(
                      dx *
                          (dx.abs() < 3 ? 0.035 : 0.125) *
                          (_isPutt ? 0.28 : 1),
                    );
                  }
                : null,
            child: Column(
              children: [
                Text(
                  _aimOffsetDeg.abs() < 0.05
                      ? 'Zur Fahne'
                      : '${_aimOffsetDeg.abs().toStringAsFixed(1)}° ${_aimOffsetDeg < 0 ? "links" : "rechts"}',
                  style: const TextStyle(
                    color: lime,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                SizedBox(
                  height: 42,
                  width: double.infinity,
                  child: ClipRect(
                    child: CustomPaint(
                      painter: _AimRulerPainter(
                        offsetDeg: _aimOffsetDeg,
                        isPutt: _isPutt,
                        mutedColor: muted,
                        pointerColor: lime,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        IconButton(
          tooltip: 'Rechts',
          onPressed: enabled ? () => _nudgeAim(step) : null,
          icon: const Icon(Icons.chevron_right),
        ),
      ],
    );
  }

  Widget _sensorGuide() {
    final guide = _computeTargetGuide();
    final target = guide.power;
    final power = _power(
      _practiceResult?.power ?? (_isSwinging ? _detector.powerCeiling : 0),
    );
    return Column(
      children: [
        Text(
          target == null
              ? (guide.synced
                    ? 'Fahne außer Reichweite'
                    : 'Ziel wird berechnet …')
              : '${guide.label} zur Fahne · ca. ${(target * 100).round()} %',
          style: small,
        ),
        SizedBox(
          height: 16,
          child: Stack(
            alignment: Alignment.centerLeft,
            children: [
              LinearProgressIndicator(
                value: power,
                color: power > _limit ? Colors.red : lime,
                minHeight: 6,
              ),
              if (_limit < 1)
                Align(
                  alignment: Alignment.centerRight,
                  child: FractionallySizedBox(
                    widthFactor: 1 - _limit,
                    child: Container(
                      height: 10,
                      color: const Color(0x99ff5145),
                    ),
                  ),
                ),
              if (target != null)
                Align(
                  alignment: Alignment(2 * target - 1, 0),
                  child: Container(
                    width: 3,
                    height: 16,
                    color: const Color(0xffffbd47),
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _pad(bool swinging, bool canArm) {
    final cast = widget.cast;
    final active = _motionSub != null;
    if (_inputMode == _InputMode.sensor) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            _profileBadgeText(),
            textAlign: TextAlign.center,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: small,
          ),
          const SizedBox(height: 2),
          Text(
            _sensorError ??
                (cast.shotInFlight ? 'Ball unterwegs …' : _currentHint()),
            textAlign: TextAlign.center,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontWeight: FontWeight.bold,
              color: _sensorError != null ? const Color(0xffffb4ab) : null,
            ),
          ),
          const SizedBox(height: 8),
          Expanded(
            child: FilledButton(
              onPressed: canArm ? () => _armOrCancel() : null,
              style: FilledButton.styleFrom(
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(24),
                ),
              ),
              child: Text(
                _liveShotQueued
                    ? 'Ausgangslage · Abbrechen'
                    : swinging
                    ? (_practiceSwing ? 'Probeschwung' : 'Abbrechen')
                    : 'Schlag aktivieren',
                style: const TextStyle(
                  fontSize: 24,
                  fontWeight: FontWeight.w800,
                ),
                textAlign: TextAlign.center,
              ),
            ),
          ),
          const SizedBox(height: 8),
          _sensorGuide(),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: cast.canShoot && !swinging
                ? (active ? _recalibrate : _startSensors)
                : null,
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(54),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(18),
              ),
              textStyle: const TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w700,
              ),
            ),
            icon: Icon(
              active ? Icons.my_location_rounded : Icons.sensors_rounded,
            ),
            label: Text(
              active
                  ? 'Neu kalibrieren'
                  : (_sensorError != null
                        ? 'Erneut starten'
                        : 'Sensoren starten'),
            ),
          ),
        ],
      );
    }
    final guide = _computeTargetGuide();
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(24),
        color: paper,
      ),
      child: SwipeShotPad(
        key: ValueKey('${cast.turnId}-${cast.playerIdx}'),
        enabled: cast.canShoot,
        shotInFlight: cast.shotInFlight,
        isShortGame: _isShortGame,
        isPutt: _isPutt,
        straightAssist: _isShortGame || _straightAssist,
        swingLimit: _limit,
        targetPowerNorm: guide.power,
        targetLabel: guide.label,
        clubSynced: guide.synced,
        clubShortLabel: _club.shortLabel,
        effectiveMaxM: _displayedClubMaxM(),
        distanceToPinM: cast.distanceM,
        lastShotSummary: _isShortGame ? null : _lastSwipeSummary,
        onPreview: (power, face) =>
            _syncLiveState(swipePower: power, swipeFaceDeg: face),
        onShoot: (power, dev, spin) {
          if (!cast.canShoot) return;
          setState(
            () => _lastSwipeSummary = _isShortGame
                ? '${(power * 100).round()} %'
                : '${(power * 100).round()} % · ${dev.abs() < 1.5
                      ? "Gerade"
                      : dev < 0
                      ? "Draw"
                      : "Fade"}',
          );
          unawaited(
            cast.sendShot(
              clubId: _club.id,
              aimOffsetDeg: _aimOffsetDeg,
              power: power,
              deviationDeg: dev,
              sideSpin: spin,
              spinMode: _spinMode.name,
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cast = widget.cast;
    if (!cast.connected || !cast.gameActive) return _lobby();
    final swinging = _isSwinging;
    final ready =
        _waitingForPractice ||
        _detector.phase == Phase.ready ||
        _detector.phase == Phase.contact;
    final calibrated =
        _motionSub != null &&
        _detector.phase != Phase.rest &&
        _detector.phase != Phase.learn;
    final canArm =
        cast.canShoot &&
        calibrated &&
        ((swinging && !_practiceSwing) || _liveShotQueued || ready);
    final enabled = cast.canShoot && !swinging && !_saving;
    final lie =
        const {
          'tee': 'Abschlag',
          'green': 'Grün',
          'fringe': 'Vorgrün',
          'rough': 'Rough',
          'fairway': 'Fairway',
          'bunker': 'Bunker',
        }[cast.lie] ??
        cast.lie;
    return AbsorbPointer(
      absorbing: _saving,
      child: Scaffold(
        appBar: AppBar(
          title: Text(
            'Loch ${_holeLabel(cast.hole, cast.courseId)}  ·  Par ${cast.par}',
            style: const TextStyle(fontWeight: FontWeight.w800),
          ),
          actions: [
            IconButton(
              tooltip: 'TV und Spielstand',
              onPressed: cast.syncing || swinging || cast.shotInFlight
                  ? null
                  : () => _tvOptions(cast),
              icon: const Icon(Icons.cast_connected, color: lime),
            ),
            PopupMenuButton<String>(
              enabled: !swinging && !cast.shotInFlight,
              onSelected: (v) {
                if (v == 'pause') unawaited(_pauseRound());
                if (v == 'end') _endRound();
                if (v == 'scores') _scorecard();
                if (v == 'lab') unawaited(_lab());
                if (v == 'music') _setMusic(!_music);
                if (v == 'left') _setLeft(!_leftHanded);
                if (v == 'assist') {
                  setState(() => _straightAssist = !_straightAssist);
                  widget.prefs?.setBool(
                    'play-straight-assist',
                    _straightAssist,
                  );
                }
              },
              itemBuilder: (_) => [
                CheckedPopupMenuItem(
                  value: 'assist',
                  checked: _straightAssist,
                  child: const Text('Gerade-Hilfe'),
                ),
                CheckedPopupMenuItem(
                  value: 'left',
                  checked: _leftHanded,
                  child: const Text('Linkshändig'),
                ),
                CheckedPopupMenuItem(
                  value: 'music',
                  checked: _music,
                  child: const Text('Hintergrundmusik'),
                ),
                if (widget.openLab != null)
                  const PopupMenuItem(
                    value: 'lab',
                    child: Text('Schwunglabor'),
                  ),
                const PopupMenuItem(
                  value: 'scores',
                  child: Text('Scorekarte auf dem Handy'),
                ),
                PopupMenuItem(
                  value: 'pause',
                  enabled: cast.canPause && !_saving,
                  child: const Text('Pausieren und TV trennen'),
                ),
                const PopupMenuItem(value: 'end', child: Text('Runde beenden')),
              ],
            ),
          ],
        ),
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 6),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (cast.holeComplete)
                  _buildHoleCompleteCard()
                else ...[
                  Row(
                    children: [
                      if (cast.playerCount > 1)
                        Icon(
                          Icons.circle,
                          color: _parseHexColor(cast.playerColor),
                          size: 11,
                        ),
                      Expanded(
                        child: Text(
                          ' ${cast.playerName}  ·  Schlag ${cast.strokes + (cast.shotInFlight ? 0 : 1)}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: small,
                        ),
                      ),
                      Text('${cast.roundHole}/${cast.holeCount}', style: small),
                      const SizedBox(width: 12),
                      Text(
                        cast.playerRelPar,
                        style: const TextStyle(
                          color: lime,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ],
                  ),
                  Row(
                    children: [
                      Expanded(
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          alignment: Alignment.centerLeft,
                          child: Text(
                            _distance(cast.distanceM),
                            style: const TextStyle(
                              fontSize: 34,
                              fontWeight: FontWeight.w900,
                              letterSpacing: -1,
                            ),
                          ),
                        ),
                      ),
                      Text(lie, style: small),
                      const SizedBox(width: 12),
                      if (_isPutt)
                        Text(
                          '${cast.elevationDelta >= 0 ? "+" : ""}${(cast.elevationDelta * 100).round()} cm',
                        )
                      else ...[
                        Transform.rotate(
                          angle: cast.windRelativeDeg * math.pi / 180,
                          child: const Icon(Icons.north, color: lime, size: 19),
                        ),
                        Text('${cast.windSpeed.toStringAsFixed(1)} m/s'),
                      ],
                    ],
                  ),
                  const SizedBox(height: 6),
                  _modeSwitch(enabled: enabled),
                  const SizedBox(height: 8),
                  Expanded(
                    child: LayoutBuilder(
                      builder: (_, box) {
                        final min = _inputMode == _InputMode.sensor
                            ? 240.0
                            : 140.0;
                        final pad = _pad(swinging, canArm);
                        if (box.maxHeight >= min) return pad;
                        return SingleChildScrollView(
                          physics: _inputMode == _InputMode.swipe
                              ? const NeverScrollableScrollPhysics()
                              : null,
                          child: SizedBox(height: min, child: pad),
                        );
                      },
                    ),
                  ),
                  if (cast.syncing) const LinearProgressIndicator(),
                  if (!cast.readyForShot && !cast.syncing && !cast.shotInFlight)
                    TextButton(
                      onPressed: cast.resumeGame,
                      child: const Text('Spielstand abgleichen'),
                    ),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                    children: [
                      IconButton(
                        tooltip: 'Kamera',
                        onPressed: enabled ? () => cast.cycleCamera() : null,
                        icon: const Icon(Icons.videocam_outlined),
                      ),
                      IconButton(
                        tooltip: 'Grün lesen',
                        isSelected: cast.greenGrid,
                        onPressed: enabled
                            ? () => cast.toggleGreenGrid()
                            : null,
                        icon: const Icon(Icons.grid_on),
                      ),
                      if (!_isShortGame) _spinPicker(enabled),
                      Flexible(
                        child: TextButton.icon(
                          onPressed: cast.shotInFlight || swinging
                              ? null
                              : cast.scorecardOpen
                              ? () => cast.toggleScorecard(false)
                              : _scorecard,
                          icon: const Icon(Icons.scoreboard_outlined),
                          label: Text(
                            cast.scorecardOpen ? 'Schließen' : 'Scorekarte',
                          ),
                        ),
                      ),
                    ],
                  ),
                  _clubPicker(enabled),
                  const SizedBox(height: 6),
                  _aim(enabled),
                  SizedBox(
                    height: MediaQuery.sizeOf(context).height < 650 ? 10 : 20,
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _AimRulerPainter extends CustomPainter {
  const _AimRulerPainter({
    required this.offsetDeg,
    required this.isPutt,
    required this.mutedColor,
    required this.pointerColor,
  });

  final double offsetDeg;
  final bool isPutt;
  final Color mutedColor;
  final Color pointerColor;

  @override
  void paint(Canvas canvas, Size size) {
    final halfSpan = isPutt ? 8.0 : 20.0;
    final minor = isPutt ? 0.5 : 1.0;
    final majorEvery = isPutt ? 4 : 5;
    final cx = size.width * 0.5;
    final cy = size.height * 0.5;
    final pxPerDeg = cx / halfSpan;

    final minVisible = offsetDeg - halfSpan;
    final maxVisible = offsetDeg + halfSpan;
    final firstIdx = (minVisible / minor).ceil();
    final lastIdx = (maxVisible / minor).floor();

    final tickPaint = Paint()..strokeCap = StrokeCap.round;

    for (var i = firstIdx; i <= lastIdx; i++) {
      final deg = i * minor;
      final wrappedDeg = ((deg + 180) % 360 + 360) % 360 - 180;
      final x = cx + (deg - offsetDeg) * pxPerDeg;
      final isPin = wrappedDeg.abs() < 1e-6;
      final isMajor = i % majorEvery == 0;

      final h = isPin
          ? 30.0
          : isMajor
          ? 22.0
          : 11.0;
      tickPaint
        ..strokeWidth = isPin ? 2.2 : 1.1
        ..color = isPin
            ? const Color(0xffffe066)
            : mutedColor.withValues(alpha: isMajor ? 0.9 : 0.45);
      canvas.drawLine(
        Offset(x, cy - h * 0.5),
        Offset(x, cy + h * 0.5),
        tickPaint,
      );
    }

    // Fixed center aim indicator needle
    final needlePaint = Paint()
      ..color = pointerColor
      ..strokeWidth = 3.5
      ..strokeCap = StrokeCap.round;
    canvas.drawLine(Offset(cx, cy - 16), Offset(cx, cy + 16), needlePaint);
  }

  @override
  bool shouldRepaint(_AimRulerPainter old) =>
      old.offsetDeg != offsetDeg || old.isPutt != isPutt;
}
