import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:swingclub/cast_game_bridge.dart';
import 'package:swingclub/play_controller_page.dart';
import 'package:swingclub/swipe_shot_pad.dart';

class _MockCastBridge extends CastGameBridge {
  final List<String> sentCommands = [];

  @override
  Future<void> sendCommand(
    String command, [
    Map<String, dynamic> extra = const {},
  ]) async {
    sentCommands.add(command);
  }
}

void main() {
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
  for (final size in [const Size(320, 568), const Size(430, 932)]) {
    testWidgets('Controller fits $size', (tester) async {
      await tester.binding.setSurfaceSize(size);
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final cast = _MockCastBridge()..connected = true;
      await tester.pumpWidget(
        MaterialApp(home: PlayControllerPage(cast: cast)),
      );
      expect(tester.takeException(), isNull);
      cast.acceptGameMessage({
        'golfGame': 1,
        'type': 'state',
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
  testWidgets('SwipeShotPad triggers shot on downward pull and release', (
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

    expect(shotPower, isNotNull);
    expect(shotPower!, inInclusiveRange(0.35, 0.9));
    expect(shotDev, 0.0);
    expect(shotSpin, 0.0);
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
          home: PlayControllerPage(cast: cast, prefs: prefs),
        ),
      );

      expect(find.text('SwingClub'), findsOneWidget);
      expect(find.text('Schwunglabor'), findsOneWidget);
      expect(find.byType(SwipeShotPad), findsNothing);
      cast.connected = true;
      cast.acceptGameMessage({'golfGame': 1, 'type': 'idle'});
      await tester.pump();
      expect(cast.sentCommands, isEmpty);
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
      expect(find.text('Ziel · 65 %'), findsOneWidget);
      await tester.tap(find.text('Scorekarte'));
      await tester.pumpAndSettle();
      expect(find.text('Dortmund · Scorekarte'), findsOneWidget);
      expect(find.textContaining('4 Schläge'), findsOneWidget);
      await tester.tap(find.text('Auf TV anzeigen'));
      await tester.pumpAndSettle();
      expect(cast.sentCommands, contains('scorecard'));
      expect(tester.takeException(), isNull);

      await tester.tap(find.text('Schwung'));
      await tester.pump();
      expect(find.text('Sensoren'), findsOneWidget);
      expect(find.text('Schwung starten'), findsOneWidget);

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
}
