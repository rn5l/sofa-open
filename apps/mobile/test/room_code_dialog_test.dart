import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sofa_open/room_code_dialog.dart';

void main() {
  testWidgets('uses no EditableText/TextField and supports keypad entry/clear', (
    tester,
  ) async {
    String? submitted;
    bool? dialogResult;

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => ElevatedButton(
              onPressed: () async {
                dialogResult = await showRoomCodeDialog(
                  context,
                  onSubmit: (code) async {
                    submitted = code;
                    return null;
                  },
                );
              },
              child: const Text('Open'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();

    expect(find.byType(EditableText), findsNothing);
    expect(find.byType(TextField), findsNothing);

    final connectBtn = find.widgetWithText(FilledButton, 'Verbinden');
    expect(tester.widget<FilledButton>(connectBtn).onPressed, isNull);

    await tester.tap(find.text('4'));
    await tester.tap(find.text('8'));
    await tester.tap(find.text('9'));
    await tester.pump();
    await tester.tap(find.byIcon(Icons.backspace_outlined));
    await tester.tap(find.text('2'));
    await tester.tap(find.text('1'));
    await tester.pump();

    expect(tester.widget<FilledButton>(connectBtn).onPressed, isNotNull);

    await tester.tap(find.byIcon(Icons.clear));
    await tester.pump();
    expect(tester.widget<FilledButton>(connectBtn).onPressed, isNull);

    for (final digit in ['4', '8', '2', '1']) {
      await tester.tap(find.text(digit));
    }
    await tester.pump();
    await tester.tap(connectBtn);
    await tester.pumpAndSettle();

    expect(submitted, '4821');
    expect(dialogResult, isTrue);
  });

  testWidgets('shows error and allows retry without closing dialog', (
    tester,
  ) async {
    var attempts = 0;
    bool? dialogResult;

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => ElevatedButton(
              onPressed: () async {
                dialogResult = await showRoomCodeDialog(
                  context,
                  initialCode: '1234',
                  onSubmit: (code) async {
                    attempts++;
                    if (code == '1234') return 'Raum nicht gefunden';
                    return null;
                  },
                );
              },
              child: const Text('Open'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();

    await tester.tap(find.widgetWithText(FilledButton, 'Verbinden'));
    await tester.pumpAndSettle();

    expect(find.text('Raum nicht gefunden'), findsOneWidget);
    expect(dialogResult, isNull);

    await tester.tap(find.byIcon(Icons.backspace_outlined));
    await tester.pump();
    await tester.tap(find.text('5'));
    await tester.pump();
    expect(find.text('Raum nicht gefunden'), findsNothing);

    await tester.tap(find.widgetWithText(FilledButton, 'Verbinden'));
    await tester.pumpAndSettle();

    expect(attempts, 2);
    expect(dialogResult, isTrue);
  });

  testWidgets('renders without overflow on 320x568 with text scale 1.2', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(320, 568));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            textScaler: const TextScaler.linear(1.2),
          ),
          child: child!,
        ),
        home: Scaffold(
          body: Builder(
            builder: (context) => ElevatedButton(
              onPressed: () => showRoomCodeDialog(
                context,
                initialCode: '90',
                onSubmit: (_) async => 'Raum nicht gefunden',
              ),
              child: const Text('Open'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(find.byType(EditableText), findsNothing);
  });
}
