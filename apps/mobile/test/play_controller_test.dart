import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:swing/swing.dart';
import 'package:sofa_open/app_updater.dart';
import 'package:sofa_open/cast_game_bridge.dart';
import 'package:sofa_open/cast_transport.dart';
import 'package:sofa_open/motion.dart';
import 'package:sofa_open/putt_power.dart';
import 'package:sofa_open/play_controller_page.dart';
import 'package:sofa_open/swipe_shot_pad.dart';

class _MockCastBridge extends CastGameBridge {
  final List<String> sentCommands = [];
  final List<Map<String, dynamic>> sentPayloads = [];

  @override
  Future<void> sendCommand(
    String command, [
    Map<String, dynamic> extra = const {},
  ]) async {
    sentCommands.add(command);
    sentPayloads.add({'command': command, ...extra});
  }
}

class _FakeWebTransport implements CastTransport {
  final _conn = StreamController<CastConnectionPhase>.broadcast();
  final _msgs = StreamController<String>.broadcast();
  final List<String> sent = [];
  String? code;
  bool autoConnected = false;

  @override
  bool get isWebRelay => true;
  @override
  bool get sdkConfigured => false;
  @override
  String? get roomCode => code;
  @override
  Stream<CastConnectionPhase> get connectionStream => _conn.stream;
  @override
  Stream<String> get messageStream => _msgs.stream;

  @override
  Future<void> configure(String appId, String channel) async {}

  @override
  Future<void> autoConnectIfAvailable() async {
    autoConnected = true;
    code = '4821';
    _conn.add(CastConnectionPhase.connected);
  }

  @override
  Future<String?> chooseAndConnect(
    BuildContext context, {
    required String appId,
    required String channel,
    required bool connected,
    required Future<void> Function() onBeforeDisconnect,
  }) async => 'Raum 4821';

  @override
  Future<void> sendMessage(String channel, String jsonPayload) async {
    sent.add(jsonPayload);
  }

  void emitHostMessage(String json) => _msgs.add(json);
  void emitDisconnect() => _conn.add(CastConnectionPhase.disconnected);

  @override
  void dispose() {
    _conn.close();
    _msgs.close();
  }
}

