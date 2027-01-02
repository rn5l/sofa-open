import 'dart:async';
import 'dart:convert';

import 'package:material_ui/material_ui.dart';

import 'cast_transport.dart';

const defaultCastAppId = String.fromEnvironment(
  'CAST_APP_ID',
  defaultValue: '235C7E4E',
);
const castChannel = 'urn:x-cast:us.ludewig.sofaopen.game';
const castAppIdPrefKey = 'cast-app-id';
const defaultTvQuality = 'medium';
const tvQualityPrefKey = 'tv-graphics-quality';

class TvQualityPreset {
  const TvQualityPreset({
    required this.id,
    required this.label,
    required this.subtitle,
    required this.res,
    required this.fps,
  });

  final String id;
  final String label;
  final String subtitle;
  final int res;
  final int fps;
}

const tvQualityPresets = <TvQualityPreset>[
  TvQualityPreset(
    id: 'low',
    label: 'Niedrig',
    subtitle: '720p · 60 fps · einfache Bäume (für ältere TVs)',
    res: 720,
    fps: 60,
  ),
  TvQualityPreset(
    id: 'medium',
    label: 'Mittel',
    subtitle: '1080p · 60 fps · Standard (empfohlen)',
    res: 1080,
    fps: 60,
  ),
  TvQualityPreset(
    id: 'high',
    label: 'Hoch',
    subtitle: '1080p · Desktop-Grafik mit PBR & Reflexionen',
    res: 1080,
    fps: 60,
  ),
];

String normalizeTvQuality(String? raw) {
  switch (raw?.trim().toLowerCase()) {
    case 'low':
    case 'tv':
      return 'low';
    case 'high':
      return 'high';
    default:
      return defaultTvQuality;
  }
}

class CastAppPreset {
  const CastAppPreset({
    required this.id,
    required this.name,
    required this.subtitle,
  });

  final String id;
  final String name;
  final String subtitle;
}

const castAppPresets = <CastAppPreset>[
  CastAppPreset(
    id: '235C7E4E',
    name: 'SofaOpen (Live)',
    subtitle: 'sofaopen.ludewig.us · 235C7E4E',
  ),
  CastAppPreset(
    id: '8BF2C0C8',
    name: 'SwingClub (Lokal)',
    subtitle: 'Zuhause (Lokal) · 8BF2C0C8',
  ),
  CastAppPreset(
    id: 'FE776A46',
    name: 'SwingClubParents (Eltern)',
    subtitle: 'Eltern (Lokal) · FE776A46',
  ),
];

final _validCastAppId = RegExp(r'^[A-Z0-9]{6,16}$');

String normalizeCastAppId(String? raw) {
  final candidate = raw?.trim().toUpperCase() ?? '';
  if (_validCastAppId.hasMatch(candidate)) return candidate;
  return defaultCastAppId;
}

const playerPalette = [
  '#38bdf8',
  '#f472b6',
  '#fbbf24',
  '#34d399',
  '#fb923c',
  '#a78bfa',
  '#f87171',
  '#a3e635',
];

class PlayerScoreSummary {
  const PlayerScoreSummary({
    required this.name,
    required this.colorHex,
    required this.holeStrokes,
    required this.holed,
    required this.totalStrokes,
    required this.relPar,
    this.handicap,
    this.tee,
    this.stableford,
    this.scores = const [],
  });

  final String name;
  final String colorHex;
  final int holeStrokes;
  final bool holed;
  final int totalStrokes;
  final String relPar;
  final int? handicap;
  final String? tee;
  final int? stableford;
  final List<int?> scores;
}

/// Bidirectional Google Cast bridge shared across Play Mode and SensorLab.
class CastGameBridge extends ChangeNotifier {
  CastGameBridge({
    String? initialAppId,
    String? initialTvQuality,
    CastTransport? transport,
  }) : _appId = normalizeCastAppId(initialAppId),
       _tvQuality = normalizeTvQuality(initialTvQuality),
       _transport = transport ?? createDefaultCastTransport();

  final CastTransport _transport;
  String _appId;
  String _tvQuality;

  String get appId => _appId;
  bool get sdkConfigured => _transport.sdkConfigured;
  bool get isWebRelay => _transport.isWebRelay;
  String? get roomCode => _transport.roomCode;
  String get tvQuality => _tvQuality;

