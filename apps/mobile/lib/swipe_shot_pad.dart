import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'putt_power.dart';

/// Two-stage pull and forward swipe golf shot pad with live TV preview
/// and pin-target power guide matching the desktop WebGL golf controls.
class SwipeShotPad extends StatefulWidget {
  const SwipeShotPad({
    super.key,
    required this.enabled,
    required this.isShortGame,
    this.isPutt = false,
    required this.straightAssist,
    this.swingLimit = 1,
    required this.targetPowerNorm,
    this.targetLabel,
    this.clubSynced = true,
    required this.clubShortLabel,
    required this.effectiveMaxM,
    required this.distanceToPinM,
    required this.onPreview,
    required this.onShoot,
    this.lastShotSummary,
    this.shotInFlight = false,
  });

  final bool enabled;
  final bool isShortGame;
  final bool isPutt;
  final bool straightAssist;
  final double swingLimit;
  final double? targetPowerNorm;
  final String? targetLabel;
  final bool clubSynced;
  final String clubShortLabel;
  final double effectiveMaxM;
  final double distanceToPinM;
  final String? lastShotSummary;
  final bool shotInFlight;
  final void Function(double? power, double faceDeg) onPreview;
  final void Function(double power, double deviationDeg, double sideSpin)
  onShoot;

  @override
  State<SwipeShotPad> createState() => _SwipeShotPadState();
}

class _SwipeShotPadState extends State<SwipeShotPad> {
  bool _dragging = false;
  bool _fired = false;
  Offset _startPos = Offset.zero;
  Offset _pivot = Offset.zero;
  double _returnProgress = 0;

  double _pullPower = 0;

  double _faceDeg = 0;
  int _lastHapticBucket = -1;
  bool _wasNearPin = false;

  void _resetGestureState() {
    _dragging = false;
    _pullPower = 0;
    _returnProgress = 0;
    _faceDeg = 0;
    _lastHapticBucket = -1;
    _wasNearPin = false;
  }

  void _commitShot(double rawPower) {
    if (_fired || !widget.enabled || widget.shotInFlight) return;
    _fired = true;
    final power = rawPower.clamp(0.06, 1.0);
    final deviationDeg = widget.straightAssist ? 0.0 : _faceDeg;
    final sideSpin = (widget.straightAssist || widget.isShortGame)
        ? 0.0
        : (_faceDeg / 18.0).clamp(-1.0, 1.0);
    setState(_resetGestureState);
    widget.onPreview(null, 0);
    HapticFeedback.heavyImpact();
    widget.onShoot(power, deviationDeg, sideSpin);
  }

  void _cancelGesture() {
    if (!_dragging) return;
    setState(_resetGestureState);
    widget.onPreview(null, 0);
  }

