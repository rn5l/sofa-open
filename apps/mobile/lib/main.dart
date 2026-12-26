import 'dart:async';
import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:swing/swing.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'motion.dart';
import 'motion_permission.dart';
import 'address_pose.dart';
import 'cast_display.dart';
import 'cast_game_bridge.dart';
import 'examples.dart';
import 'home_shell.dart';
import 'swing_meter.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
  final prefs = await SharedPreferences.getInstance();
  runApp(
    MaterialApp(
      title: 'Sofa Open',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xffb6e369),
          brightness: Brightness.dark,
        ),
        scaffoldBackgroundColor: const Color(0xff09261e),
        appBarTheme: const AppBarTheme(backgroundColor: Color(0xff09261e)),
      ),
      home: GolfHomeShell(prefs: prefs),
    ),
  );
}

class SensorLab extends StatefulWidget {
  const SensorLab({
    super.key,
    this.source = deviceMotion,
    this.prefs,
    this.cast,
  });
  final SharedPreferences? prefs;
  final Stream<Motion> Function() source;
  final CastGameBridge? cast;
  @override
  State<SensorLab> createState() => _SensorLabState();
}

class _SensorLabState extends State<SensorLab> with WidgetsBindingObserver {
  static const prompts = {
    Phase.rest: 'Telefon ruhig halten',
    Phase.learn: 'Einmal langsam in Ausholrichtung drehen',
    Phase.ready: 'Zur Grundhaltung zurückkehren',
    Phase.armed: 'Bereit zum Ausholen',
    Phase.backswing: 'Ausholen',
    Phase.downswing: 'Abschwung',
    Phase.contact: 'Virtueller Kontakt',
  };
  static const clubs = {
    'iron': 'Eisen',
    'driver': 'Driver',
    'wedge': 'Wedge',
    'putter': 'Putter',
  };
  AddressPose address = AddressPose();
  bool calibrationConfirmed = false;
  int? previousUs;
  SwingTrace? trace;
  int intended = 50;
  bool writing = false;
  String? saved;
  final history = <V3>[];
  StreamSubscription<Motion>? subscription;
  Detector detector = Detector();
  String club = 'iron';
  bool chipMode = false;
  bool autoArm = true;
  bool _manualPaused = false;
  bool left = false;
  int turn = 0, lastPaint = 0;
  final session = DateTime.now().microsecondsSinceEpoch.toString();
  String message = 'Telefon fest greifen und kurze Bewegungen ausführen.';
  Map<String, Object>? result;

  final log = <Map<String, dynamic>>[];
  final references = <String, double>{};
  bool get putt => club == 'putter';
  bool get chip => club == 'wedge' && chipMode;
  String get profile => '${left ? "left" : "right"}-${putt ? "putt" : "swing"}';
  double get reference {
    final base =
        references[profile] ??
        (putt ? Detector.fullPuttDeg : Detector.fullSwingDeg);
    return chip ? base * Detector.chipScale : base;
  }
  double get minAngle => putt ? 8 : 30;
  double get maxAngle => putt ? 90 : 220;

  void saveReference(double value) {
    setState(() => references[profile] = value);
    widget.prefs?.setDouble('reference-$profile', value);
  }

  Widget _accuracyPanel() {
    final shots = log.reversed
        .where(
          (row) =>
              row['profile'] == profile &&
              row['power'] is num &&
              row['intendedPowerPct'] is num &&
              row['referenceDeg'] == reference,
        )
        .take(10)
        .toList();
    if (shots.isEmpty) return const SizedBox.shrink();
    final errors = shots
        .map(
          (shot) =>
              (shot['power'] as num) * 100 - (shot['intendedPowerPct'] as num),
        )
        .toList();
    final avg = errors.fold<double>(0, (v, e) => v + e.abs()) / errors.length;
    return ExpansionTile(
      tilePadding: EdgeInsets.zero,
      title: Text('Zielvergleich · ${shots.length} Versuche'),
      subtitle: Text(
        'Mittlere Abweichung ${avg.toStringAsFixed(1)} Prozentpunkte',
      ),
      children: [
        Text(
          '${left ? "Links" : "Rechts"} · ${putt ? "Putt" : "Schwung"} · ${reference.round()}° Referenz',
        ),
        for (var i = 0; i < shots.length; i++)
          ListTile(
            dense: true,
            leading: Icon(
              errors[i].abs() < 5
                  ? Icons.check_circle_outline
                  : errors[i] > 0
                  ? Icons.north
                  : Icons.south,
              color: errors[i].abs() < 5
                  ? LabCard.accent
                  : const Color(0xffffc36f),
            ),
            title: Text(
              "Ziel ${shots[i]['intendedPowerPct']} %   ·   Ist ${((shots[i]['power'] as num) * 100).round()} %",
            ),
            trailing: Text(
              '${errors[i] > 0 ? "+" : ""}${errors[i].round()} Pkt.',
            ),
          ),
      ],
    );
  }

