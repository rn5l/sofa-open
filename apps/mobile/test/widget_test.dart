import 'dart:async';
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:swing/swing.dart';
import 'package:sofa_open/main.dart';
import 'package:sofa_open/address_pose.dart';
import 'package:sofa_open/motion.dart';
import 'package:sofa_open/swing_meter.dart';

void main() {
  testWidgets('Kalibrieren, freigeben und einen virtuellen Schlag anzeigen', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final samples = StreamController<Motion>();
    await tester.pumpWidget(
      MaterialApp(
        home: SensorLab(prefs: prefs, source: () => samples.stream),
      ),
    );
    expect(
      tester.getTopLeft(find.text('Sensordaten')).dx,
      greaterThan(tester.getTopLeft(find.text('Schlagstärke')).dx),
    );
    await tester.ensureVisible(find.text('Sensoren starten'));
    await tester.tap(find.text('Sensoren starten'));
    int us = 0;
    void feed(int count, double x, {V3 acceleration = const V3(0, 0, 9.81)}) {
      for (var i = 0; i < count; i++) {
        samples.add((
          us: us += 10000,
          gyro: V3(x, 0, 0),
          acceleration: acceleration,
        ));
      }
    }

    feed(95, 0);
    feed(30, 1);
    feed(30, 0, acceleration: const V3(0, 9.81, 0));
    await tester.pump();
    await tester.pump();
    final swingButton = find.widgetWithText(
      FilledButton,
      'Probeschwung starten',
    );
    expect(tester.widget<FilledButton>(swingButton).onPressed, isNull);
    // Settling at address pose auto-arms the swing in SensorLab.
    feed(55, 0);
    await tester.pump();
    await tester.pump();
    expect(find.text('Bereit · abbrechen'), findsOneWidget);
    // Wait out the 250ms auto-arm settle guard before starting backswing.
    feed(30, 0);
    await tester.pump();
    feed(70, 1);
    await tester.pump();
    await tester.pump();
    expect(find.text('Versuch abbrechen'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Ausholreserve'), -120);
    expect(find.text('Ausholreserve'), findsOneWidget);
    expect(find.text('31 %'), findsOneWidget);
    feed(45, -2);
    await tester.pump();
    await tester.pump();
    await tester.scrollUntilVisible(find.text('Virtueller Kontakt'), -160);
    expect(find.text('Virtueller Kontakt'), findsOneWidget);
    expect(find.text('Schlagstärke'), findsOneWidget);
    expect(find.text('Geradeaus'), findsOneWidget);
    final adopt = find.text('Als meinen Vollschwung übernehmen');
    await tester.scrollUntilVisible(adopt, 180);
    expect(find.text('Letzter Schlag · Eisen'), findsOneWidget);
    await Scrollable.ensureVisible(tester.element(adopt), alignment: 0.5);
    await tester.pump();
    await tester.tap(adopt);
    await tester.pump();
    expect(prefs.getDouble('reference-right-swing'), 40);
    final row = jsonDecode(prefs.getStringList('swings-v1')!.single);
    expect(row['referenceDeg'], 130);
    expect(row['selectedAsReference'], true);
    // Returning to address automatically arms the next swing while keeping the readout.
    feed(55, 0);
    await tester.pump();
    await tester.pump();
    await tester.scrollUntilVisible(find.text('Bereit · abbrechen'), -120);
    expect(find.text('Bereit · abbrechen'), findsOneWidget);
    await samples.close();
  });

  testWidgets('Karten bleiben auf dem Pixel gleich groß und ohne Überlauf', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(393, 850));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    for (final scale in [1.0, 1.5, 2.0]) {
      await tester.pumpWidget(
        MaterialApp(
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: TextScaler.linear(scale)),
            child: child!,
          ),
          home: const SensorLab(),
        ),
      );
      final cards = find.byType(LabCard);
      expect(cards, findsNWidgets(2));
      expect(tester.getSize(cards.first), tester.getSize(cards.last));
      expect(
        tester.getTopLeft(cards.first).dy,
        tester.getTopLeft(cards.last).dy,
      );
      expect(tester.takeException(), isNull);
    }
  });

  test(
    'Ausgangslage toleriert Antippen und reagiert auf anhaltendes Wegkippen',
    () {
      final pose = AddressPose();
      const neutral = V3(0, 0, 9.81), tilted = V3(0, 9.81, 0);
      var us = 0;
      void feed(int count, V3 speed, V3 gravity, Phase phase) {
        for (var i = 0; i < count; i++) {
          pose.update(us += 10000, speed, gravity, phase);
        }
      }

      feed(30, V3.zero, neutral, Phase.rest);
      feed(25, const V3(.2, 0, 0), neutral, Phase.ready);
      expect(pose.ready, isFalse);
      feed(25, const V3(.2, 0, 0), neutral, Phase.ready);
      expect(pose.ready, isTrue);
      feed(10, const V3(2, 0, 0), tilted, Phase.ready);
      expect(pose.ready, isTrue);
      feed(1, V3.zero, neutral, Phase.ready);
      feed(36, V3.zero, tilted, Phase.ready);
      expect(pose.ready, isFalse);
      feed(50, V3.zero, neutral, Phase.ready);
      expect(pose.ready, isTrue);
      us += 200000;
      feed(1, V3.zero, neutral, Phase.ready);
      expect(pose.ready, isFalse);

      // Relaxed mode (putting/chipping) keeps ready through small tilts.
      final slightTilt = const V3(0.45, 0, 0.89).scaled(9.81);
      for (var i = 0; i < 40; i++) {
        pose.update(
          us += 10000,
          const V3(0.3, 0, 0),
          neutral,
          Phase.ready,
          relaxed: true,
        );
      }
      expect(pose.ready, isTrue);
      for (var i = 0; i < 45; i++) {
        pose.update(
          us += 10000,
          V3.zero,
          slightTilt,
          Phase.ready,
          relaxed: true,
        );
      }
      expect(pose.ready, isTrue);
    },
  );

  test('Messlücke verwirft einen begonnenen Schlag', () {
    final detector = Detector();
    int us = 0;
    void feed(int count, double x) {
      for (var i = 0; i < count; i++) {
        detector.sample(us += 10000, V3(x, 0, 0), const V3(0, 0, 9.81));
      }
    }

    feed(90, 0);
    feed(30, 1);
    detector.arm(putt: false, left: false);
    feed(20, 1);
    expect(detector.phase, Phase.backswing);
    us += 200000;
    feed(30, -2);
    expect(detector.phase, Phase.ready);
    expect(detector.gapMs, 210);
  });
}