  TvQualityPreset get tvQualityPreset => tvQualityPresets.firstWhere(
    (preset) => preset.id == _tvQuality,
    orElse: () => tvQualityPresets[1],
  );

  String get tvQualityLabel => tvQualityPreset.label;

  void setTvQuality(String value) {
    final next = normalizeTvQuality(value);
    if (next == _tvQuality) return;
    _tvQuality = next;
    notifyListeners();
  }

  String get appLabel {
    for (final preset in castAppPresets) {
      if (preset.id == _appId) return '${preset.name} · $_appId';
    }
    return 'Benutzerdefiniert · $_appId';
  }

  /// Updates the active Cast App ID. Returns true when the native Cast SDK
  /// singleton is already initialized and an app restart is required.
  bool setAppId(String value) {
    final candidate = value.trim().toUpperCase();
    if (!_validCastAppId.hasMatch(candidate)) {
      throw ArgumentError('Ungültige Cast-App-ID: $value');
    }
    _appId = candidate;
    notifyListeners();
    return _transport.sdkConfigured;
  }

  StreamSubscription<CastConnectionPhase>? _sessionSub;
  StreamSubscription<String>? _messageSub;
  Timer? _launchTimeout;
  Timer? _shotSafetyTimer;

  bool initialized = false;
  bool busy = false;
  bool connected = false;
  bool shotInFlight = false;
  bool gameActive = false;
  bool readyForShot = false;
  bool syncing = false;
  int turnId = 0;
  int? _shotRevision;
  int _syncMinRevision = 0;
  int _syncFromTurnId = 0;
  bool _allowTurnReset = false;
  bool _expectSnapshot = false;
  bool _expectClose = false;
  bool _requireNewTurn = false;
  int _lastAppliedStateRev = 0;
  int _latestSentStateRev = 0;
  Timer? _syncTimeout;
  bool starting = false;
  Map<String, dynamic>? checkpoint;
  bool get canPause =>
      connected &&
      gameActive &&
      !syncing &&
      !shotInFlight &&
      !roundComplete &&
      (readyForShot || holeComplete) &&
      checkpoint != null;
  Timer? _trailingState;
  double? carryPower, totalPower, carryDistance, totalDistance;
  double elevationDelta = 0, windRelativeDeg = 0, aimOffsetDeg = 0;
  String spinMode = 'normal';
  bool get canShoot =>
      connected &&
      gameActive &&
      readyForShot &&
      !syncing &&
      !shotInFlight &&
      !holeComplete &&
      !scorecardOpen &&
      !holed;

  void _resetSyncTracking() {
    starting = false;
    checkpoint = null;
    _syncMinRevision = 0;
    _syncFromTurnId = 0;
    _allowTurnReset = false;
    _expectSnapshot = false;
    _expectClose = false;
    _requireNewTurn = false;
    _lastAppliedStateRev = 0;
    _latestSentStateRev = 0;
  }

  void _awaitGame({
    bool launch = false,
    bool allowTurnReset = false,
    bool expectSnapshot = false,
    bool expectClose = false,
    bool requireNewTurn = false,
  }) {
    _trailingState?.cancel();
    _syncMinRevision = _revision + 1;
    _syncFromTurnId = turnId;
    _allowTurnReset = allowTurnReset;
    _expectSnapshot = expectSnapshot;
    _expectClose = expectClose;
    _requireNewTurn = requireNewTurn;
    starting = launch;
    if (launch) status = 'Runde wird gestartet …';
    syncing = true;
    readyForShot = false;
    _syncTimeout?.cancel();
    _syncTimeout = Timer(Duration(seconds: launch ? 60 : 15), () {
      if (launch && connected) {
        // Never repeat start: the receiver may already have created the round.
        status = 'Spielstand wird abgeglichen …';
        unawaited(resumeGame());
        return;
      }
      syncing = false;
      _allowTurnReset = false;
      _expectSnapshot = false;
      _expectClose = false;
      _requireNewTurn = false;
      status = 'TV antwortet nicht · erneut verbinden';
      notifyListeners();
    });
    notifyListeners();
  }

  Future<void> resumeGame() async {
    if (!connected) return;
    _awaitGame(allowTurnReset: true, expectSnapshot: true);
    await sendCommand('resume');
  }

