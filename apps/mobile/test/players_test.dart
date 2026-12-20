import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sofa_open/cast_game_bridge.dart';
import 'package:sofa_open/play_controller_page.dart';

class _Bridge extends CastGameBridge {
  Map<String, dynamic>? payload;

  @override
  Future<void> sendCommand(
    String command, [
    Map<String, dynamic> extra = const {},
  ]) async {
    if (command == 'start') payload = extra;
  }
}

void main() {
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
      expect(find.text('Mia'), findsOneWidget);
      await tester.tap(find.byTooltip('Spieler hinzufügen'));
      await tester.pumpAndSettle();
      await tester.dragUntilVisible(
        find.text('Runde starten'),
        find.byType(ListView).first,
        const Offset(0, -180),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Runde starten'));
      await tester.pump();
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