  void saveLog() {
    widget.prefs?.setStringList('swings-v1', log.map(jsonEncode).toList());
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    for (final key in [
      'left-swing',
      'right-swing',
      'left-putt',
      'right-putt',
    ]) {
      final value = widget.prefs?.getDouble('reference-$key');
      if (value != null) references[key] = value;
    }
    for (final row in widget.prefs?.getStringList('swings-v1') ?? <String>[]) {
      log.add(jsonDecode(row) as Map<String, dynamic>);
    }
  }

  void stop(String reason) {
    subscription?.cancel();
    subscription = null;
    detector = Detector();
    address = AddressPose();
    calibrationConfirmed = false;
    _manualPaused = false;
    history.clear();
    previousUs = null;
    lastPaint = 0;
    message = reason;
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed && subscription != null) {
      setState(() => stop('Messung pausiert. Zum Fortfahren neu kalibrieren.'));
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    subscription?.cancel();
    super.dispose();
  }

  void start() {
    stop('');
    result = null;
    trace = null;
    if (motionPermissionNeedsPrompt) {
      unawaited(_requestAndStart());
      return;
    }
    _listenSensors();
  }

  Future<void> _requestAndStart() async {
    final permission = await requestMotionPermissionIfNeeded();
    if (!mounted) return;
    if (permission != MotionPermissionStatus.granted) {
      setState(
        () => stop(
          permission == MotionPermissionStatus.needsGesture
              ? 'Bitte erneut auf „Sensoren starten“ tippen, um Sensoren freizugeben.'
              : 'Bewegungssensoren wurden im Browser nicht freigegeben.',
        ),
      );
      return;
    }
    _listenSensors();
  }

  void _armSwing({required bool automatic}) {
    turn++;
    saved = null;
    trace = null;
    if (!automatic) result = null;
    detector.arm(
      putt: putt,
      chip: chip,
      left: left,
      fullAngleDeg: reference,
      ignoreMotionUs: automatic ? 250000 : 120000,
    );
  }

