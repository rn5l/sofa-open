import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

/// Small vector postcard for the Dortmund lobby, entirely local.
class CourseBanner extends StatelessWidget {
  const CourseBanner({
    super.key,
    required this.name,
    required this.par,
    required this.holes,
    this.evening = false,
  });
  final String name;
  final int par;
  final int holes;
  final bool evening;

  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: BorderRadius.circular(26),
    child: CustomPaint(
      painter: _Resort(evening),
      child: SizedBox(
        height: 182,
        width: double.infinity,
        child: Padding(
          padding: const EdgeInsets.all(21),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              FractionallySizedBox(
                widthFactor: .68,
                child: FittedBox(
                  alignment: Alignment.centerLeft,
                  fit: BoxFit.scaleDown,
                  child: Text(
                    name.contains(' · ')
                        ? name.replaceFirst(' · ', '\n')
                        : name.replaceFirst(' ', '\n'),
                    style: const TextStyle(
                      color: Color(0xff103f39),
                      fontSize: 28,
                      height: 1.02,
                      letterSpacing: -1,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                ),
              ),
              const Spacer(),
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  '$holes LÖCHER    /    PAR $par',
                  style: const TextStyle(
                    color: Colors.white,
                    letterSpacing: 1.35,
                    fontWeight: FontWeight.w800,
                    fontSize: 12,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

class _Resort extends CustomPainter {
  const _Resort(this.evening);
  final bool evening;
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    final p = Paint();
    canvas.drawRect(
      Offset.zero & size,
      p
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: evening
              ? const [Color(0xffffb784), Color(0xffffefd1)]
              : const [Color(0xff9fdfef), Color(0xfffff8dd)],
        ).createShader(Rect.fromLTWH(0, 0, w, h * .65)),
    );
    p.shader = null;
    canvas.drawCircle(
      Offset(w * .86, 42),
      24,
      p..color = const Color(0xfffff4b7),
    );
    void ridge(int color, double y, double peak, double end) {
      canvas.drawPath(
        Path()
          ..moveTo(0, y)
          ..quadraticBezierTo(w * .44, peak, w, end)
          ..lineTo(w, h)
          ..lineTo(0, h)
          ..close(),
        p..color = Color(color),
      );
    }

    ridge(0xff91c8a9, 90, 120, 53);
    final rnd = math.Random(33);
    for (int i = 0; i < 47; i++) {
      final x = w * i / 46;
      final y = 116 - 30 * x / w;
      canvas.drawOval(
        Rect.fromCenter(
          center: Offset(x, y),
          width: 10 + rnd.nextDouble() * 21,
          height: 20 + rnd.nextDouble() * 26,
        ),
        p..color = Color(i.isEven ? 0xff378671 : 0xff56a376),
      );
    }
    ridge(0xff9ace65, 99, 108, 80);
    ridge(0xff57a95d, 127, 82, 103);
    canvas.drawPath(
      Path()
        ..moveTo(w * .28, 102)
        ..cubicTo(w * .82, 113, w * .14, 131, w * .71, h)
        ..lineTo(w, h)
        ..lineTo(w, 122)
        ..close(),
      p..color = const Color(0xffb4dc77),
    );
    canvas.drawOval(
      Rect.fromCenter(center: Offset(w * .77, 131), width: w * .49, height: 37),
      p..color = const Color(0xffdcf296),
    );
    canvas.drawOval(
      Rect.fromCenter(center: Offset(w * .77, 130), width: 13, height: 4),
      p..color = const Color(0xff174e41),
    );
    canvas.drawLine(
      Offset(w * .77, 130),
      Offset(w * .77, 38),
      p..strokeWidth = 2,
    );
    canvas.drawPath(
      Path()
        ..moveTo(w * .77, 38)
        ..relativeLineTo(38, 11)
        ..relativeLineTo(-38, 11)
        ..close(),
      p..color = const Color(0xffff664c),
    );
    ridge(0xff116152, 110, 125, h + 24);
    ridge(0xff0c493e, 125, 122, h + 45);
  }

  @override
  bool shouldRepaint(_Resort oldDelegate) => evening != oldDelegate.evening;
}