  @override
  void didUpdateWidget(covariant SwipeShotPad oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (_dragging &&
        (!widget.enabled ||
            widget.shotInFlight ||
            oldWidget.clubShortLabel != widget.clubShortLabel)) {
      _resetGestureState();
      _fired = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) widget.onPreview(null, 0);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final padHeight = constraints.maxHeight;
        final pullRangePx = widget.isShortGame
            ? (padHeight * 0.48).clamp(64.0, 200.0)
            : (padHeight * 0.38).clamp(54.0, 160.0);
        final activePower = _pullPower;

        final pinNorm = widget.targetPowerNorm;
        final pinPct = pinNorm != null ? (pinNorm * 100).round() : null;

        final faceLabel = widget.straightAssist || _faceDeg.abs() < 1.5
            ? 'Geradeaus'
            : _faceDeg < 0
            ? 'Draw ${(-_faceDeg).round()}°'
            : 'Fade ${_faceDeg.round()}°';

        return GestureDetector(
          behavior: HitTestBehavior.opaque,
          onPanStart: (details) {
            if (!widget.enabled || widget.shotInFlight) return;
            _fired = false;
            _dragging = true;
            _startPos = details.localPosition;
            _pivot = _startPos;
            _returnProgress = 0;
            _pullPower = 0;
            _faceDeg = 0;
            _lastHapticBucket = 0;
            _wasNearPin = false;
            setState(() {});
          },
          onPanUpdate: (details) {
            if (!_dragging || _fired) return;
            final pos = details.localPosition;
            // The deepest point determines power. Only the return path shapes the shot.
            if (pos.dy >= _pivot.dy) {
              _pivot = pos;
              final pull = ((pos.dy - _startPos.dy) / pullRangePx).clamp(
                0.0,
                1.0,
              );
              _pullPower = widget.isPutt ? puttPower(pull) : pull;
            }
            final forward = _pivot.dy - pos.dy;
            final requiredTravel = widget.isShortGame
                ? ((_pivot.dy - _startPos.dy) * 0.75).clamp(18.0, 90.0)
                : ((_pivot.dy - _startPos.dy) * 0.60).clamp(16.0, 74.0);
            _returnProgress = (forward / requiredTravel).clamp(0.0, 1.0);
            final currentPower = _pullPower;
            final bucket = (currentPower * 4).floor();
            if (bucket != _lastHapticBucket && bucket > 0) {
              _lastHapticBucket = bucket;
              HapticFeedback.selectionClick();
            }
            if (pinNorm != null) {
              final nearPin = (currentPower - pinNorm).abs() <= 0.03;
              if (nearPin && !_wasNearPin) {
                HapticFeedback.selectionClick();
              }
              _wasNearPin = nearPin;
            }

            final drift = pos.dx - _pivot.dx;
            final slope =
                (drift.abs() - 3).clamp(0.0, double.infinity) *
                drift.sign /
                math.max(35.0, forward);
            _faceDeg = widget.straightAssist || forward < 6
                ? 0
                : (slope * (widget.isShortGame ? 10 : 30)).clamp(-18.0, 18.0);
            widget.onPreview(currentPower, _faceDeg);
            if (currentPower >= 0.08 && _returnProgress >= 1) {
              _commitShot(currentPower);
              return;
            }
            setState(() {});
          },
          onPanEnd: (_) => _cancelGesture(),
          onPanCancel: _cancelGesture,
          child: Stack(
            fit: StackFit.expand,
            children: [
              CustomPaint(
                painter: _SwipePadPainter(
                  dragging: _dragging,
                  power: activePower,
                  progress: _returnProgress,
                  faceDeg: _faceDeg,
                  maxFaceDeg: widget.isShortGame ? 14.0 : 18.0,
                  swingLimit: widget.swingLimit,
                  targetPowerNorm: pinNorm,
                  straightAssist: widget.straightAssist,
                  disabled: !widget.enabled || widget.shotInFlight,
                ),
              ),
              // Top status overlay inside pad
              Positioned(
                top: 2,
                left: 34,
                right: 8,
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    if (pinPct != null)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xffe7c655)
                              .withValues(alpha: 0.22),
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(
                            color: const Color(0xffb58d1c),
                            width: 1,
                          ),
                        ),
                        child: Text(
                          '${widget.targetLabel ?? "Ziel"} · $pinPct %',
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            color: Color(0xff5f4704),
                          ),
                        ),
                      )
                    else
                      Flexible(
                        child: Text(
                          !widget.clubSynced
                              ? '${widget.clubShortLabel} · …'
                              : widget.distanceToPinM > widget.effectiveMaxM
                              ? 'Fahne außer Reichweite'
                              : 'Keine Zielprognose',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: Color(0xff38574a),
                          ),
                        ),
                      ),
                    if (widget.lastShotSummary != null && !_dragging) ...[
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          'Letzter · ${widget.lastShotSummary}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: Color(0xff38574a),
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              // Live power readout or idle instruction centered cleanly
              Positioned(
                bottom: 8,
                left: 34,
                right: 8,
                child: IgnorePointer(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (_dragging) ...[
                        Text(
                          '${(activePower * 100).round()} %',
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w900,
                            color: Color(0xff112e25),
                          ),
                        ),
                        if (!widget.isShortGame)
                          Text(
                            _returnProgress == 0
                                ? '↑ Nach vorne wischen'
                                : faceLabel,
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                              color: Color(0xff2c5d49),
                            ),
                          ),
                      ] else
                        Text(
                          widget.shotInFlight
                              ? 'Ball fliegt auf dem TV …'
                              : !widget.enabled
                              ? 'Bereit machen …'
                              : 'Nach unten ziehen,\ndann nach oben wischen',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 14,
                            height: 1.25,
                            fontWeight: FontWeight.w700,
                            color: widget.shotInFlight
                                ? const Color(0xff2c5d49)
                                : const Color(0xff365649),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _SwipePadPainter extends CustomPainter {
  const _SwipePadPainter({
    required this.dragging,
    required this.power,
    required this.progress,
    required this.faceDeg,
    required this.maxFaceDeg,
    required this.swingLimit,
    required this.targetPowerNorm,
    required this.straightAssist,
    required this.disabled,
  });

  final bool dragging;
  final double power;
  final double progress;
  final double faceDeg;
  final double maxFaceDeg;
  final double swingLimit;
  final double? targetPowerNorm;
  final bool straightAssist;
  final bool disabled;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..isAntiAlias = true;

    // 1. Left vertical power gauge (0-100%)
    const barLeft = 6.0;
    const barRight = 22.0;
    const barTop = 10.0;
    final barBottom = size.height - 10.0;
    final barHeight = math.max(1.0, barBottom - barTop);

    final track = RRect.fromRectAndRadius(
      Rect.fromLTRB(barLeft, barTop, barRight, barBottom),
      const Radius.circular(8),
    );
    canvas.save();
    canvas.clipRRect(track);
    canvas.drawRRect(track, paint..color = const Color(0xffd7dcc7));

    if (power > 0) {
      final fillTop = barBottom - barHeight * power.clamp(0.0, 1.0);
      final nearTarget =
          targetPowerNorm != null && (power - targetPowerNorm!).abs() <= 0.04;
      canvas.drawRect(
        Rect.fromLTRB(barLeft, fillTop, barRight, barBottom),
        paint
          ..color = nearTarget
              ? const Color(0xff2aa45a)
              : const Color(0xff195e44),
      );
    }
    if (swingLimit < 1) {
      final y = barBottom - barHeight * swingLimit;
      canvas.drawRect(
        Rect.fromLTRB(barLeft, barTop, barRight, y),
        paint
          ..color = power > swingLimit
              ? const Color(0xe6e32c23)
              : const Color(0x99f54a39),
      );
      canvas.drawRect(
        Rect.fromLTRB(barLeft, y - 1, barRight, y + 1),
        paint..color = const Color(0xff9a221b),
      );
    }
    canvas.restore();

    canvas.drawRRect(
      track,
      paint
        ..color = const Color(0xff7d9387)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.4,
    );

    // 25 / 50 / 75% tick marks
    paint.style = PaintingStyle.stroke;
    paint.strokeWidth = 1.2;
    paint.color = const Color(0xff5e7569).withValues(alpha: 0.5);
    for (var i = 1; i < 4; i++) {
      final y = barBottom - barHeight * i / 4;
      canvas.drawLine(Offset(barLeft + 3, y), Offset(barRight - 3, y), paint);
    }

    // Target pin power marker across gauge + subtle lane line
    if (targetPowerNorm case final target?) {
      final pinY = barBottom - barHeight * target.clamp(0.0, 1.0);
      paint
        ..color = const Color(0xffc99712)
        ..strokeWidth = 2.6;
      canvas.drawLine(
        Offset(barLeft - 3, pinY),
        Offset(barRight + 6, pinY),
        paint,
      );

      paint
        ..color = const Color(0xffc99712).withValues(alpha: 0.25)
        ..strokeWidth = 1.2;
      canvas.drawLine(
        Offset(barRight + 8, pinY),
        Offset(size.width - 12, pinY),
        paint,
      );
    }

    // 2. Center interactive swipe lane
    final laneLeft = barRight + 14.0;
    final laneRight = size.width - 10.0;
    final laneCenterX = (laneLeft + laneRight) * 0.5;
    final restY = size.height * 0.34;
    final pullSpan = (size.height * 0.42).clamp(60.0, 140.0);

    // Vertical dashed guide line
    paint
      ..color = const Color(0xff8fa397).withValues(alpha: 0.55)
      ..strokeWidth = 2;
    for (var y = 26.0; y < size.height - 52.0; y += 12) {
      canvas.drawLine(
        Offset(laneCenterX, y),
        Offset(laneCenterX, math.min(y + 6, size.height - 52.0)),
        paint,
      );
    }

    // Pull ribbon from rest point to puck
    final puckDx = straightAssist
        ? 0.0
        : (faceDeg / maxFaceDeg) *
              math.min(54.0, (laneRight - laneLeft) * 0.25);
    final puckPos = dragging
        ? Offset(
            laneCenterX + puckDx,
            restY + power * pullSpan * (1 - progress),
          )
        : Offset(laneCenterX, restY);

    if (dragging && power > 0.02) {
      paint
        ..color = const Color(0xff2aa45a).withValues(alpha: 0.26)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 12
        ..strokeCap = StrokeCap.round;
      canvas.drawLine(Offset(laneCenterX, restY), puckPos, paint);
    }

    // Origin tee marker
    paint
      ..style = PaintingStyle.fill
      ..color = const Color(0xff7d9387).withValues(alpha: 0.55);
    canvas.drawCircle(Offset(laneCenterX, restY), 6, paint);

    // Interactive golf-ball puck
    final puckRadius = dragging ? 24.0 : 21.0;
    paint.color = disabled
        ? const Color(0xffb5c0b9)
        : dragging
        ? const Color(0xff195e44)
        : const Color(0xffffffff);
    canvas.drawCircle(
      puckPos.translate(0, 3),
      puckRadius + 1,
      Paint()..color = const Color(0x25112e25),
    );
    canvas.drawCircle(puckPos, puckRadius, paint);
    if (!disabled && !dragging) {
      final dimple = Paint()..color = const Color(0xffe0eae4);
      for (int i = 0; i < 10; i++) {
        canvas.drawCircle(
          puckPos + Offset.fromDirection(i * math.pi / 5, 15),
          1.6,
          dimple,
        );
      }
    }
    paint
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.4
      ..color = dragging ? const Color(0xffc7f370) : const Color(0xff195e44);
    canvas.drawCircle(puckPos, puckRadius, paint);

    // Arrow cues inside/above/below idle puck
    if (!dragging && !disabled) {
      paint
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.2
        ..strokeCap = StrokeCap.round
        ..color = const Color(0xff195e44);
      final cy = puckPos.dy + puckRadius + 14;
      canvas.drawLine(
        Offset(laneCenterX, puckPos.dy + puckRadius + 4),
        Offset(laneCenterX, cy + 6),
        paint,
      );
      canvas.drawLine(
        Offset(laneCenterX - 6, cy),
        Offset(laneCenterX, cy + 6),
        paint,
      );
      canvas.drawLine(
        Offset(laneCenterX + 6, cy),
        Offset(laneCenterX, cy + 6),
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(_SwipePadPainter old) =>
      old.dragging != dragging ||
      old.power != power ||
      old.progress != progress ||
      old.faceDeg != faceDeg ||
      old.maxFaceDeg != maxFaceDeg ||
      old.swingLimit != swingLimit ||
      old.targetPowerNorm != targetPowerNorm ||
      old.straightAssist != straightAssist ||
      old.disabled != disabled;
}