void main() {
  testWidgets('Castrop C–A continues from hole 27 to hole 1', (tester) async {
    final tv = _MockCastBridge()..connected = true;
    addTearDown(tv.dispose);
    await tv.startGame(course: 'castrop', hole: 19, roundLength: 18);
    expect(tv.sentPayloads.single['course'], 'castrop');
    expect(tv.sentPayloads.single['hole'], 19);
    tv.acceptGameMessage({
      'golfGame': 1, 'type': 'state', 'turnId': 2, 'readyForShot': true,
      'courseHoleCount': 27, 'roundStart': 19, 'holeCount': 18,
      'hole': 1, 'roundHole': 10,
    });
    expect(tv.courseHoleAt(8), 27);
    expect(tv.courseHoleAt(9), 1);
    expect(tv.courseHoleAt(17), 9);
  });

  testWidgets('Pebble Beach and Sylt are selectable and preserve courseId', (tester) async {
    final tv = _MockCastBridge()..connected = true;
    addTearDown(tv.dispose);
    await tester.pumpWidget(MaterialApp(home: PlayControllerPage(cast: tv)));
    await tester.pumpAndSettle();

    // Open course picker
    await tester.tap(find.byTooltip('Golfplatz wählen'));
    await tester.pumpAndSettle();
    expect(find.text('Pebble Beach Golf Links'), findsOneWidget);
    expect(find.text('Marine Golf Club Sylt'), findsOneWidget);
    expect(find.text('Golfclub Morsum auf Sylt'), findsOneWidget);
    expect(find.text('Golf-Club Norderney'), findsOneWidget);
    expect(find.text('Golfclub Wasserschloss Westerwinkel'), findsOneWidget);

    // Select Sylt -> defaults to 18 holes & labels B1..B9 / A1..A9
    await tester.ensureVisible(find.text('Marine Golf Club Sylt'));
    await tester.tap(find.text('Marine Golf Club Sylt'));
    await tester.pumpAndSettle();
    expect(find.text('Loch B1'), findsWidgets);

    // Start Sylt & verify snapshot preserves explicit courseId (and fallback from courseName)
    await tv.startGame(course: 'sylt', hole: 1, roundLength: 18);
    expect(tv.sentPayloads.last['course'], 'sylt');
    tv.acceptGameMessage({
      'golfGame': 1, 'type': 'state', 'turnId': 2, 'readyForShot': true,
      'courseHoleCount': 18, 'courseId': 'sylt', 'courseName': 'Marine Golf Club Sylt',
      'roundStart': 1, 'holeCount': 18, 'hole': 10, 'roundHole': 10,
    });
    expect(tv.courseId, 'sylt');
    tv.acceptGameMessage({
      'golfGame': 1, 'type': 'state', 'turnId': 3, 'readyForShot': true,
      'courseHoleCount': 18, 'courseName': 'Pebble Beach Golf Links',
      'roundStart': 1, 'holeCount': 18, 'hole': 7, 'roundHole': 7,
    });
    expect(tv.courseId, 'pebble-beach');
    tv.acceptGameMessage({
      'golfGame': 1, 'type': 'state', 'turnId': 4, 'readyForShot': true,
      'courseHoleCount': 18, 'courseName': 'Golfclub Morsum auf Sylt',
      'roundStart': 1, 'holeCount': 18, 'hole': 6, 'roundHole': 6,
    });
    expect(tv.courseId, 'morsum');
    tv.acceptGameMessage({
      'golfGame': 1, 'type': 'state', 'turnId': 5, 'readyForShot': true,
      'courseHoleCount': 9, 'courseName': 'Golf-Club Norderney',
      'roundStart': 1, 'holeCount': 9, 'hole': 1, 'roundHole': 1,
    });
    expect(tv.courseId, 'norderney');
    tv.acceptGameMessage({
      'golfGame': 1, 'type': 'state', 'turnId': 6, 'readyForShot': true,
      'courseHoleCount': 18, 'courseName': 'Golfclub Wasserschloss Westerwinkel',
      'roundStart': 1, 'holeCount': 18, 'hole': 1, 'roundHole': 1,
    });
    expect(tv.courseId, 'westerwinkel');
  });


  testWidgets('Slow start remains locked and accepts delayed response', (tester) async {
    final tv = _MockCastBridge()..connected = true;
    addTearDown(tv.dispose);
    await tv.startGame(hole: 1);
    tv.acceptGameMessage({'golfGame': 1, 'type': 'loading'});
    await tester.pump(const Duration(seconds: 25));
    expect(tv.syncing, isTrue);
    expect(tv.canShoot, isFalse);
    tv.acceptGameMessage({'golfGame': 0, 'type': 'idle'});
    expect(tv.syncing, isTrue);
    tv.acceptGameMessage({'golfGame': 1, 'type': 'state', 'turnId': 2, 'readyForShot': true});
    expect(tv.canShoot, isTrue);
    expect(tv.sentCommands, ['start']);
  });

  testWidgets('Cold start retries only the snapshot after one minute', (tester) async {
    final tv = _MockCastBridge()..connected = true;
    addTearDown(tv.dispose);
    await tv.startGame(hole: 1);
    await tester.pump(const Duration(seconds: 61));
    expect(tv.sentCommands, ['start', 'resume']);
    tv.acceptGameMessage({'golfGame': 1, 'type': 'snapshot', 'turnId': 8, 'readyForShot': true});
    expect(tv.canShoot, isTrue);
  });

  test('Putt sensitivity is reduced without limiting full power', () {
    expect(puttPower(0), 0);
    expect(puttPower(0.5), closeTo(0.4125, 0.0001));
    expect(puttPower(1), 1);
  });

  testWidgets('Chip shows stop target without spin in both modes', (tester) async {
    final cast = _MockCastBridge()..connected = true;
    cast.acceptGameMessage({
      'golfGame': 1, 'type': 'snapshot', 'turnId': 1, 'readyForShot': true,
      'clubId': 'chip', 'carryPower': 0.73, 'totalPower': 0.48,
    });
    await tester.pumpWidget(MaterialApp(home: PlayControllerPage(
      cast: cast, source: () => const Stream<Motion>.empty(),
    )));
    expect(find.text('Stopp · 48 %'), findsOneWidget);
    expect(find.text('Spin'), findsNothing);
    await tester.tap(find.text('Schwung'));
    await tester.pump(const Duration(milliseconds: 120));
    expect(find.text('Stopp zur Fahne · ca. 48 %'), findsOneWidget);
    expect(find.text('Spin'), findsNothing);
  });

  test('Live state cannot unlock or duplicate a shot', () async {
    final tv = _MockCastBridge();
    Future<void> hit() =>
        tv.sendShot(clubId: 'driver', power: 0.8, deviationDeg: 0, sideSpin: 0);
    await hit();
    expect(tv.sentCommands, isEmpty);
    tv.connected = true;
    tv.acceptGameMessage({
      'golfGame': 0,
      'type': 'snapshot',
      'readyForShot': true,
      'turnId': 2,
    });
    await hit();
    tv.acceptGameMessage({
      'golfGame': 0,
      'type': 'state',
      'readyForShot': true,
      'turnId': 2,
    });
    await hit();
    expect(tv.sentCommands, ['shot']);
    expect(tv.shotInFlight, isTrue);
    tv.acceptGameMessage({
      'golfGame': 1,
      'type': 'complete',
      'readyForShot': true,
      'turnId': 3,
    });
    expect(tv.canShoot, isTrue);
    tv.dispose();
  });

  test('Rejects stale turn, complete and holeComplete after snapshot and during flight', () async {
    final tv = _MockCastBridge()..connected = true;
    tv.acceptGameMessage({
      'golfGame': 0,
      'type': 'snapshot',
      'readyForShot': true,
      'turnId': 8,
      'playerIdx': 1,
      'playerName': 'Papa',
      'clubId': '7i',
    });
    expect(tv.turnId, 8);
    expect(tv.canShoot, isTrue);

    // Delayed broadcast from turn 7 must not overwrite turn 8
    tv.acceptGameMessage({
      'golfGame': 0,
      'type': 'turn',
      'readyForShot': true,
      'turnId': 7,
      'playerIdx': 0,
      'playerName': 'Malte',
      'clubId': 'driver',
    });
    expect(tv.turnId, 8);
    expect(tv.playerName, 'Papa');
    expect(tv.tvClubId, '7i');

    // Start shot on turn 8
    await tv.sendShot(clubId: '7i', power: 0.75, deviationDeg: 0, sideSpin: 0);
    expect(tv.shotInFlight, isTrue);
    expect(tv.canShoot, isFalse);

    // Older complete, older holeComplete, and delayed turn(8) must not clear flight lock
    tv.acceptGameMessage({
      'golfGame': 1,
      'type': 'complete',
      'readyForShot': true,
      'turnId': 7,
      'clubId': 'driver',
    });
    expect(tv.shotInFlight, isTrue);
    expect(tv.canShoot, isFalse);

    tv.acceptGameMessage({
      'golfGame': 0,
      'type': 'holeComplete',
      'readyForShot': false,
      'turnId': 7,
    });
    expect(tv.shotInFlight, isTrue);
    expect(tv.holeComplete, isFalse);

    tv.acceptGameMessage({
      'golfGame': 0,
      'type': 'turn',
      'readyForShot': true,
      'turnId': 8,
    });
    expect(tv.shotInFlight, isTrue);
    expect(tv.canShoot, isFalse);

    // Matching complete on turn 9 resolves flight
    tv.acceptGameMessage({
      'golfGame': 1,
      'type': 'complete',
      'readyForShot': true,
      'turnId': 9,
    });
    expect(tv.shotInFlight, isFalse);
    expect(tv.canShoot, isTrue);
    expect(tv.turnId, 9);
    tv.dispose();
  });

  test('Allows turn reset on start/resume, keeps latest same-turn state, and blocks old state during nextHole', () async {
    final tv = _MockCastBridge()..connected = true;
    tv.acceptGameMessage({
      'golfGame': 0,
      'type': 'snapshot',
      'readyForShot': true,
      'turnId': 8,
      'clubId': 'pw',
    });
    expect(tv.turnId, 8);

    // Same-turn out-of-order state replies: rev 6 then rev 5 -> keep rev 6 aim/club
    tv.acceptGameMessage({
      'golfGame': 6,
      'type': 'state',
      'readyForShot': true,
      'turnId': 8,
      'clubId': '9i',
      'aimOffsetDeg': 12.5,
    });
    tv.acceptGameMessage({
      'golfGame': 5,
      'type': 'state',
      'readyForShot': true,
      'turnId': 8,
      'clubId': 'pw',
      'aimOffsetDeg': -3.0,
    });
    expect(tv.tvClubId, '9i');
    expect(tv.aimOffsetDeg, 12.5);

    // nextHole must stay locked if an old state from turn 8 arrives
    await tv.nextHole();
    expect(tv.syncing, isTrue);
    expect(tv.canShoot, isFalse);
    tv.acceptGameMessage({
      'golfGame': 7,
      'type': 'state',
      'readyForShot': true,
      'turnId': 8,
    });
    expect(tv.syncing, isTrue);
    expect(tv.canShoot, isFalse);

    // Real nextHole state on turn 9 unlocks
    tv.acceptGameMessage({
      'golfGame': 8,
      'type': 'state',
      'readyForShot': true,
      'turnId': 9,
      'hole': 2,
    });
    expect(tv.syncing, isFalse);
    expect(tv.canShoot, isTrue);
    expect(tv.turnId, 9);
    expect(tv.hole, 2);

    // Fresh iframe restart via startGame resets turnId back to 1
    await tv.startGame(hole: 1);
    expect(tv.syncing, isTrue);
    tv.acceptGameMessage({
      'golfGame': 9,
      'type': 'state',
      'readyForShot': true,
      'turnId': 1,
      'hole': 1,
    });
    expect(tv.syncing, isFalse);
    expect(tv.turnId, 1);
    expect(tv.canShoot, isTrue);

    // Reject older turn 0 after reset
    tv.acceptGameMessage({
      'golfGame': 0,
      'type': 'turn',
      'readyForShot': false,
      'turnId': 0,
    });
    expect(tv.turnId, 1);
    expect(tv.canShoot, isTrue);
    tv.dispose();
  });
  for (final size in [const Size(320, 568), const Size(430, 932)]) {
    testWidgets('Controller fits $size', (tester) async {
      await tester.binding.setSurfaceSize(size);
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final cast = _MockCastBridge()..connected = true;
      await tester.pumpWidget(
        MaterialApp(
          home: PlayControllerPage(
            cast: cast,
            source: () => const Stream<Motion>.empty(),
          ),
        ),
      );
      expect(tester.takeException(), isNull);
      cast.acceptGameMessage({
        'golfGame': 1,
        'type': 'snapshot',
        'turnId': 1,
        'readyForShot': true,
        'clubId': 'driver',
      });
      await tester.pump();
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('Schwung'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
  testWidgets('SwipeShotPad requires the forward stroke', (
    tester,
  ) async {
    double? shotPower;
    double? shotDev;
    double? shotSpin;
    final previews = <double?>[];

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Center(
            child: SizedBox(
              width: 340,
              height: 360,
              child: SwipeShotPad(
                enabled: true,
                isShortGame: false,
                straightAssist: true,
                targetPowerNorm: 0.65,
                clubShortLabel: '7I',
                effectiveMaxM: 142,
                distanceToPinM: 118,
                onPreview: (power, _) => previews.add(power),
                onShoot: (power, dev, spin) {
                  shotPower = power;
                  shotDev = dev;
                  shotSpin = spin;
                },
              ),
            ),
          ),
        ),
      ),
    );

    final padCenter = tester.getCenter(find.byType(SwipeShotPad));
    final gesture = await tester.startGesture(padCenter);
    await gesture.moveBy(const Offset(45, 95));
    await tester.pump();
    expect(previews.whereType<double>().last, greaterThan(0.3));
    await gesture.up();
    await tester.pump();

    expect(shotPower, isNull);
    expect(previews.last, isNull);
    final forward = await tester.startGesture(padCenter);
    await forward.moveBy(const Offset(45, 95));
    await forward.moveBy(const Offset(-15, -90));
    await forward.up();
    await tester.pump();
    expect(shotPower, isNotNull);
    expect(shotPower!, inInclusiveRange(0.35, 0.9));
    expect(shotDev, 0.0);
    expect(shotSpin, 0.0);
  });

  testWidgets('SwipeShotPad amplifies long-game lateral movement and spin', (
    tester,
  ) async {
    final shots = <(double, double, double)>[];
    for (final (shortGame, assist, dx) in [
      (false, false, 35.0),
      (false, false, -35.0),
      (true, false, 35.0),
      (false, true, 35.0),
    ]) {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Center(
              child: SizedBox(
                width: 340,
                height: 360,
                child: SwipeShotPad(
                  enabled: true,
                  isShortGame: shortGame,
                  straightAssist: assist,
                  targetPowerNorm: null,
                  clubShortLabel: '7I',
                  effectiveMaxM: 142,
                  distanceToPinM: 118,
                  onPreview: (_, _) {},
                  onShoot: (power, dev, spin) => shots.add((power, dev, spin)),
                ),
              ),
            ),
          ),
        ),
      );
      final gesture = await tester.startGesture(
        tester.getCenter(find.byType(SwipeShotPad)),
      );
      await gesture.moveBy(const Offset(10, 95));
      await gesture.moveBy(Offset(dx, -95));
      await tester.pump();
      await gesture.up();
      await tester.pump();
    }
    expect(shots, hasLength(4));
    expect(shots[0].$2, greaterThan(8));
    expect(shots[0].$3, greaterThan(0.45));
    expect(shots[1].$2, closeTo(-shots[0].$2, 0.01));
    expect(shots[1].$3, closeTo(-shots[0].$3, 0.01));
    expect(shots[2].$2.abs(), lessThan(shots[0].$2));
    expect(shots[2].$3, 0);
    expect(shots[3].$2, 0);
    expect(shots[3].$3, 0);
  });

  testWidgets(
    'PlayControllerPage toggles Swipe/Schwung and shows Hole Complete',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(393, 850));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final cast = _MockCastBridge();

      await tester.pumpWidget(
        MaterialApp(
          home: PlayControllerPage(
            cast: cast,
            prefs: prefs,
            source: () => const Stream<Motion>.empty(),
          ),
        ),
      );

      expect(find.text('Sofa Open'), findsOneWidget);
      expect(find.text('Mehr'), findsOneWidget);
      expect(find.byType(SwipeShotPad), findsNothing);
      cast.connected = true;
      cast.acceptGameMessage({'golfGame': 1, 'type': 'idle'});
      await tester.pump();
      expect(cast.sentCommands, isEmpty);
      await tester.ensureVisible(find.text('Runde starten'));
      await tester.tap(find.text('Runde starten'));
      await tester.pump();
      expect(cast.sentCommands, contains('start'));
      cast.acceptGameMessage({
        'golfGame': 2,
        'type': 'state',
        'readyForShot': true,
        'turnId': 1,
        'clubId': 'pt',
        'distance': 3.4,
        'players': [
          {
            'name': 'Malte',
            'totalStrokes': 4,
            'scores': [4, null, null, null, null, null, null, null, null],
          },
        ],
        'totalPower': 0.65,
        'effectiveMaxM': 8,
      });
      await tester.pumpAndSettle();
      expect(find.byType(SwipeShotPad), findsOneWidget);
      expect(find.text('3,40 m'), findsOneWidget);
      expect(find.text('Stopp · 65 %'), findsOneWidget);
      await tester.tap(find.text('Scorekarte'));
      await tester.pumpAndSettle();
      expect(find.text('Golfrange Dortmund · Scorekarte'), findsOneWidget);
      expect(find.textContaining('4 Schläge'), findsOneWidget);
      await tester.tap(find.text('Auf TV anzeigen'));
      await tester.pumpAndSettle();
      expect(cast.sentCommands, contains('scorecard'));
      expect(tester.takeException(), isNull);

      await tester.tap(find.text('Schwung'));
      await tester.pump();
      expect(find.text('Neu kalibrieren'), findsOneWidget);
      expect(find.text('Schlag aktivieren'), findsOneWidget);
      expect(find.text('Stopp zur Fahne · ca. 65 %'), findsOneWidget);

      await tester.tap(find.text('Swipe'));
      await tester.pump();
      expect(find.byType(SwipeShotPad), findsOneWidget);

      // Simulate connected TV Hole Complete state with 2 players
      cast.connected = true;
      cast.playerCount = 2;
      cast.playerName = 'Malte';
      cast.hole = 1;
      cast.par = 4;
      cast.holeComplete = true;
      cast.playersSummary = const [
        PlayerScoreSummary(
          name: 'Malte',
          colorHex: '#38bdf8',
          holeStrokes: 4,
          holed: true,
          totalStrokes: 4,
          relPar: 'E',
        ),
        PlayerScoreSummary(
          name: 'Papa',
          colorHex: '#f472b6',
          holeStrokes: 5,
          holed: true,
          totalStrokes: 5,
          relPar: '+1',
        ),
      ];
      cast.notifyListeners();
      await tester.pump();

      expect(find.text('LOCH 1 BEENDET'), findsOneWidget);
      expect(find.text('Malte'), findsOneWidget);
      expect(find.text('Papa'), findsOneWidget);

      await tester.tap(find.text('Nächstes Loch →'));
      await tester.pump();
      expect(cast.sentCommands, contains('nextHole'));
      cast.acceptGameMessage({
        'golfGame': 3,
        'type': 'state',
        'turnId': 2,
        'readyForShot': true,
      });
      await tester.pump();
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Sensor mode handles calibrated swing, cancel, idle throttling, errors, lifecycle, and lab refresh',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(393, 850));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      SharedPreferences.setMockInitialValues({
        'play-input-mode': 'sensor',
        'reference-right-swing': 120.0,
        'reference-left-putt': 42.0,
      });
      final prefs = await SharedPreferences.getInstance();
      final cast = _MockCastBridge()..connected = true;
      addTearDown(cast.dispose);
      var samples = StreamController<Motion>.broadcast();
      addTearDown(() => samples.close());

      var labVisited = false;
      await tester.pumpWidget(
        MaterialApp(
          home: PlayControllerPage(
            cast: cast,
            prefs: prefs,
            source: () => samples.stream,
            openLab: () async {
              labVisited = true;
              await prefs.setDouble('reference-right-swing', 95.0);
            },
          ),
        ),
      );

      cast.acceptGameMessage({
        'golfGame': 1,
        'type': 'snapshot',
        'turnId': 1,
        'readyForShot': true,
        'clubId': 'driver',
        'distance': 210,
      });
      await tester.pumpAndSettle();

      // Active profile and calibrated reference visible
      expect(find.text('Rechtshand · Schwung · 120° (kalibriert)'), findsOneWidget);

      // Re-open Schwunglabor from in-game menu and verify live refresh without restart
      await tester.tap(find.byType(PopupMenuButton<String>));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Schwunglabor'));
      await tester.pumpAndSettle();
      expect(labVisited, isTrue);
      expect(find.text('Rechtshand · Schwung · 95° (kalibriert)'), findsOneWidget);

      int us = 0;
      void feed(int count, double x) {
        for (var i = 0; i < count; i++) {
          samples.add((
            us: us += 10000,
            gyro: V3(x, 0, 0),
            acceleration: const V3(0, 0, 9.81),
          ));
        }
      }

      // Sensors start automatically; calibrate to ready pose.
      expect(find.text('Neu kalibrieren'), findsOneWidget);
      feed(95, 0);
      feed(30, 1);
      feed(55, 0);
      await tester.pump(const Duration(milliseconds: 120));

      // Idle samples in ready pose must NOT spam live state updates
      final stateCountAfterReady = cast.sentCommands
          .where((c) => c == 'state')
          .length;
      feed(25, 0);
      await tester.pump(const Duration(milliseconds: 120));
      expect(
        cast.sentCommands.where((c) => c == 'state').length,
        stateCountAfterReady,
      );

      // Spin choice is shared by sensor and swipe mode.
      await tester.tap(find.byTooltip('Spin wählen'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Roll'));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(milliseconds: 120));
      expect(
        cast.sentPayloads.lastWhere((p) => p['command'] == 'state')['spinMode'],
        'roll',
      );

      // Arm swing -> club/handedness switching blocked during swing
      await tester.tap(find.text('Schlag aktivieren'));
      await tester.pump(const Duration(milliseconds: 120));
      expect(find.text('Abbrechen'), findsOneWidget);

      // Tapping club next while swinging must not change club
      await tester.tap(find.textContaining('›'));
      await tester.pump();
      expect(find.text('Driver'), findsOneWidget);

      // Backswing updates TV preview, then cancel resets preview to null and fires no shot
      feed(35, 1);
      await tester.pump(const Duration(milliseconds: 120));
      expect(
        cast.sentPayloads.where(
          (p) => p['command'] == 'state' && p['liveBackswing'] != null,
        ),
        isNotEmpty,
      );
      await tester.tap(find.text('Abbrechen'));
      await tester.pump(const Duration(milliseconds: 120));
      expect(cast.sentCommands.where((c) => c == 'shot'), isEmpty);
      expect(
        cast.sentPayloads.lastWhere(
          (p) => p['command'] == 'state',
        )['liveBackswing'],
        isNull,
      );

      // A practice swing is measured and sent to the TV without firing a shot.
      feed(55, 0);
      await tester.pump(const Duration(milliseconds: 120));
      expect(find.text('Probeschwung · bereit'), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 120));
      feed(30, 0);
      feed(70, 1);
      feed(45, -2);
      await tester.pump(const Duration(milliseconds: 120));
      expect(cast.sentCommands.where((c) => c == 'shot'), isEmpty);
      final practice = cast.sentPayloads.lastWhere(
        (p) => p['practiceSwing'] == 'result',
      );
      expect(practice['liveBackswing'], greaterThan(0));
      expect(practice['liveFaceDeg'], isA<double>());
      expect(practice['liveSideSpin'], isA<double>());

      // Returning to the calibrated start pose resets the practice readout cleanly.
      final tilted = const V3(0, 9.81, 0);
      for (var i = 0; i < 40; i++) {
        samples.add((us: us += 10000, gyro: V3.zero, acceleration: tilted));
      }
      await tester.pump(const Duration(milliseconds: 120));
      feed(55, 0);
      await tester.pump(const Duration(milliseconds: 120));
      expect(find.text('Probeschwung · bereit'), findsOneWidget);
      expect(
        cast.sentPayloads.lastWhere((p) => p['command'] == 'state')['practiceSwing'],
        'active',
      );

      final results = cast.sentPayloads.where((p) => p['practiceSwing'] == 'result');
      final firstCount = results.length;
      feed(80, 0);
      feed(70, 1);
      feed(45, -2);
      await tester.pump(const Duration(milliseconds: 120));
      expect(results.length, greaterThan(firstCount));
      expect(cast.sentCommands.where((c) => c == 'shot'), isEmpty);

      // Re-settle address pose, re-arm and execute full calibrated swing -> sends shot with exact bag ID ('driver')
      feed(55, 0);
      await tester.pump(const Duration(milliseconds: 120));
      await tester.tap(find.text('Schlag aktivieren'));
      await tester.pump(const Duration(milliseconds: 120));
      feed(70, 1);
      feed(45, -2);
      await tester.pump(const Duration(milliseconds: 120));

      final shots = cast.sentPayloads
          .where((p) => p['command'] == 'shot')
          .toList();
      expect(shots, hasLength(1));
      expect((shots.single['shot'] as Map)['club'], 'driver');
      expect((shots.single['shot'] as Map)['spinMode'], 'roll');

      // Complete shot & switch to left-handed putter -> verify separate profile reference
      cast.acceptGameMessage({
        'golfGame': 1,
        'type': 'complete',
        'turnId': 2,
        'readyForShot': true,
        'clubId': 'pt',
        'distance': 4.0,
      });
      await tester.pumpAndSettle();

      await tester.tap(find.byType(PopupMenuButton<String>));
      await tester.pumpAndSettle();
      await tester.tap(
        find.ancestor(
          of: find.text('Linkshändig'),
          matching: find.byType(CheckedPopupMenuItem<String>),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Linkshand · Putt · 42° (kalibriert)'), findsOneWidget);

      // Sensors stay active when changing handedness. Inject an error.
      samples.addError(StateError('IMU disconnected'));
      await tester.pump(const Duration(milliseconds: 120));
      expect(find.textContaining('Sensorfehler'), findsOneWidget);
      expect(find.text('Erneut starten'), findsOneWidget);

      // Restart with fresh stream, arm, then pause app lifecycle -> stops sensors & clears preview
      samples = StreamController<Motion>.broadcast();
      await tester.tap(find.text('Erneut starten'));
      await tester.pump();
      feed(95, 0);
      feed(30, -1);
      feed(30, 0);
      await tester.pump(const Duration(milliseconds: 120));
      await tester.tap(find.text('Schlag aktivieren'));
      await tester.pump(const Duration(milliseconds: 120));
      feed(20, -1);
      await tester.pump(const Duration(milliseconds: 120));

      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      await tester.pump(const Duration(milliseconds: 120));
      expect(find.text('Erneut starten'), findsOneWidget);
      expect(
        cast.sentPayloads
            .lastWhere((p) => p['command'] == 'state')['liveBackswing'],
        isNull,
      );
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pump();
      expect(cast.sentCommands.last, 'resume');
      cast.acceptGameMessage({
        'golfGame': 1,
        'type': 'snapshot',
        'turnId': 2,
        'readyForShot': true,
      });
      await tester.pump();
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Player calibration follows each player without restarting sensors',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(393, 850));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      SharedPreferences.setMockInitialValues({'play-input-mode': 'sensor'});
      final prefs = await SharedPreferences.getInstance();
      final cast = _MockCastBridge()..connected = true;
      addTearDown(cast.dispose);
      var starts = 0;
      final samples = StreamController<Motion>.broadcast();
      addTearDown(samples.close);
      await tester.pumpWidget(
        MaterialApp(
          home: PlayControllerPage(
            cast: cast,
            prefs: prefs,
            source: () {
              starts++;
              return samples.stream;
            },
          ),
        ),
      );
      void turn(int id, int player, String name) {
        cast.acceptGameMessage({
          'golfGame': id,
          'type': id == 1 ? 'snapshot' : 'turn',
          'turnId': id,
          'playerIdx': player,
          'playerName': name,
          'playerCount': 2,
          'readyForShot': true,
          'clubId': 'driver',
        });
      }

      int us = 0;
      void feed(int count, double x, V3 gravity) {
        for (var i = 0; i < count; i++) {
          samples.add((
            us: us += 10000,
            gyro: V3(x, 0, 0),
            acceleration: gravity,
          ));
        }
      }

      const firstPose = V3(0, 0, 9.81);
      const secondPose = V3(0, 9.81, 0);
      turn(1, 0, 'Malte');
      await tester.pump();
      feed(95, 0, firstPose);
      feed(30, 1, firstPose);
      feed(55, 0, firstPose);
      await tester.pump(const Duration(milliseconds: 120));
      expect(
        prefs.getStringList('play-calibration-0-Malte-right'),
        hasLength(9),
      );
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Schlag aktivieren'),
            )
            .onPressed,
        isNotNull,
      );
      turn(2, 1, 'Papa');
      await tester.pump();
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Schlag aktivieren'),
            )
            .onPressed,
        isNull,
      );
      feed(95, 0, secondPose);
      feed(30, -1, secondPose);
      feed(55, 0, secondPose);
      await tester.pump(const Duration(milliseconds: 120));
      expect(
        prefs.getStringList('play-calibration-1-Papa-right'),
        hasLength(9),
      );
      expect(starts, 1);
      turn(3, 0, 'Malte');
      await tester.pump();
      feed(55, 0, firstPose);
      await tester.pump(const Duration(milliseconds: 120));
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Schlag aktivieren'),
            )
            .onPressed,
        isNotNull,
      );
      expect(starts, 1);
      // A new controller instance restores the stored player pose as well.
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(MaterialApp(home: PlayControllerPage(
        cast: cast,
        prefs: prefs,
        source: () { starts++; return samples.stream; },
      )));
      feed(55, 0, firstPose);
      await tester.pump(const Duration(milliseconds: 120));
      expect(tester.widget<FilledButton>(find.widgetWithText(FilledButton, 'Schlag aktivieren')).onPressed, isNotNull);
      expect(starts, 2);
      await tester.tap(find.text('Neu kalibrieren'));
      await tester.pump();
      expect(prefs.containsKey('play-calibration-0-Malte-right'), isFalse);
      expect(prefs.containsKey('play-calibration-1-Papa-right'), isTrue);
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Schlag aktivieren'),
            )
            .onPressed,
        isNull,
      );
      expect(starts, 2);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Spin selection updates TV guide and is included in the shot', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(393, 850));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final cast = _MockCastBridge()..connected = true;
    addTearDown(cast.dispose);
    await tester.pumpWidget(MaterialApp(home: PlayControllerPage(cast: cast)));
    cast.acceptGameMessage({
      'golfGame': 0,
      'type': 'snapshot',
      'turnId': 1,
      'readyForShot': true,
      'clubId': '7i',
      'spinMode': 'normal',
      'distance': 110.0,
      'carryPower': 0.7,
      'effectiveMaxM': 142,
    });
    await tester.pumpAndSettle();
    expect(find.text('Flug · 70 %'), findsOneWidget);
    await tester.tap(find.byTooltip('Spin wählen'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Bite'));
    await tester.pumpAndSettle();
    await tester.pump(const Duration(milliseconds: 120));
    expect(
      cast.sentPayloads.lastWhere((p) => p['command'] == 'state')['spinMode'],
      'bite',
    );
    expect(find.text('Flug · 70 %'), findsNothing);
    cast.acceptGameMessage({
      'golfGame': 0,
      'type': 'state',
      'turnId': 1,
      'readyForShot': true,
      'clubId': '7i',
      'spinMode': 'bite',
      'distance': 110.0,
      'carryPower': 0.76,
      'effectiveMaxM': 142,
    });
    await tester.pumpAndSettle();
    expect(find.text('Flug · 76 %'), findsOneWidget);
    // Selecting Roll and immediately releasing a swing must carry the new mode,
    // even if the throttled state update has not yet been acknowledged.
    await tester.tap(find.byTooltip('Spin wählen'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Roll'));
    await tester.pumpAndSettle();
    final pad = tester.getRect(find.byType(SwipeShotPad));
    final gesture = await tester.startGesture(
      Offset(pad.center.dx, pad.top + 16),
    );
    await gesture.moveBy(Offset(0, pad.height * 0.5));
    await gesture.moveBy(Offset(0, -pad.height * 0.5));
    await tester.pump();
    await gesture.up();
    await tester.pump(const Duration(milliseconds: 120));
    expect(
      (cast.sentPayloads.lastWhere((p) => p['command'] == 'shot')['shot']
          as Map)['spinMode'],
      'roll',
    );
    cast.acceptGameMessage({
      'golfGame': 1,
      'type': 'complete',
      'turnId': 2,
      'readyForShot': true,
      'clubId': 'driver',
      'spinMode': 'normal',
    });
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Spin wählen'));
    await tester.pumpAndSettle();
    final bite = find.text('Bite');
    expect(bite, findsOneWidget);
    final payloadCount = cast.sentPayloads.length;
    await tester.tap(bite);
    await tester.pump(const Duration(milliseconds: 120));
    expect(cast.sentPayloads, hasLength(payloadCount));
    await tester.tapAt(const Offset(2, 2));
    await tester.pumpAndSettle();
    // Putting always uses Normal (the selector is hidden).
    cast.acceptGameMessage({
      'golfGame': 0,
      'type': 'turn',
      'turnId': 3,
      'readyForShot': true,
      'clubId': 'pt',
      'spinMode': 'normal',
    });
    await tester.pumpAndSettle();
    expect(find.text('Bite'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'SwipeShotPad labels Flug/Stopp, hides stale club marker, shows range warning, and cancels mid-drag on disable',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(393, 850));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      final cast = _MockCastBridge()..connected = true;
      addTearDown(cast.dispose);

      await tester.pumpWidget(
        MaterialApp(home: PlayControllerPage(cast: cast)),
      );

      // Full-swing iron with carryPower shows "Flug · XX %"
      cast.acceptGameMessage({
        'golfGame': 1,
        'type': 'snapshot',
        'turnId': 1,
        'readyForShot': true,
        'clubId': '7i',
        'distance': 118.0,
        'carryPower': 0.72,
        'totalPower': 0.61,
        'effectiveMaxM': 142,
      });
      await tester.pumpAndSettle();
      expect(find.text('Flug · 72 %'), findsOneWidget);

      // Switch club locally -> stale "Flug · 72 %" disappears immediately while waiting for TV
      await tester.tap(find.textContaining('›'));
      await tester.pump(const Duration(milliseconds: 120));
      expect(find.text('Flug · 72 %'), findsNothing);
      expect(find.textContaining('…'), findsOneWidget);

      // TV syncs new club with no reachable pin target -> range warning
      cast.acceptGameMessage({
        'golfGame': 2,
        'type': 'state',
        'turnId': 1,
        'readyForShot': true,
        'clubId': '8i',
        'distance': 155.0,
        'carryPower': null,
        'totalPower': null,
        'effectiveMaxM': 129,
      });
      await tester.pumpAndSettle();
      expect(find.textContaining('Fahne außer Reichweite'), findsOneWidget);

      // Start a drag on SwipeShotPad, then disable (e.g. scorecard open) mid-drag
      final padCenter = tester.getCenter(find.byType(SwipeShotPad));
      final gesture = await tester.startGesture(padCenter);
      await gesture.moveBy(const Offset(0, 80));
      await tester.pump(const Duration(milliseconds: 120));

      cast.acceptGameMessage({
        'golfGame': 3,
        'type': 'state',
        'turnId': 1,
        'readyForShot': true,
        'scorecardOpen': true,
        'clubId': '8i',
      });
      await tester.pump();
      expect(cast.canShoot, isFalse);

      // Even if re-enabled before finger lifts, releasing the canceled gesture must NOT fire
      cast.acceptGameMessage({
        'golfGame': 4,
        'type': 'state',
        'turnId': 1,
        'readyForShot': true,
        'scorecardOpen': false,
        'clubId': '8i',
      });
      await tester.pump();
      await gesture.up();
      await tester.pump(const Duration(milliseconds: 120));
      expect(cast.sentCommands.where((c) => c == 'shot'), isEmpty);

      // Starting a brand-new drag fires cleanly
      final fresh = await tester.startGesture(padCenter);
      await fresh.moveBy(const Offset(0, 90));
      await tester.pump(const Duration(milliseconds: 120));
      await fresh.moveBy(const Offset(0, -90));
      await fresh.up();
      await tester.pump(const Duration(milliseconds: 120));
      expect(cast.sentCommands.where((c) => c == 'shot'), hasLength(1));
    },
  );

  for (final size in [const Size(320, 568), const Size(430, 932)]) {
    testWidgets(
      'Controller handles long names, 3.40m putt, +8/+12/35 deg aim, and 100% swipe on $size',
      (tester) async {
        await tester.binding.setSurfaceSize(size);
        addTearDown(() => tester.binding.setSurfaceSize(null));

        final cast = _MockCastBridge()..connected = true;
        addTearDown(cast.dispose);

        await tester.pumpWidget(
          MaterialApp(home: PlayControllerPage(cast: cast)),
        );

        // Start on a 3.40m putt with +8° aim offset and long player name
        cast.acceptGameMessage({
          'golfGame': 1,
          'type': 'snapshot',
          'turnId': 1,
          'readyForShot': true,
          'clubId': 'pt',
          'distance': 3.4,
          'totalPower': 0.65,
          'effectiveMaxM': 8,
          'aimOffsetDeg': 8.0,
          'playerName': 'Maximilian Mustermann-Golf',
          'playerCount': 2,
          'playerColor': '#38bdf8',
          'playerRelPar': '+12',
        });
        await tester.pumpAndSettle();
        expect(find.text('3,40 m'), findsOneWidget);
        expect(find.text('Stopp · 65 %'), findsOneWidget);
        expect(find.text('8.0° rechts'), findsOneWidget);
        expect(
          tester.widget<SwipeShotPad>(find.byType(SwipeShotPad)).straightAssist,
          isTrue,
        );

        // Nudge putt to +12° -> still distinguishable and sliding beyond old ±8° clamp
        for (var i = 0; i < 40; i++) {
          await tester.tap(find.byTooltip('Rechts'));
        }
        await tester.pump(const Duration(milliseconds: 120));
        expect(find.text('12.0° rechts'), findsOneWidget);
        expect(tester.takeException(), isNull);

        // Switch to 35° aim on an iron and reach 100 % swipe power without scroll conflict
        cast.acceptGameMessage({
          'golfGame': 2,
          'type': 'state',
          'turnId': 2,
          'readyForShot': true,
          'clubId': '7i',
          'distance': 125.0,
          'carryPower': 0.85,
          'effectiveMaxM': 142,
          'aimOffsetDeg': 35.0,
        });
        await tester.pumpAndSettle();
        expect(find.text('35.0° rechts'), findsOneWidget);
        expect(
          tester.widget<SwipeShotPad>(find.byType(SwipeShotPad)).straightAssist,
          isFalse,
        );
        expect(find.text('Flug · 85 %'), findsOneWidget);

        final padBox = tester.getRect(find.byType(SwipeShotPad));
        final drag = await tester.startGesture(
          Offset(padBox.center.dx, padBox.top + 16),
        );
        await drag.moveBy(Offset(0, padBox.height - 20));
        await tester.pump(const Duration(milliseconds: 120));
        expect(find.text('100 %'), findsOneWidget);
        await drag.moveBy(Offset(0, -padBox.height));
        await drag.up();
        await tester.pump(const Duration(milliseconds: 120));
        expect(
          (cast.sentPayloads.lastWhere((p) => p['command'] == 'shot')['shot']
              as Map)['power'],
          closeTo(1.0, 0.01),
        );
        expect(find.textContaining('Letzter · 100 %'), findsOneWidget);

        // Tap aim readout to re-center to Zur Fahne
        cast.acceptGameMessage({
          'golfGame': 1,
          'type': 'complete',
          'turnId': 3,
          'readyForShot': true,
          'clubId': '7i',
          'aimOffsetDeg': 35.0,
        });
        await tester.pumpAndSettle();
        await tester.tap(find.text('35.0° rechts'));
        await tester.pump(const Duration(milliseconds: 120));
        expect(find.text('Zur Fahne'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets(
    'Settings sheet switches Cast App ID preset and persists preference',
    (tester) async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final cast = _MockCastBridge();
      addTearDown(cast.dispose);

      expect(cast.appId, '235C7E4E');

      await tester.pumpWidget(
        MaterialApp(
          home: PlayControllerPage(cast: cast, prefs: prefs),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Mehr'));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.text('Einstellungen'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Einstellungen'));
      await tester.pumpAndSettle();

      expect(find.text('SofaOpen (Live)'), findsOneWidget);
      expect(find.text('SwingClub (Lokal)'), findsOneWidget);
      await tester.tap(find.text('SwingClubParents (Eltern)'));
      await tester.pumpAndSettle();

      expect(cast.appId, 'FE776A46');
      expect(prefs.getString(castAppIdPrefKey), 'FE776A46');
      expect(
        find.textContaining('SwingClubParents (Eltern) · FE776A46'),
        findsWidgets,
      );
    },
  );

  testWidgets(
    'Settings sheet selects TV graphics quality, persists it, and forwards start payload',
    (tester) async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final cast = _MockCastBridge()..connected = true;
      addTearDown(cast.dispose);

      expect(cast.tvQuality, 'medium');
      await cast.startGame(hole: 1);
      final defaultStart = cast.sentPayloads.last;
      expect(defaultStart['quality'], 'medium');
      expect(defaultStart['res'], 1080);
      expect(defaultStart['fps'], 60);
      cast.syncing = false;

      await tester.pumpWidget(
        MaterialApp(
          home: PlayControllerPage(cast: cast, prefs: prefs),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Mehr'));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.text('Einstellungen'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Einstellungen'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Niedrig'));
      await tester.pumpAndSettle();
      expect(cast.tvQuality, 'low');
      expect(prefs.getString(tvQualityPrefKey), 'low');

      await cast.startGame(hole: 1);
      final lowStart = cast.sentPayloads.last;
      expect(lowStart['quality'], 'low');
      expect(lowStart['res'], 720);
      expect(lowStart['fps'], 60);
      cast.syncing = false;

      await tester.tap(find.text('Hoch'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Golden Hour'));
      await tester.tap(find.text('Golden Hour'));
      await tester.pumpAndSettle();
      expect(prefs.getString('play-theme'), 'golden-hour');
      expect(cast.tvQuality, 'high');
      expect(prefs.getString(tvQualityPrefKey), 'high');

      await cast.startGame(hole: 1);
      final highStart = cast.sentPayloads.last;
      expect(highStart['quality'], 'high');
      expect(highStart['res'], 1080);
      expect(highStart['fps'], 60);
    },
  );

  testWidgets(
    'Per-player Mann/Frau selection persists, shifts on remove, and forwards playerTees without overflow on 360x740',
    (tester) async {
      tester.view.physicalSize = const Size(360, 740);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final cast = _MockCastBridge()..connected = true;
      addTearDown(cast.dispose);

      await tester.pumpWidget(
        MaterialApp(
          home: PlayControllerPage(
            cast: cast,
            prefs: prefs,
            source: () => const Stream<Motion>.empty(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Spieler'));
      await tester.pumpAndSettle();

      await tester.tap(find.byTooltip('Spieler hinzufügen'));
      await tester.pumpAndSettle();

      // Switch player 2 to Frau
      final frauButtons = find.text('Frau');
      expect(frauButtons, findsNWidgets(2));
      await tester.tap(frauButtons.last);
      await tester.pumpAndSettle();
      expect(prefs.getStringList('play-player-tees')?.take(2).toList(), [
        'men',
        'women',
      ]);

      // No layout overflow on 360x740
      expect(tester.takeException(), isNull);

      // Go back to Runde and start game -> verify playerTees payload
      await tester.tap(find.text('Zur Runde'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Rot'), findsOneWidget);
      await tester.ensureVisible(find.text('Runde starten'));
      await tester.tap(find.text('Runde starten'));
      await tester.pump(const Duration(milliseconds: 200));
      final startPayload = cast.sentPayloads.firstWhere(
        (p) => p['command'] == 'start',
      );
      expect(startPayload['playerTees'], ['men', 'women']);
      expect(startPayload['tee'], 'men');

      // Re-open Spieler tab and remove player 1 -> player 2 ('women') becomes slot 0
      cast.syncing = false;
      await tester.tap(find.text('Spieler'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Spieler 1 entfernen'));
      await tester.pumpAndSettle();
      expect(prefs.getStringList('play-player-tees')?.first, 'women');
    },
  );

  test('AppUpdater compares latest release buildNumber accurately', () async {
    final updaterNewer = AppUpdater(
      isAndroidOverride: true,
      readInstalledVersion: () async =>
          const InstalledAppVersion(versionName: '0.1.0', buildNumber: 1),
      fetchText: (_) async =>
          '{"buildName":"0.2.0","buildNumber":12,"tag":"android-b12","apkUrl":"https://github.com/rn5l/sofa-open/releases/download/android-b12/sofa-open.apk"}',
    );
    final newer = await updaterNewer.checkForUpdate();
    expect(newer.hasUpdate, isTrue);
    expect(newer.latest.buildNumber, 12);

    final updaterCurrent = AppUpdater(
      isAndroidOverride: true,
      readInstalledVersion: () async =>
          const InstalledAppVersion(versionName: '0.2.0', buildNumber: 12),
      fetchText: (_) async =>
          '{"buildName":"0.2.0","buildNumber":12,"tag":"android-b12","apkUrl":"https://github.com/rn5l/sofa-open/releases/download/android-b12/sofa-open.apk"}',
    );
    final current = await updaterCurrent.checkForUpdate();
    expect(current.hasUpdate, isFalse);
  });

  testWidgets(
    'Mehr tab shows 1 badge automatically when Android update is available',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(393, 850));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      Uri? installed;
      final updater = AppUpdater(
        isAndroidOverride: true,
        readInstalledVersion: () async =>
            const InstalledAppVersion(versionName: '0.1.0', buildNumber: 1),
        fetchText: (_) async =>
            '{"buildName":"0.3.0","buildNumber":20,"tag":"android-b20","apkUrl":"https://github.com/rn5l/sofa-open/releases/latest/download/sofa-open.apk"}',
        installApk: (uri, {onProgress}) async {
          installed = uri;
          onProgress?.call(55);
          return UpdateInstallStatus.started;
        },
      );
      final cast = _MockCastBridge();
      addTearDown(cast.dispose);

      await tester.pumpWidget(
        MaterialApp(home: PlayControllerPage(cast: cast, updater: updater)),
      );
      await tester.pumpAndSettle();

      // Badge "1" appears automatically on the Mehr tab without manual check.
      expect(find.byType(Badge), findsOneWidget);
      expect(find.text('1'), findsWidgets);
      expect(
        tester.widget<Badge>(find.byType(Badge)).isLabelVisible,
        isTrue,
      );

      await tester.tap(find.text('Mehr'));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.text('App-Update (Android)'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();

      expect(
        find.text('Neue Version verfügbar: v0.3.0 (Build 20)'),
        findsOneWidget,
      );
      await tester.ensureVisible(find.text('Update installieren'));
      await tester.tap(find.text('Update installieren'));
      await tester.pumpAndSettle();

      expect(
        installed.toString(),
        'https://github.com/rn5l/sofa-open/releases/latest/download/sofa-open.apk',
      );
      expect(
        find.text('Download fertig – bitte Installation bestätigen.'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Mehr tab checks for Android update and launches one-click install or browser fallback',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(393, 850));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      Uri? launched;
      final updater = AppUpdater(
        isAndroidOverride: true,
        readInstalledVersion: () async =>
            const InstalledAppVersion(versionName: '0.1.0', buildNumber: 1),
        fetchText: (_) async =>
            '{"buildName":"0.2.0","buildNumber":12,"tag":"android-b12","apkUrl":"https://github.com/rn5l/sofa-open/releases/latest/download/sofa-open.apk"}',
        installApk: (uri, {onProgress}) async =>
            UpdateInstallStatus.needsPermission,
        launchUrl: (uri) async {
          launched = uri;
          return true;
        },
      );
      final cast = _MockCastBridge();
      addTearDown(cast.dispose);

      await tester.pumpWidget(
        MaterialApp(home: PlayControllerPage(cast: cast, updater: updater)),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Mehr'));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.text('App-Update (Android)'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();

      expect(find.text('App-Update (Android)'), findsOneWidget);
      expect(find.text('Installiert: v0.1.0 (Build 1)'), findsOneWidget);

      await tester.ensureVisible(find.text('Nach Update suchen'));
      await tester.tap(find.text('Nach Update suchen'));
      await tester.pumpAndSettle();

      expect(
        find.text('Neue Version verfügbar: v0.2.0 (Build 12)'),
        findsOneWidget,
      );
      await tester.ensureVisible(find.text('Update installieren'));
      await tester.tap(find.text('Update installieren'));
      await tester.pumpAndSettle();

      expect(
        find.textContaining('Aus dieser Quelle zulassen'),
        findsOneWidget,
      );

      await tester.ensureVisible(find.text('Im Browser öffnen'));
      await tester.tap(find.text('Im Browser öffnen'));
      await tester.pumpAndSettle();

      expect(
        launched.toString(),
        'https://github.com/rn5l/sofa-open/releases/latest/download/sofa-open.apk',
      );
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'WebRelay transport auto-connects, plays shot, and hides native Cast ID settings',
    (tester) async {
      final transport = _FakeWebTransport();
      final cast = CastGameBridge(transport: transport);
      addTearDown(cast.dispose);

      expect(cast.isWebRelay, isTrue);
      await cast.autoConnectIfAvailable();
      await tester.pump();

      expect(transport.autoConnected, isTrue);
      expect(cast.connected, isTrue);
      expect(cast.roomCode, '4821');
      expect(transport.sent.single, contains('"golfGame":"resume"'));

      transport.emitHostMessage(
        '{"golfGame":1,"type":"snapshot","turnId":1,"readyForShot":true,"clubId":"driver","hole":1}',
      );
      await tester.pump();
      expect(cast.canShoot, isTrue);

      await cast.sendShot(
        clubId: 'driver',
        power: 0.85,
        deviationDeg: 0,
        sideSpin: 0,
      );
      expect(transport.sent.last, contains('"golfGame":"shot"'));

      await tester.pumpWidget(MaterialApp(home: PlayControllerPage(cast: cast)));
      await tester.pumpAndSettle();
      transport.emitDisconnect();
      await tester.pumpAndSettle();
      expect(cast.connected, isFalse);

      await tester.tap(find.text('Mehr'));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.text('Einstellungen'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Einstellungen'));
      await tester.pumpAndSettle();
      expect(find.text('Web-Controller'), findsOneWidget);
      expect(find.text('Cast-Empfänger (Application ID)'), findsNothing);
    },
  );

  testWidgets(
    'Schlag aktivieren can be pre-armed before address pose and fires after settling',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(393, 850));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      SharedPreferences.setMockInitialValues({'play-input-mode': 'sensor'});
      final prefs = await SharedPreferences.getInstance();
      final samples = StreamController<Motion>.broadcast();
      addTearDown(samples.close);
      final cast = _MockCastBridge()..connected = true;
      addTearDown(cast.dispose);

      await tester.pumpWidget(
        MaterialApp(
          home: PlayControllerPage(
            cast: cast,
            prefs: prefs,
            source: () => samples.stream,
          ),
        ),
      );
      cast.acceptGameMessage({
        'golfGame': 1,
        'type': 'snapshot',
        'hole': 1,
        'par': 3,
        'turnId': 1,
        'readyForShot': true,
        'lie': 'green',
        'clubId': 'pt',
        'distance': 4.0,
      });
      await tester.pumpAndSettle();

      var us = 0;
      void feed(int count, double x, {V3 acceleration = const V3(0, 0, 9.81)}) {
        for (var i = 0; i < count; i++) {
          samples.add((
            us: us += 10000,
            gyro: V3(x, 0, 0),
            acceleration: acceleration,
          ));
        }
      }

      // Calibrate rest + axis, then tilt away from address pose.
      feed(95, 0);
      feed(30, 1);
      feed(45, 0, acceleration: const V3(0, 9.81, 0));
      await tester.pump(const Duration(milliseconds: 120));

      // Button must stay enabled even while not in address pose.
      await tester.tap(find.text('Schlag aktivieren'));
      await tester.pump(const Duration(milliseconds: 120));
      expect(find.text('Ausgangslage · Abbrechen'), findsOneWidget);
      expect(find.text('Scharf · kurz in Ausgangslage'), findsOneWidget);

      // Returning to address pose automatically promotes to the live shot.
      feed(45, 0);
      await tester.pump(const Duration(milliseconds: 120));
      expect(find.text('Abbrechen'), findsOneWidget);

      // Wait out the settle guard, then putt -> fires real shot with no second tap.
      feed(25, 0);
      feed(40, 0.7);
      feed(30, -1.4);
      await tester.pump(const Duration(milliseconds: 120));

      final shots = cast.sentPayloads
          .where((p) => p['command'] == 'shot')
          .toList();
      expect(shots, hasLength(1));
      expect((shots.single['shot'] as Map)['club'], 'pt');
    },
  );
}