  Future<void> endGame() async {
    if (shotInFlight) return;
    _awaitGame(expectClose: true);
    await sendCommand('close');
  }

  String? pendingDevice;
  String status = 'TV verbinden';

  /// Called once each time a Cast session transitions into connected.
  VoidCallback? onConnected;

  // Live telemetry echoed from the TV Web Receiver
  int hole = 1;
  int holeCount = 9;
  int courseHoleCount = 9;
  String courseId = 'dortmund';
  int roundHole = 1;
  int roundStart = 1;

  int courseHoleAt(int index) => (roundStart - 1 + index) % courseHoleCount + 1;

  String courseName = 'Golfrange Dortmund';
  String holeName = 'Golfrange Dortmund';
  int par = 4;
  double distanceM = 0;
  String lie = 'tee';
  double get swingLimit => lie == 'bunker'
      ? 0.5
      : lie == 'rough'
      ? 0.75
      : 1;
  double swingLimitFor(String? clubId) =>
      lie == 'rough' && clubId == 'chip' ? 1 : swingLimit;
  bool canPlayClub(String id) {
    if (id == 'driver') return lie == 'tee' && strokes == 0;
    return !(lie == 'bunker' && id == '3w');
  }

  int strokes = 0;
  bool holed = false;
  bool holeComplete = false;
  bool roundComplete = false;
  int playerIdx = 0;
  int playerCount = 1;
  String playerName = 'Player 1';
  String playerColor = '#38bdf8';
  String playerRelPar = 'E';
  String? lastScoreLabel;
  String? lastHazard;
  double windSpeed = 0;
  String? tvClubId;
  double effectiveMaxM = 225;
  String cameraMode = 'address';
  bool greenGrid = false;
  bool scorecardOpen = false;
  String tee = 'men';
  List<PlayerScoreSummary> playersSummary = const [];

  // SensorLab ack tracking
  int labAck = -1;

  int _revision = 0;
  final Stopwatch _throttleClock = Stopwatch()..start();
  int _lastStateSentMs = -200;

  Future<void> autoConnectIfAvailable() async {
    if (!isWebRelay) return;
    await _configure();
    await _transport.autoConnectIfAvailable();
  }

  Future<void> _configure() async {
    if (initialized) return;
    await _transport.configure(_appId, castChannel);

    _sessionSub = _transport.connectionStream.listen((phase) {
      final wasConnected = connected;
      final online = phase == CastConnectionPhase.connected;
      if (online) {
        _launchTimeout?.cancel();
        pendingDevice = null;
      }
      connected = online;
      if (!online) {
        _trailingState?.cancel();
        _syncTimeout?.cancel();
        gameActive = syncing = readyForShot = false;
        _resetSyncTracking();
        _clearShotInFlight();
        holeComplete = false;
        roundComplete = false;
      }
      status = online
          ? (isWebRelay && roomCode != null
                ? 'Raum $roomCode verbunden'
                : 'TV verbunden')
          : phase == CastConnectionPhase.connecting
          ? 'TV verbindet …'
          : 'TV verbinden';
      notifyListeners();
      if (online && !wasConnected) {
        unawaited(resumeGame());
        onConnected?.call();
      }
    });

    _messageSub = _transport.messageStream.listen((message) {
      try {
        final data = jsonDecode(message);
        if (data is! Map<String, dynamic>) return;

        if (data['ack'] is int) {
          labAck = data['ack'] as int;
          notifyListeners();
          return;
        }

        acceptGameMessage(data);
      } on FormatException {
        return;
      }
    });

    initialized = true;
  }