  void _listenSensors() {
    subscription = widget.source().listen(
      (sample) {
        final previous = detector.phase;
        final wasReady = address.ready;
        final waitingArmed = previous == Phase.armed;
        address.update(
          sample.us,
          sample.gyro,
          sample.acceleration,
          waitingArmed ? Phase.ready : previous,
          relaxed: putt || chip,
        );
        if (!address.ready) _manualPaused = false;
        if (waitingArmed && autoArm && !address.ready) {
          detector.cancel();
        }
        final hit = detector.sample(
          sample.us,
          sample.gyro,
          sample.acceleration,
        );
        if (address.ready && !wasReady) {
          calibrationConfirmed = true;
          HapticFeedback.mediumImpact();
        }
        if (previous == Phase.armed && detector.phase == Phase.backswing) {
          trace = SwingTrace(detector.calibration, previousUs ?? sample.us);
        }
        if (detector.phase == Phase.backswing ||
            detector.phase == Phase.downswing ||
            hit != null) {
          trace?.add(sample);
        }
        previousUs = sample.us;
        history.add(sample.gyro);
        if (history.length > 180) history.removeAt(0);
        if (hit != null) {
          result = hit.event(
            eventId: 'lab-$session-$turn',
            sessionId: session,
            turnId: 'turn-$turn',
            playerId: 'local',
            club: club,
            aimDeg: 0,
          );
          log.add({
            ...result!,
            'profile': profile,
            'intendedPowerPct': intended,
            'backswingDeg': detector.backswingDeg,
            'referenceDeg': detector.referenceDeg,
            'sampleRateHz': detector.rateHz,
            'selectedAsReference': false,
            'timeUtc': DateTime.now().toUtc().toIso8601String(),
          });
          if (log.length > 200) log.removeAt(0);
          saveLog();
          HapticFeedback.lightImpact();
        }
        if (autoArm &&
            !_manualPaused &&
            !writing &&
            address.ready &&
            (detector.phase == Phase.ready ||
                detector.phase == Phase.contact)) {
          _armSwing(automatic: true);
        }
        if (sample.us - lastPaint >= 50000 ||
            previous != detector.phase ||
            wasReady != address.ready) {
          lastPaint = sample.us;
          setState(() {});
        }
      },
      onError: (Object error) => setState(
        () => stop(
          'Keine verwertbaren Sensordaten. Sensoren und Zugriff prüfen.',
        ),
      ),
    );
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final active = subscription != null;
    final inMotion =
        active &&
        (detector.phase == Phase.backswing ||
            detector.phase == Phase.downswing);
    final waitingArmed = active && detector.phase == Phase.armed;
    final ready =
        waitingArmed ||
        detector.phase == Phase.ready ||
        detector.phase == Phase.contact;
    final swinging =
        active &&
        detector.phase.index >= Phase.armed.index &&
        detector.phase != Phase.contact;
    final hint = !active
        ? (message.isEmpty ? 'Sensoren starten' : message)
        : ready
        ? waitingArmed
              ? 'Bereit · jetzt ausholen'
              : address.ready
              ? 'Bereit zum Schwung'
              : 'Zur Ausgangslage zurück'
        : prompts[detector.phase]!;
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(
        title: const Text(
          'Schwunglabor',
          style: TextStyle(fontWeight: FontWeight.w700),
        ),
        actions: [
          CastDisplay(
            cast: widget.cast,
            shot: log.lastOrNull,
            hint: [
              if (active && detector.notice.isNotEmpty) detector.notice,
              hint,
            ].join(' · '),
            livePower: swinging ? detector.powerCeiling : null,
          ),
        ],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              decoration: BoxDecoration(
                color: const Color(0xfff2f1e2),
                borderRadius: BorderRadius.circular(16),
              ),
              child: Theme(
                data: ThemeData(colorSchemeSeed: const Color(0xff35624b)),
                child: DefaultTextStyle(
                  style: const TextStyle(
                    color: Color(0xff112e25),
                    fontSize: 15,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (calibrationConfirmed)
                        Row(
                          children: [
                            const Icon(
                              Icons.check_circle_outline,
                              color: Color(0xff35624b),
                            ),
                            const SizedBox(width: 8),
                            const Expanded(
                              child: Text(
                                'Kalibriert',
                                style: TextStyle(fontWeight: FontWeight.w700),
                              ),
                            ),
                            TextButton(
                              onPressed: inMotion ? null : start,
                              child: const Text('Neu kalibrieren'),
                            ),
                          ],
                        )
                      else ...[
                        const Text(
                          'Kalibrierung',
                          style: TextStyle(fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 4),
                      ],
                      Text(
                        hint,
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                      if (!calibrationConfirmed)
                        OutlinedButton(
                          onPressed: active && !ready ? null : start,
                          child: Text(
                            active ? 'Neu kalibrieren' : 'Sensoren starten',
                          ),
                        ),
                      if (detector.phase == Phase.contact)
                        const Text('Virtueller Kontakt'),
                      if (active && detector.notice.isNotEmpty)
                        Text(detector.notice),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(height: 12),
            LayoutBuilder(
              builder: (context, constraints) {
                final meter = SwingMeter(
                  power: inMotion
                      ? detector.powerCeiling
                      : result?['power'] as double?,
                  deviation: inMotion
                      ? detector.deviationDeg
                      : result?['deviationDeg'] as double?,
                  spin: inMotion
                      ? detector.sideSpin
                      : result?['sideSpin'] as double?,
                  live: inMotion,
                );
                final sensors = LabCard(
                  title: 'Sensordaten',
                  chart: CustomPaint(painter: _Trace(List.of(history))),
                  footer: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Wrap(
                        spacing: 10,
                        children: [
                          Text('X', style: TextStyle(color: Color(0xff98dd94))),
                          Text('Y', style: TextStyle(color: Color(0xffffbd65))),
                          Text('Z', style: TextStyle(color: Color(0xff89c9ff))),
                        ],
                      ),
                      Text(
                        '${detector.rateHz.round()} Hz · rad/s',
                        style: const TextStyle(color: LabCard.muted),
                      ),
                      if (detector.gapMs > 0)
                        Text('Messlücke ${detector.gapMs} ms'),
                    ],
                  ),
                );
                if (constraints.maxWidth < 290) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      IntrinsicHeight(child: meter),
                      const SizedBox(height: 8),
                      IntrinsicHeight(child: sensors),
                    ],
                  );
                }
                return IntrinsicHeight(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Expanded(child: meter),
                      const SizedBox(width: 8),
                      Expanded(child: sensors),
                    ],
                  ),
                );
              },
            ),
            const SizedBox(height: 12),
            ConstrainedBox(
              constraints: const BoxConstraints(
                minHeight: 108,
                minWidth: double.infinity,
              ),
              child: FilledButton(
                style: FilledButton.styleFrom(
                  backgroundColor: LabCard.accent,
                  foregroundColor: const Color(0xff112e25),
                  disabledBackgroundColor: const Color(0xff244437),
                  disabledForegroundColor: LabCard.muted,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                  ),
                ),
                onPressed: swinging
                    ? () => setState(() {
                        _manualPaused = true;
                        detector.cancel();
                      })
                    : active && ready && address.ready && !writing
                    ? () {
                        if (!address.ready) return;
                        setState(() {
                          _manualPaused = false;
                          _armSwing(automatic: false);
                        });
                        HapticFeedback.heavyImpact();
                      }
                    : null,
                child: Text(
                  inMotion
                      ? 'Versuch abbrechen'
                      : waitingArmed
                      ? 'Bereit · abbrechen'
                      : 'Probeschwung starten',
                  style: const TextStyle(
                    fontSize: 23,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              children: clubs.entries
                  .map(
                    (entry) => ChoiceChip(
                      label: Text(entry.value),
                      selected: club == entry.key,
                      onSelected: inMotion
                          ? null
                          : (_) => setState(() {
                              if (waitingArmed) detector.cancel();
                              club = entry.key;
                            }),
                    ),
                  )
                  .toList(),
            ),
            if (club == 'wedge')
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Chip-Modus (Pendel ohne Spin)'),
                subtitle: const Text(
                  'Nutzt Richtungserkennung wie beim Putten, kürzerer Ausholweg',
                ),
                value: chipMode,
                onChanged: inMotion
                    ? null
                    : (value) => setState(() {
                        if (waitingArmed) detector.cancel();
                        chipMode = value;
                      }),
              ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Automatisch starten'),
              subtitle: const Text(
                'Aktiviert jeden Schwung in der Ausgangslage selbstständig',
              ),
              value: autoArm,
              onChanged: inMotion
                  ? null
                  : (value) => setState(() {
                      autoArm = value;
                      _manualPaused = false;
                      if (!value && waitingArmed) detector.cancel();
                    }),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Linkshändig'),
              value: left,
              onChanged: inMotion
                  ? null
                  : (value) => setState(() {
                      left = value;
                      if (active) {
                        stop('Griff gewechselt. Bitte neu kalibrieren.');
                      }
                    }),
            ),
            if (active && ready)
              Wrap(
                spacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  const Text('Geplante Stärke'),
                  for (final value in [25, 50, 75, 100])
                    ChoiceChip(
                      label: Text('$value % Ziel'),
                      selected: intended == value,
                      onSelected: (_) => setState(() => intended = value),
                    ),
                ],
              ),
            ExpansionTile(
              title: Text('Vollausschlag bei ${reference.round()}°'),
              children: [
                Text(
                  putt
                      ? 'Referenz für Putts'
                      : 'Referenz für Driver, Eisen und Wedge',
                ),
                Slider(
                  min: minAngle,
                  max: maxAngle,
                  divisions: (maxAngle - minAngle).round(),
                  value: reference,
                  label: '${reference.round()}°',
                  onChanged: inMotion
                      ? null
                      : (value) => setState(() {
                          if (waitingArmed) detector.cancel();
                          references[profile] = value;
                        }),
                  onChangeEnd: inMotion ? null : saveReference,
                ),
                const Text(
                  'Oder spiele einen für dich vollen Probeschwung und übernimm seinen Winkel.',
                ),
              ],
            ),
            if (!inMotion && log.isNotEmpty) _accuracyPanel(),
            if (result case final r?) ...[
              const Divider(height: 32),
              Text(
                'Letzter Schlag · ${clubs[r['club']]}',
                style: text.titleLarge,
              ),
              Text(
                'Stärke ${((r['power'] as double) * 100).round()} % · Abweichung ${(r['deviationDeg'] as double).toStringAsFixed(1)}°',
              ),
              Text(
                'Ausholen ${r['backswingMs']} ms · Abschwung ${r['downswingMs']} ms',
              ),
              if (trace != null && saved != r['eventId'])
                Wrap(
                  spacing: 8,
                  children: [
                    for (final rating in SwingRating.values)
                      OutlinedButton(
                        onPressed: writing
                            ? null
                            : () async {
                                final row = log.last;
                                final id = r['eventId'] as String;
                                final example = trace!.example(
                                  Map.of(row),
                                  row['intendedPowerPct'] as int,
                                  rating == SwingRating.matches,
                                  rating: rating,
                                );
                                setState(() => writing = true);
                                try {
                                  await saveExample(example, id);
                                  if (mounted) setState(() => saved = id);
                                } catch (e) {
                                  if (context.mounted) {
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(
                                        content: Text(
                                          'Speichern fehlgeschlagen: $e',
                                        ),
                                      ),
                                    );
                                  }
                                } finally {
                                  if (mounted) setState(() => writing = false);
                                }
                              },
                        child: Text(rating.label),
                      ),
                  ],
                ),
              if (saved == r['eventId'])
                const Text('Sensorbeispiel gespeichert'),
              if (log.isNotEmpty && log.last['eventId'] == r['eventId']) ...[
                Text(
                  'Ausholwinkel ${(log.last['backswingDeg'] as double).toStringAsFixed(1)}° von ${log.last['referenceDeg']}°',
                ),
                if (!swinging &&
                    profile == log.last['profile'] &&
                    log.last['backswingDeg'] >= minAngle &&
                    log.last['backswingDeg'] <= maxAngle)
                  OutlinedButton(
                    onPressed: () {
                      saveReference(
                        (log.last['backswingDeg'] as double).roundToDouble(),
                      );
                      log.last['selectedAsReference'] = true;
                      saveLog();
                    },
                    child: const Text('Als meinen Vollschwung übernehmen'),
                  ),
              ],
              TextButton(
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: jsonEncode(r)));
                  if (context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Schlagereignis kopiert')),
                    );
                  }
                },
                child: const Text('Ereignis kopieren'),
              ),
            ],
            Builder(
              builder: (ctx) => TextButton.icon(
                icon: const Icon(Icons.share),
                label: const Text('Trainingsdaten als Datei teilen'),
                onPressed: () async {
                  final box = ctx.findRenderObject() as RenderBox;
                  try {
                    await shareExamples(
                      List.of(log),
                      box.localToGlobal(Offset.zero) & box.size,
                    );
                  } catch (e) {
                    if (ctx.mounted) {
                      ScaffoldMessenger.of(ctx).showSnackBar(
                        SnackBar(content: Text('Export fehlgeschlagen: $e')),
                      );
                    }
                  }
                },
              ),
            ),
            if (log.isNotEmpty)
              TextButton(
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: jsonEncode(log)));
                  if (context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Testprotokoll kopiert')),
                    );
                  }
                },
                child: Text('Testprotokoll kopieren (${log.length})'),
              ),
          ],
        ),
      ),
    );
  }
}

