import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sofa_open/cast_game_bridge.dart';
import 'package:sofa_open/play_controller_page.dart';

class _Bridge extends CastGameBridge {
  Map<String, dynamic>? payload;
  bool disconnected = false;
  @override
  Future<void> chooseDevice(BuildContext context) async {
    disconnected = true;
    connected = false;
    gameActive = false;
    notifyListeners();
  }

  @override
  Future<void> sendCommand(
    String command, [
    Map<String, dynamic> extra = const {},
  ]) async {
    if (command == 'start' || command == 'restore') payload = extra;
  }
}

void main() {
  testWidgets('Pause saves before disconnect and survives app restart', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final tv = _Bridge()..connected = true;
    final save = {
      'version': 1,
      'course': 'dortmund',
      'players': [
        {'name': 'Mia'},
      ],
      'hole': 4,
    };
    tv.acceptGameMessage({
      'golfGame': 1,
      'type': 'snapshot',
      'turnId': 9,
      'readyForShot': true,
      'hole': 4,
      'checkpoint': save,
    });
    await tester.pumpWidget(
      MaterialApp(
        home: PlayControllerPage(cast: tv, prefs: prefs),
      ),
    );
    await tester.tap(find.byType(PopupMenuButton<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pausieren und TV trennen'));
    await tester.pumpAndSettle();
    expect(tv.disconnected, isTrue);
    await tester.pumpWidget(const SizedBox());
    tv.dispose();
    final next = _Bridge()..connected = true;
    await tester.pumpWidget(
      MaterialApp(
        home: PlayControllerPage(cast: next, prefs: prefs),
      ),
    );
    await tester.tap(find.text('Runde fortsetzen'));
    await tester.pump();
    expect(next.payload?['checkpoint'], save);
    expect(prefs.containsKey('paused-round-v1'), isTrue);
    next.acceptGameMessage({
      'golfGame': 1,
      'type': 'state',
      'turnId': 2,
      'readyForShot': true,
      'hole': 4,
      'checkpoint': save,
    });
    await tester.pump();
    expect(prefs.containsKey('paused-round-v1'), isFalse);
    await tester.pumpWidget(const SizedBox());
    next.dispose();
  });

  testWidgets('Remove middle player including color and handicap', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({
      'play-player-count': 3,
      'play-player-names': ['A', 'B', 'C'],
      'play-player-handicaps': ['10', '20', '30'],
    });
    final prefs = await SharedPreferences.getInstance();
    final tv = _Bridge();
    await tester.pumpWidget(
      MaterialApp(
        home: PlayControllerPage(cast: tv, prefs: prefs),
      ),
    );
    await tester.tap(find.text('Spieler'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Spieler 2 entfernen'));
    await tester.pumpAndSettle();
    expect(find.text('C'), findsOneWidget);
    expect(prefs.getStringList('play-player-handicaps')![1], '30');
    expect(prefs.getStringList('play-player-colors')![1], playerPalette[2]);
    await tester.tap(find.byTooltip('Spieler 1 entfernen'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Spieler 1 entfernen'), findsNothing);
  });

  testWidgets(
    'Lädt alte Namen, erweitert die Gruppe und speichert acht Profile',
    (tester) async {
      SharedPreferences.setMockInitialValues({
        'play-player-names': ['Mia', 'Tom', 'Lea', 'Jan'],
        'play-player-count': 7,
        'play-player-colors': ['#f87171'],
        'play-player-handicaps': ['27'],
      });
      final prefs = await SharedPreferences.getInstance();
      final tv = _Bridge()..connected = true;
      await tester.pumpWidget(
        MaterialApp(
          home: PlayControllerPage(cast: tv, prefs: prefs),
        ),
      );
      await tester.tap(find.text('Spieler'));
      await tester.pumpAndSettle();
      expect(find.text('Mia'), findsOneWidget);
      await tester.tap(find.byTooltip('Spieler hinzufügen'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Runde'));
      await tester.pumpAndSettle();
      expect(find.text('Swipe'), findsNothing);
      expect(find.text('Schwung'), findsNothing);
      await tester.ensureVisible(find.byTooltip('18 Löcher'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('18 Löcher'));
      await tester.pumpAndSettle();
      await tester.dragUntilVisible(
        find.text('Runde starten'),
        find.byType(ListView).first,
        const Offset(0, -180),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Runde starten'));
      await tester.pump();
      expect(tv.payload?['roundLength'], 18);
      expect(prefs.getInt('play-round-length'), 18);
      expect(tv.payload?['players'], 8);
      expect(tv.payload?['playerNames'], [
        'Mia',
        'Tom',
        'Lea',
        'Jan',
        'Spieler 5',
        'Spieler 6',
        'Spieler 7',
        'Spieler 8',
      ]);
      expect(tv.payload?['playerHandicaps'], [27, 18, 18, 18, 18, 18, 18, 18]);
      expect(tv.payload?['playerColors'][0], '#f87171');
      expect(prefs.getInt('play-player-count'), 8);
      expect(prefs.getStringList('play-player-handicaps')?.first, '27');
      await tester.pumpWidget(const SizedBox());
      tv.dispose();
    },
  );
}
