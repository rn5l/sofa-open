import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

/// A top-down practice view. Up is the selected target line.
class SwingMeter extends StatelessWidget {
  const SwingMeter({
    super.key,
    required this.power,
    required this.deviation,
    required this.live,
    required this.spin,
  });
  final double? power, deviation, spin;
  final bool live;

  @override
  Widget build(BuildContext context) {
    final angle = deviation?.round();
    final direction = switch (angle) {
      null => 'Zielrichtung',
      0 => 'Geradeaus',
      _ => '${angle.abs()}° ${angle < 0 ? "links" : "rechts"}',
    };
    final spinPct = ((spin ?? 0) * 100).round();
    return LabCard(
      title: 'Swing-Meter',
      chart: CustomPaint(painter: _MeterPainter(power, deviation, spin ?? 0)),
      footer: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            live ? 'Ausholreserve' : 'Schlagstärke',
            style: const TextStyle(color: LabCard.muted),
          ),
          Text(
            power == null ? '–' : '${(power! * 100).round()} %',
            style: const TextStyle(
              fontSize: 28,
              height: 1.15,
              fontWeight: FontWeight.bold,
              color: LabCard.accent,
            ),
          ),
          if (deviation != null) Text(direction),
          if (spin != null)
            Text(
              spinPct == 0
                  ? 'Spin neutral'
                  : 'Spin ${spinPct.abs()} % ${spinPct < 0 ? "links" : "rechts"}',
            ),
        ],
      ),
    );
  }
}

class LabCard extends StatelessWidget {
  const LabCard({
    super.key,
    required this.title,
    required this.chart,
    required this.footer,
  });
  static const accent = Color(0xffc7f370);
  static const muted = Color(0xffb5caba);
  final String title;
  final Widget chart, footer;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: const Color(0xff14382e),
      borderRadius: BorderRadius.circular(16),
      border: Border.all(color: const Color(0xff648373)),
    ),
    child: Padding(
      padding: const EdgeInsets.all(12),
      child: DefaultTextStyle(
        style: const TextStyle(
          color: Color(0xfff6f7ed),
          fontSize: 13,
          height: 1.25,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              title,
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 10),
            Expanded(
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 116),
                child: chart,
              ),
            ),
            const SizedBox(height: 10),
            footer,
          ],
        ),
      ),
    ),
  );
}

class _MeterPainter extends CustomPainter {
  const _MeterPainter(this.power, this.angle, this.spin);
  final double spin;
  final double? power, angle;
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..isAntiAlias = true;
    const top = 7.0;
    final bottom = size.height - 7;
    final track = RRect.fromRectAndRadius(
      Rect.fromLTRB(2, top, 16, bottom),
      const Radius.circular(7),
    );
    canvas.save();
    canvas.clipRRect(track);
    canvas.drawRRect(track, paint..color = const Color(0xff345a4b));
    final fill = bottom - (bottom - top) * (power ?? 0);
    canvas.drawRect(
      Rect.fromLTRB(2, fill, 16, bottom),
      paint..color = LabCard.accent,
    );
    canvas.restore();
    canvas.drawRRect(
      track,
      paint
        ..color = LabCard.muted
        ..style = PaintingStyle.stroke,
    );
    paint.style = PaintingStyle.fill;
    for (var i = 1; i < 4; i++) {
      final y = bottom - (bottom - top) * i / 4;
      canvas.drawLine(
        Offset(12, y),
        Offset(16, y),
        paint..color = Colors.white70,
      );
    }
    final origin = Offset((size.width + 22) / 2, bottom);
    final range = math.min(
      bottom - top,
      (size.width - 22).clamp(0.0, double.infinity) * 0.65,
    );
    for (var y = 0.0; y < range; y += 8) {
      canvas.drawLine(
        origin - Offset(0, y),
        origin - Offset(0, math.min(y + 4, range)),
        paint..color = Colors.white54,
      );
    }
    if (angle != null && (power ?? 0) > 0) {
      canvas.save();
      canvas.translate(origin.dx, origin.dy);
      canvas.rotate(angle! * math.pi / 180);
      final length = range * (0.30 + 0.70 * power!);
      final tip = Offset(spin * length * 0.32, -length);
      final control = Offset(0, -length * 0.55);
      paint
        ..color = LabCard.accent
        ..strokeWidth = 3;
      canvas.drawPath(
        Path()
          ..moveTo(0, 0)
          ..quadraticBezierTo(control.dx, control.dy, tip.dx, tip.dy),
        paint..style = PaintingStyle.stroke,
      );
      canvas.translate(tip.dx, tip.dy);
      canvas.rotate(math.atan2(tip.dx - control.dx, control.dy - tip.dy));
      paint.style = PaintingStyle.fill;
      canvas.drawPath(
        Path()
          ..moveTo(0, 0)
          ..relativeLineTo(-5, 9)
          ..relativeLineTo(10, 0)
          ..close(),
        paint,
      );
      canvas.restore();
    }
    canvas.drawCircle(origin, 4, paint..color = Colors.white);
  }

  @override
  bool shouldRepaint(_MeterPainter old) =>
      old.power != power || old.angle != angle || old.spin != spin;
}