class _Trace extends CustomPainter {
  const _Trace(this.values);
  final List<V3> values;
  @override
  void paint(Canvas canvas, Size size) {
    final colors = [
      const Color(0xff98dd94),
      const Color(0xffffbd65),
      const Color(0xff89c9ff),
    ];
    final grid = Paint()..color = const Color(0xff3f6655);
    for (var row = 1; row < 4; row++) {
      final y = size.height * row / 4;
      canvas.drawLine(Offset(0, y), Offset(size.width, y), grid);
    }
    for (var column = 1; column < 4; column++) {
      final x = size.width * column / 4;
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), grid);
    }
    for (var axis = 0; axis < 3; axis++) {
      final path = Path();
      for (var i = 0; i < values.length; i++) {
        final v = values[i];
        final magnitude = [v.x, v.y, v.z][axis].clamp(-8, 8);
        final x = (180 - values.length + i) * size.width / 179;
        final y = size.height * (0.5 - magnitude / 17);
        if (i == 0) {
          path.moveTo(x, y);
        } else {
          path.lineTo(x, y);
        }
      }
      canvas.drawPath(
        path,
        Paint()
          ..color = colors[axis]
          ..strokeWidth = 2
          ..style = PaintingStyle.stroke,
      );
    }
  }

  @override
  bool shouldRepaint(_Trace oldDelegate) => true;
}
