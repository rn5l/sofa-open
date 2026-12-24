import 'dart:js_interop';
import 'dart:js_interop_unsafe';

@JS('DeviceMotionEvent')
external JSObject? get _deviceMotionEvent;

/// Requests iOS Safari 13+ DeviceMotion permission when required.
Future<bool> requestMotionPermissionIfNeeded() async {
  final ctor = _deviceMotionEvent;
  if (ctor == null) return false;
  if (!ctor.has('requestPermission')) return true;
  try {
    final promise = ctor.callMethod<JSPromise<JSString>>('requestPermission'.toJS);
    final res = await promise.toDart;
    return res.toDart == 'granted';
  } catch (_) {
    return false;
  }
}
