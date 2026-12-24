import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:swing/swing.dart';

double replayPower({
  required bool putt,
  required double arc,
  required double speed,
  double? reference,
}) {
  final detector = Detector();
  var us = 0;
  SwingResult? hit;
  void feed(int count, double rate) {
    for (var i = 0; i < count; i++) {
      final sample = detector.sample(
        us += 5000,
        V3(rate, 0, 0),
        const V3(0, 0, 9.81),
      );
      if (sample != null) hit = sample;
    }
  }

  feed(200, 0);
  feed(60, 1);
  detector.arm(putt: putt, left: false, fullAngleDeg: reference);
  feed(80, arc / 0.4);
  feed(400, -speed);
  return hit!.power;
}

void main() {
  test('Identischer schneller Schwung folgt der gewählten Vollreferenz', () {
    final normal = replayPower(putt: false, arc: 1.15, speed: 8);
    final personal = replayPower(
      putt: false,
      arc: 1.15,
      speed: 8,
      reference: 150,
    );
    expect(normal, closeTo(0.513, 0.005));
    expect(personal, closeTo(0.445, 0.005));
  });
  test('Ausholwinkel bestimmt Stärke bei normalem Abschwungtempo direkt', () {
    final ref = 1.15 * 180 / math.pi / Detector.fullSwingDeg;
    final steady = replayPower(putt: false, arc: 1.15, speed: 4.5);
    final verySlow = replayPower(putt: false, arc: 1.15, speed: 1.2);
    final veryFast = replayPower(putt: false, arc: 1.15, speed: 9.5);
    expect(steady, closeTo(ref, 0.005));
    expect(verySlow, lessThan(steady));
    expect(verySlow, greaterThan(steady * 0.8));
    expect(veryFast, greaterThan(steady));
    expect(veryFast, lessThanOrEqualTo(steady * 1.11));
  });
  test('Voller Schwung trennt Schwungpfad-Richtung und Handgelenks-Slice/Hook', () {
    SwingResult fullShot({
      double downYawRad = 0,
      double wristTwist = 0,
      bool left = false,
    }) {
      final detector = Detector();
      int us = 0;
      SwingResult? hit;
      final dsAxis = V3(-math.cos(downYawRad), 0, math.sin(downYawRad));
      void feed(int count, V3 rate) {
        for (int i = 0; i < count; i++) {
          final next = detector.sample(
            us += 10000,
            rate,
            const V3(0, 0, 9.81),
          );
          if (next != null) hit = next;
        }
      }

      feed(100, V3.zero);
      feed(30, const V3(1, 0, 0));
      detector.arm(putt: false, left: left);
      feed(60, const V3(1.2, 0, 0));
      for (int i = 0; i < 30; i++) {
        final next = detector.sample(
          us += 10000,
          dsAxis.scaled(3.5) + V3(0, wristTwist, 0),
          const V3(0, 0, 9.81),
        );
        if (next != null) hit = next;
      }
      return hit!;
    }

    final straight = fullShot();
    expect(straight.deviationDeg.abs(), lessThan(0.5));
    expect(straight.sideSpin, 0);

    // Deliberate phone twist right (+) -> slice, left (-) -> hook.
    final slice = fullShot(wristTwist: 1.0);
    final hook = fullShot(wristTwist: -1.0);
    expect(slice.sideSpin, greaterThan(0.7));
    expect(hook.sideSpin, closeTo(-slice.sideSpin, 0.02));

    // Noticeable rotated swing path yields clear directional deviation independently.
    final rightPath = fullShot(downYawRad: 0.35);
    final leftPath = fullShot(downYawRad: -0.35);
    expect(rightPath.deviationDeg, greaterThan(12));
    expect(leftPath.deviationDeg, closeTo(-rightPath.deviationDeg, 0.5));

    // Left-handed mirrors both signs.
    final sliceLeft = fullShot(wristTwist: 1.0, left: true);
    final rightPathLeft = fullShot(downYawRad: 0.35, left: true);
    expect(sliceLeft.sideSpin, closeTo(-slice.sideSpin, 0.02));
    expect(rightPathLeft.deviationDeg, closeTo(-rightPath.deviationDeg, 0.5));
  });

  test('Putt und Chip nutzen Pendel-Richtung ohne Seitenspin', () {
    SwingResult pendulumShot({
      required bool putt,
      required bool chip,
      required double twistRate,
      bool left = false,
    }) {
      final detector = Detector();
      var us = 0;
      SwingResult? hit;
      void feed(int count, V3 w) {
        for (var i = 0; i < count; i++) {
          final next = detector.sample(us += 10000, w, const V3(0, 0, 9.81));
          if (next != null) hit = next;
        }
      }

      feed(100, V3.zero);
      feed(30, const V3(1, 0, 0));
      detector.arm(putt: putt, chip: chip, left: left);
      feed(40, V3(putt ? 0.6 : 1.0, 0, 0));
      feed(30, V3(putt ? -1.2 : -2.0, twistRate, 0));
      return hit!;
    }

    for (final isPutt in [true, false]) {
      final straight = pendulumShot(
        putt: isPutt,
        chip: !isPutt,
        twistRate: 0,
      );
      final open = pendulumShot(
        putt: isPutt,
        chip: !isPutt,
        twistRate: 1.0,
      );
      final closed = pendulumShot(
        putt: isPutt,
        chip: !isPutt,
        twistRate: -1.0,
      );
      expect(straight.sideSpin, 0);
      expect(open.sideSpin, 0);
      expect(closed.sideSpin, 0);
      expect(straight.deviationDeg, closeTo(0, 0.1));
      expect(open.deviationDeg, greaterThan(5));
      expect(closed.deviationDeg, closeTo(-open.deviationDeg, 0.1));
      expect(
        pendulumShot(
          putt: isPutt,
          chip: !isPutt,
          twistRate: 1.0,
          left: true,
        ).deviationDeg,
        closeTo(-open.deviationDeg, 0.1),
      );
    }
  });
  for (final putt in [false, true]) {
    test('Ausholwinkel begrenzt schnelle Schläge, Putter=$putt', () {
      final speed = putt ? 2.5 : 8.0;
      final short = replayPower(
        putt: putt,
        arc: putt ? 0.15 : 0.58,
        speed: speed,
      );
      final medium = replayPower(
        putt: putt,
        arc: putt ? 0.33 : 1.25,
        speed: speed,
      );
      final full = replayPower(
        putt: putt,
        arc: putt ? 0.62 : 2.35,
        speed: speed,
      );
      expect(short, inInclusiveRange(0.20, 0.30));
      expect(medium, inInclusiveRange(0.50, 0.62));
      expect(full, closeTo(1.0, 0.01));
      expect(
        replayPower(putt: putt, arc: putt ? 0.33 : 1.25, speed: putt ? 0.5 : 1.2),
        lessThan(medium),
      );
    });
  }

  for (final left in [false, true]) {
    for (final putt in [false, true]) {
      test('Ein Ereignis pro Freigabe, links=$left, Putter=$putt', () {
        final detector = Detector();
        final sign = left ? -1.0 : 1.0;
        final hits = <SwingResult>[];
        var us = 0;
        void feed(int count, double rate) {
          for (var i = 0; i < count; i++) {
            us += 10000;
            final hit = detector.sample(
              us,
              V3(0, 0, sign * rate),
              const V3(0, 0, 9.81),
            );
            if (hit != null) hits.add(hit);
          }
        }

        feed(100, 0.5);
        expect(detector.phase, Phase.rest);
        feed(100, 0);
        feed(30, 1);
        expect(detector.phase, Phase.ready);
        final back = putt ? 0.35 : 1.8;
        void stroke() {
          feed(40, back);
          feed(30, -2 * back);
        }

        stroke();
        expect(hits, isEmpty);
        detector.arm(putt: putt, left: left);
        stroke();
        stroke();
        expect(hits, hasLength(1));
        expect(hits.single.power, inInclusiveRange(0.01, 1));
        expect(hits.single.backMs, 400);
        expect(hits.single.downMs, inInclusiveRange(100, 220));
        detector.arm(putt: putt, left: left);
        stroke();
        expect(hits, hasLength(2));
      });
    }
  }

  test('putt allows more backswing travel and chip requires less swing', () {
    expect(Detector.fullPuttDeg, greaterThan(23));
    expect(Detector.fullChipDeg, lessThan(Detector.fullSwingDeg * 0.7));

    final detector = Detector();
    var us = 0;
    void feed(int steps, double rate) {
      for (var i = 0; i < steps; i++) {
        us += 10000;
        detector.sample(us, V3(0, 0, rate), const V3(0, 0, 9.81));
      }
    }

    feed(100, 0);
    feed(30, 1);
    expect(detector.phase, Phase.ready);

    // Same ~34 deg backswing (~0.6 rad) yields stronger output in chip mode than full swing.
    SwingResult? runStroke({required bool chip, required double rate}) {
      detector.arm(putt: false, chip: chip, left: false);
      SwingResult? hit;
      for (var i = 0; i < 40; i++) {
        us += 10000;
        detector.sample(us, V3(0, 0, rate), const V3(0, 0, 9.81));
      }
      for (var i = 0; i < 35; i++) {
        us += 10000;
        final result = detector.sample(us, V3(0, 0, -2 * rate), const V3(0, 0, 9.81));
        hit ??= result;
      }
      return hit;
    }

    final fullHit = runStroke(chip: false, rate: 1.5);
    final chipHit = runStroke(chip: true, rate: 1.5);
    expect(fullHit, isNotNull);
    expect(chipHit, isNotNull);
    expect(chipHit!.power, greaterThan(fullHit!.power * 1.4));

    // Gentle short chip below full-swing threshold (0.72 rad/s) still registers.
    final softChip = runStroke(chip: true, rate: 0.55);
    expect(softChip, isNotNull);
    expect(softChip!.power, inInclusiveRange(0.1, 0.35));
  });
}