  void acceptGameMessage(Map<String, dynamic> data) {
    if (!connected || !data.containsKey('golfGame')) return;
    final type = data['type'];
    final revision = data['golfGame'];
    if (revision is! int) return;
    final incomingTurn = (data['turnId'] is num)
        ? (data['turnId'] as num).toInt()
        : null;

    if (type == 'loading' || type == 'invalidSave') {
      if (!starting || !syncing || revision != _syncMinRevision) return;
      if (type == 'invalidSave') {
        _syncTimeout?.cancel();
        starting = syncing = false;
        status = 'Spielstand nicht kompatibel';
      } else {
        status = 'Golfplatz wird auf dem TV geladen …';
      }
      notifyListeners();
      return;
    }
    if (type == 'idle' || type == 'closed') {
      if (starting && revision < _syncMinRevision) return;
      if (syncing &&
          !_expectSnapshot &&
          !_expectClose &&
          revision > 0 &&
          revision < _syncMinRevision) {
        return;
      }
      _syncTimeout?.cancel();
      gameActive = readyForShot = syncing = false;
      holeComplete = roundComplete = scorecardOpen = false;
      turnId = 0;
      _resetSyncTracking();
      _clearShotInFlight();
      status = 'TV verbunden';
      notifyListeners();
      return;
    }
    if (type == 'started') return;
    if (type == 'invalid' || type == 'busy' || type == 'timeout') {
      if (_shotRevision == null || revision == _shotRevision) {
        unawaited(resumeGame());
      }
      return;
    }
    if (data['readyForShot'] is! bool) return;

    if (syncing) {
      if (_expectClose) return;
      if (_expectSnapshot) {
        if (type != 'snapshot') return;
        if (revision > 0 && revision < _syncMinRevision) return;
      } else {
        if (revision == 0 || revision < _syncMinRevision) return;
        if (_requireNewTurn &&
            incomingTurn != null &&
            incomingTurn <= _syncFromTurnId) {
          return;
        }
        if (!_allowTurnReset && incomingTurn != null && incomingTurn < turnId) {
          return;
        }
      }
    } else {
      if (type == 'state' && !gameActive) return;
      if (type == 'complete' &&
          _shotRevision != null &&
          revision != _shotRevision) {
        return;
      }
      if (shotInFlight) {
        if (type == 'state') return;
        if (type == 'turn' &&
            (incomingTurn == null || incomingTurn <= turnId)) {
          return;
        }
        if (type == 'holeComplete' &&
            incomingTurn != null &&
            incomingTurn < turnId) {
          return;
        }
      }
      if (gameActive && incomingTurn != null && incomingTurn < turnId) {
        return;
      }
      if (type == 'state' &&
          revision > 0 &&
          (incomingTurn == null || incomingTurn == turnId)) {
        if (revision < _lastAppliedStateRev || revision < _latestSentStateRev) {
          return;
        }
      }
    }

    if (type == 'complete' ||
        type == 'turn' ||
        type == 'holeComplete' ||
        type == 'snapshot' ||
        type == 'reset') {
      _clearShotInFlight();
    }
    _syncTimeout?.cancel();
    if (starting || incomingTurn != null && incomingTurn != turnId) {
      checkpoint = null;
    }
    final save = data['checkpoint'];
    if (save is Map<String, dynamic> &&
        save['version'] == 1 &&
        save['hole'] == data['hole']) {
      checkpoint = save;
    }
    starting = false;
    syncing = false;
    _allowTurnReset = false;
    _expectSnapshot = false;
    _expectClose = false;
    _requireNewTurn = false;
    if (incomingTurn != null && incomingTurn != turnId) {
      _lastAppliedStateRev = 0;
      _latestSentStateRev = 0;
    }
    if (type == 'state' && revision > 0 && revision > _lastAppliedStateRev) {
      _lastAppliedStateRev = revision;
    }
    gameActive = true;
    shotInFlight = data['inFlight'] == true;
    if (shotInFlight) _watchShot();
    readyForShot = data['readyForShot'] == true;
    turnId = incomingTurn ?? turnId;
    carryPower = (data['carryPower'] as num?)?.toDouble();
    totalPower = (data['totalPower'] as num?)?.toDouble();
    carryDistance = (data['carryDistance'] as num?)?.toDouble();
    totalDistance = (data['totalDistance'] as num?)?.toDouble();
    elevationDelta = (data['elevationDelta'] as num?)?.toDouble() ?? 0;
    windRelativeDeg = (data['windRelativeDeg'] as num?)?.toDouble() ?? 0;
    aimOffsetDeg = (data['aimOffsetDeg'] as num?)?.toDouble() ?? 0;
    spinMode = data['spinMode'] as String? ?? 'normal';
    if (data['hole'] is num) hole = (data['hole'] as num).toInt();
    if (data['holeCount'] is num) {
      holeCount = (data['holeCount'] as num).toInt().clamp(1, 18);
    }
    courseHoleCount = ((data['courseHoleCount'] as num?)?.toInt() ?? 9).clamp(
      1,
      27,
    );
    roundStart = ((data['roundStart'] as num?)?.toInt() ?? 1).clamp(
      1,
      courseHoleCount,
    );
    roundHole = ((data['roundHole'] as num?)?.toInt() ?? hole).clamp(
      1,
      holeCount,
    );
    if (data['courseName'] is String) courseName = data['courseName'] as String;
    if (data['courseId'] is String) {
      courseId = data['courseId'] as String;
    } else if (courseHoleCount == 27) {
      courseId = 'castrop';
    } else if (courseName.contains('Morsum')) {
      courseId = 'morsum';
    } else if (courseName.contains('Norderney')) {
      courseId = 'norderney';
    } else if (courseName.contains('Westerwinkel')) {
      courseId = 'westerwinkel';
    } else if (courseName.contains('Sylt')) {
      courseId = 'sylt';
    } else if (courseName.contains('Pebble')) {
      courseId = 'pebble-beach';
    } else {
      courseId = 'dortmund';
    }
    if (data['holeName'] is String) holeName = data['holeName'] as String;
    if (data['par'] is num) par = (data['par'] as num).toInt();
    if (data['distance'] is num) {
      distanceM = (data['distance'] as num).toDouble();
    }
    if (data['lie'] is String) lie = data['lie'] as String;
    if (data['strokes'] is num) strokes = (data['strokes'] as num).toInt();
    if (data['holed'] is bool) holed = data['holed'] as bool;
    if (data['holeComplete'] is bool) {
      holeComplete = data['holeComplete'] as bool;
    } else if (type == 'holeComplete') {
      holeComplete = true;
    }
    if (data['roundComplete'] is bool) {
      roundComplete = data['roundComplete'] as bool;
    }
    if (data['playerIdx'] is num) {
      playerIdx = (data['playerIdx'] as num).toInt();
    }
    if (data['playerCount'] is num) {
      playerCount = (data['playerCount'] as num).toInt().clamp(
        1,
        playerPalette.length,
      );
    }
    if (data['playerName'] is String) {
      playerName = data['playerName'] as String;
    }
    if (data['playerColor'] is String) {
      playerColor = data['playerColor'] as String;
    }
    if (data['playerRelPar'] is String) {
      playerRelPar = data['playerRelPar'] as String;
    }
    if (data['scoreLabel'] is String) {
      lastScoreLabel = data['scoreLabel'] as String;
    } else if (type == 'reset' || (type == 'state' && !holeComplete)) {
      lastScoreLabel = null;
    }
    if (data['hazard'] is String) {
      lastHazard = data['hazard'] as String;
    } else if (type == 'started' || type == 'reset' || type == 'turn') {
      lastHazard = null;
    }
    if (data['windSpeed'] is num) {
      windSpeed = (data['windSpeed'] as num).toDouble();
    }
    if (data['clubId'] is String) tvClubId = data['clubId'] as String;
    if (data['effectiveMaxM'] is num) {
      effectiveMaxM = (data['effectiveMaxM'] as num).toDouble();
    }
    if (data['cameraMode'] is String) {
      cameraMode = data['cameraMode'] as String;
    }
    if (data['greenGrid'] is bool) {
      greenGrid = data['greenGrid'] as bool;
    }
    if (data['scorecardOpen'] is bool) {
      scorecardOpen = data['scorecardOpen'] as bool;
    }
    if (data['tee'] is String) {
      tee = data['tee'] as String;
    }
    if (data['players'] is List) {
      final parsed = <PlayerScoreSummary>[];
      for (final item in data['players'] as List) {
        if (item is Map<String, dynamic>) {
          parsed.add(
            PlayerScoreSummary(
              handicap: (item['handicap'] as num?)?.toInt(),
              tee: item['tee'] is String ? item['tee'] as String : null,
              stableford: (item['stableford'] as num?)?.toInt(),
              scores: (item['scores'] as List? ?? const [])
                  .map((s) => (s as num?)?.toInt())
                  .toList(),
              name: (item['name'] as String?) ?? 'Spieler',
              colorHex: (item['color'] as String?) ?? '#38bdf8',
              holeStrokes: (item['holeStrokes'] as num?)?.toInt() ?? 0,
              holed: item['holed'] == true,
              totalStrokes: (item['totalStrokes'] as num?)?.toInt() ?? 0,
              relPar: (item['relPar'] as String?) ?? 'E',
            ),
          );
        }
      }
      playersSummary = parsed;
    }

    status = 'TV · Loch $hole (Par $par)';
    notifyListeners();
  }

  void _watchShot() {
    _shotSafetyTimer?.cancel();
    _shotSafetyTimer = Timer(const Duration(seconds: 28), () {
      if (shotInFlight) unawaited(resumeGame());
    });
  }

  void _clearShotInFlight() {
    _shotSafetyTimer?.cancel();
    _shotSafetyTimer = null;
    _shotRevision = null;
    shotInFlight = false;
  }

  /// Manual recovery escape hatch if a TV reply is lost over Wi-Fi.
  void clearShotLock() {
    if (shotInFlight) unawaited(resumeGame());
  }

  Future<void> chooseDevice(BuildContext context) async {
    if (busy) return;
    busy = true;
    notifyListeners();
    try {
      final disconnectRequested = connected;
      await _configure();
      if (connected && !disconnectRequested) return;
      if (!context.mounted) return;
      final launchedName = await _transport.chooseAndConnect(
        context,
        appId: _appId,
        channel: castChannel,
        connected: connected,
        onBeforeDisconnect: () => sendCommand('close'),
      );
      if (launchedName == null) return;
      if (launchedName.isEmpty) {
        pendingDevice = null;
        status = 'TV-Start fehlgeschlagen';
        notifyListeners();
        return;
      }
      if (!connected) {
        pendingDevice = launchedName;
        status = 'TV wird gestartet …';
        notifyListeners();
        _launchTimeout?.cancel();
        _launchTimeout = Timer(const Duration(seconds: 15), () {
          if (pendingDevice != null) {
            pendingDevice = null;
            status = 'TV-Start fehlgeschlagen';
            notifyListeners();
          }
        });
      }
    } catch (e) {
      status = isWebRelay ? 'Verbindungsfehler' : 'Cast-Fehler';
      notifyListeners();
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('Verbindung: $e')));
      }
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  Future<void> sendCommand(
    String command, [
    Map<String, dynamic> extra = const {},
  ]) async {
    if (!connected) return;
    _revision++;
    final payload = <String, dynamic>{
      'golfGame': command,
      'revision': _revision,
      ...extra,
    };
    try {
      await _transport
          .sendMessage(castChannel, jsonEncode(payload))
          .timeout(const Duration(seconds: 3));
    } catch (_) {
      if (command == 'start' || command == 'restore') {
        // A slow platform-channel response doesn't imply that Cast lost the message.
        return;
      }
      if (connected && command != 'state' && command != 'music') {
        _syncTimeout?.cancel();
        syncing = false;
        readyForShot = false;
        status = 'TV antwortet nicht · erneut verbinden';
        notifyListeners();
        if (command == 'shot') unawaited(resumeGame());
      }
    }
  }

  Future<void> startGame({
    Map<String, dynamic>? savedRound,
    String course = 'dortmund',
    int roundLength = 9,
    bool music = true,
    required int hole,
    int players = 1,
    List<String>? playerNames,
    List<String>? playerColors,
    List<int>? playerHandicaps,
    List<String>? playerTees,
    String tee = 'men',
    bool bench = false,
    String theme = 'sunlit',
  }) {
    if (!connected || shotInFlight || syncing) return Future.value();
    _awaitGame(allowTurnReset: true, launch: true);
    holeComplete = false;
    roundComplete = false;
    lastScoreLabel = null;
    lastHazard = null;
    _clearShotInFlight();
    notifyListeners();
    final preset = tvQualityPreset;
    return sendCommand(savedRound == null ? 'start' : 'restore', {
      'checkpoint': ?savedRound,
      if (savedRound == null) 'course': course,
      if (savedRound == null) 'roundLength': roundLength,
      'music': music,
      'hole': hole,
      'players': players,
      'playerNames': ?playerNames,
      'playerColors': ?playerColors,
      'playerHandicaps': ?playerHandicaps,
      'playerTees': ?playerTees,
      'tee': (playerTees != null && playerTees.isNotEmpty)
          ? playerTees.first
          : tee,
      'bench': bench,
      'theme': theme,
      'quality': preset.id,
      'res': preset.res,
      'fps': preset.fps,
    });
  }

  Future<void> selectHole(int targetHole) {
    if (!connected || shotInFlight || syncing) return Future.value();
    _awaitGame(requireNewTurn: true);
    holeComplete = false;
    roundComplete = false;
    lastScoreLabel = null;
    lastHazard = null;
    notifyListeners();
    return sendCommand('selectHole', {'hole': targetHole});
  }

  Future<void> nextHole() {
    if (!connected || shotInFlight || syncing) return Future.value();
    _awaitGame(requireNewTurn: true);
    holeComplete = false;
    roundComplete = false;
    lastScoreLabel = null;
    lastHazard = null;
    notifyListeners();
    return sendCommand('nextHole');
  }

  Future<void> resetHole() {
    if (!connected || shotInFlight || syncing) return Future.value();
    _awaitGame(requireNewTurn: true);
    holeComplete = false;
    roundComplete = false;
    lastScoreLabel = null;
    lastHazard = null;
    notifyListeners();
    return sendCommand('reset');
  }

  Future<void> cycleCamera([String? mode]) =>
      sendCommand('camera', {'cameraMode': ?mode});

  Future<void> toggleGreenGrid([bool? enabled]) =>
      sendCommand('greenGrid', {'greenGrid': ?enabled});

  Future<void> toggleScorecard([bool? open]) =>
      sendCommand('scorecard', {'scorecard': ?open});

  void sendLiveState({
    required String clubId,
    required double aimOffsetDeg,
    String? spinMode,
    double? liveBackswing,
    double? liveFaceDeg,
    double? liveSideSpin,
    String? practiceSwing,
    required String hint,
    String? theme,
  }) {
    if (!canShoot) return;
    final turn = turnId;
    void flush() {
      if (!canShoot || turn != turnId) return;
      _lastStateSentMs = _throttleClock.elapsedMilliseconds;
      _latestSentStateRev = _revision + 1;
      unawaited(
        sendCommand('state', {
          'turnId': turn,
          'clubId': clubId,
          'aimOffsetDeg': aimOffsetDeg,
          'spinMode': ?spinMode,
          'liveBackswing': liveBackswing,
          'liveFaceDeg': ?liveFaceDeg,
          'liveSideSpin': ?liveSideSpin,
          'practiceSwing': ?practiceSwing,
          'hint': hint,
          'theme': ?theme,
        }),
      );
    }

    _trailingState?.cancel();
    final delay = 40 - (_throttleClock.elapsedMilliseconds - _lastStateSentMs);
    if (delay <= 0) {
      flush();
    } else {
      _trailingState = Timer(Duration(milliseconds: delay), flush);
    }
  }

  Future<void> sendShot({
    required String clubId,
    required double power,
    required double deviationDeg,
    required double sideSpin,
    String? spinMode,
    double aimOffsetDeg = 0,
  }) async {
    if (!canShoot) return;
    _trailingState?.cancel();
    shotInFlight = true;
    readyForShot = false;
    lastHazard = null;
    _shotRevision = _revision + 1;
    _watchShot();
    notifyListeners();
    await sendCommand('shot', {
      'turnId': turnId,
      'aimOffsetDeg': aimOffsetDeg,
      'shot': {
        'club': clubId,
        'power': power,
        'deviationDeg': deviationDeg,
        'sideSpin': sideSpin,
        'spinMode': ?spinMode,
      },
    });
  }

  Future<void> sendLabSnapshot({
    required int revision,
    required Map<String, dynamic>? shot,
    required String hint,
    double? livePower,
  }) async {
    if (!connected) return;
    final data = {
      'version': 1,
      'revision': revision,
      'hint': hint,
      'livePower': livePower,
      'shot': shot == null
          ? null
          : {
              for (final k in ['club', 'power', 'deviationDeg', 'sideSpin'])
                k: shot[k],
            },
    };
    try {
      await _transport
          .sendMessage(castChannel, jsonEncode(data))
          .timeout(const Duration(seconds: 3));
    } catch (_) {
      // Timer retries the latest snapshot after a transport interruption.
    }
  }

  @override
  void dispose() {
    _launchTimeout?.cancel();
    _shotSafetyTimer?.cancel();
    _syncTimeout?.cancel();
    _trailingState?.cancel();
    _sessionSub?.cancel();
    _messageSub?.cancel();
    _transport.dispose();
    super.dispose();
  }
}
