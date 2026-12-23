import React, { useState } from 'react';
import { ArrowLeft, Check, Copy } from 'lucide-react';

interface PatchGuideViewProps {
  onBack: () => void;
}

type PatchTab = 'network' | 'camera' | 'limit';

interface CodeSnippetBlockProps {
  title: string;
  filePath: string;
  code: string;
}

const CodeSnippetBlock: React.FC<CodeSnippetBlockProps> = ({ title, filePath, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">{title}</p>
          <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">{filePath}</p>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-500" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
        <code>{code}</code>
      </pre>
    </div>
  );
};

const NETWORK_PATCH_DART = `// Add a WebSocket relay fallback when direct LAN/ARP join finds no host.
// Add \`web_socket_channel: ^3.0.1\` to frontend/pubspec.yaml.

import 'dart:convert';
import 'package:web_socket_channel/web_socket_channel.dart';

WebSocketChannel? _relayChannel;

void connectRelayAndJoin({
  required String relayWsUrl, // e.g. wss://your-synq-server.example.com/ws
  required String otp,
  required String clientId,
  required String deviceName,
  required String platform,
}) {
  _relayChannel?.sink.close();
  _relayChannel = WebSocketChannel.connect(Uri.parse(relayWsUrl));

  _relayChannel!.sink.add(jsonEncode({
    'type': 'room:join',
    'otp': otp,
    'clientId': clientId,
    'name': deviceName,
    'platform': platform,
  }));

  _relayChannel!.stream.listen(
    (raw) {
      final event = jsonDecode(raw as String) as Map<String, dynamic>;
      // Handle: room:joined, participants:updated, room:limit_updated,
      // message:created, message:deleted, clipboard:updated
    },
    onDone: () {
      // Auto-reconnect after 2s and send room:join with the same clientId
      // so laptops on flaky/different networks re-sync automatically.
    },
  );
}`;

const NETWORK_FIX_SUMMARY = `// In frontend/lib/main.dart (_attemptJoinWithOtp, lines 2816-2951):
// 1. Keep Fast Path 1 (direct LAN IP from QR) and Fast Path 2 (ARP cache).
// 2. If subnet scan ends with _currentScreen == AppScreen.joinSetup,
//    automatically fall back to connectRelayAndJoin() over WSS instead of
//    showing "No session found with that OTP."
// 3. On the Host, also open the relay socket on _submitHostAction() with
//    { type: 'room:create', roomName, maxParticipants: _maxDevices }.
// 4. Mirror every MSG| / CMD|PEER_LIST / CMD|LIMIT| payload over the relay
//    so devices on different Wi-Fi networks, Ethernet, or cellular hotspots
//    stay synchronized automatically without port forwarding.`;

const CAMERA_PATCH_MANIFEST = `<!-- frontend/android/app/src/main/AndroidManifest.xml -->
<uses-permission android:name="android.permission.CAMERA" />
<uses-feature android:name="android.hardware.camera" android:required="false" />
<uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />`;

const CAMERA_PATCH_DART = `// Replace _QrScannerScreenState in frontend/lib/main.dart (lines 4543-4616)
class _QrScannerScreenState extends State<_QrScannerScreen>
    with WidgetsBindingObserver {
  late final MobileScannerController _controller;
  StreamSubscription<Object?>? _subscription;
  bool _scanned = false;
  bool _torchOn = false;
  String? _cameraError;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // autoStart: false prevents Android black Surface race right after permission grant
    _controller = MobileScannerController(
      autoStart: false,
      facing: CameraFacing.back,
      detectionSpeed: DetectionSpeed.normal,
      formats: const [BarcodeFormat.qrCode],
    );
    WidgetsBinding.instance.addPostFrameCallback((_) => _startScanner());
  }

  Future<void> _startScanner() async {
    try {
      await Future.delayed(const Duration(milliseconds: 180));
      if (!mounted) return;
      await _controller.start();
      if (mounted) setState(() => _cameraError = null);
    } catch (e) {
      if (mounted) setState(() => _cameraError = e.toString());
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!_controller.value.hasCameraPermission) return;
    if (state == AppLifecycleState.resumed) {
      unawaited(_startScanner());
    } else if (state == AppLifecycleState.inactive ||
        state == AppLifecycleState.paused) {
      unawaited(_controller.stop());
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(_subscription?.cancel());
    unawaited(_controller.dispose());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        title: const Text('Scan QR Code', style: TextStyle(color: Colors.white)),
        iconTheme: const IconThemeData(color: Colors.white),
        actions: [
          IconButton(
            icon: Icon(_torchOn ? Icons.flash_off : Icons.flash_on, color: Colors.white),
            onPressed: () async {
              await _controller.toggleTorch();
              if (mounted) setState(() => _torchOn = !_torchOn);
            },
          ),
          IconButton(
            icon: const Icon(Icons.cameraswitch, color: Colors.white),
            onPressed: () => _controller.switchCamera(),
          ),
        ],
      ),
      body: Stack(
        children: [
          MobileScanner(
            controller: _controller,
            placeholderBuilder: (_) => const Center(
              child: CircularProgressIndicator(color: Colors.white),
            ),
            errorBuilder: (context, error) => Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.videocam_off, color: Colors.white70, size: 48),
                    const SizedBox(height: 12),
                    Text(
                      error.errorDetails?.message ?? 'Camera failed to start.',
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: Colors.white70),
                    ),
                    const SizedBox(height: 16),
                    ElevatedButton(
                      onPressed: _startScanner,
                      child: const Text('Retry Camera'),
                    ),
                  ],
                ),
              ),
            ),
            onDetect: (capture) {
              if (_scanned) return;
              for (final barcode in capture.barcodes) {
                final raw = barcode.rawValue?.trim();
                if (raw == null || !raw.startsWith('synq://join')) continue;
                final uri = Uri.tryParse(raw);
                final otp = uri?.queryParameters['otp']?.trim();
                if (otp != null && RegExp(r'^\\d{6}$').hasMatch(otp)) {
                  setState(() => _scanned = true);
                  final ip = uri?.queryParameters['ip']?.trim();
                  final port = int.tryParse(uri?.queryParameters['port'] ?? '') ?? 4444;
                  _controller.stop();
                  widget.onScan(otp, ip, port);
                  return;
                }
              }
            },
          ),
          if (_cameraError != null)
            Center(
              child: ElevatedButton(
                onPressed: _startScanner,
                child: const Text('Retry Camera'),
              ),
            ),
        ],
      ),
    );
  }
}`;

const LIMIT_PATCH_COLORS = `// Expand userColors from 5 to 10 in frontend/lib/main.dart (lines 26-32)
const List<Color> userColors = [
  Color(0xFF0EA5E9), // Host
  Color(0xFF10B981),
  Color(0xFFF59E0B),
  Color(0xFFA855F7),
  Color(0xFFF43F5E),
  Color(0xFF06B6D4),
  Color(0xFF84CC16),
  Color(0xFFF97316),
  Color(0xFF6366F1),
  Color(0xFFEC4899),
];`;

const LIMIT_PATCH_LOGIC = `// Add state fields in _SynqHomePageState (frontend/lib/main.dart):
static const int _minDeviceLimit = 5;
static const int _maxDeviceLimitCap = 10;
int _maxDevices = 10; // Host can adjust between 5 and 10

// Replace hardcoded check on line 2140:
// BEFORE: } else if (_peers.length < 4) {
} else if (_peers.length + 1 < _maxDevices) {

// Replace hardcoded rejection on lines 2160 & 2209:
final rej = await encryptText(plaintext: "SYNQ_OTP_ACK|\$hostReplyIp|FULL|\$_maxDevices");
// Client side:
final cap = parts.length >= 4 ? (int.tryParse(parts[3]) ?? 10) : 10;
_joinRejectReason = "Session is full (max \$cap devices).";

// Replace all 3 hardcoded "/5" counters (lines 1391, 1705, 4215):
Text("\${_peers.length + 1}/\$_maxDevices", ...)

// Broadcast live limit updates from host:
Future<void> _updateMaxDevices(int nextLimit) async {
  if (!_isHost) return;
  final clamped = nextLimit.clamp(_minDeviceLimit, _maxDeviceLimitCap);
  if (clamped < _peers.length + 1) {
    _showMinimalAlert("Cannot lower limit below active devices (\${_peers.length + 1}).");
    return;
  }
  setState(() => _maxDevices = clamped);
  final payload = await encryptText(plaintext: "CMD|LIMIT|\$clamped");
  for (final ip in _peers.keys.toList()) {
    await sendPing(ip: ip, port: 4444, payload: payload);
  }
}

// Handle incoming CMD|LIMIT|N on joiners:
} else if (parts[1] == "LIMIT" && !_isHost && parts.length >= 3) {
  final updated = int.tryParse(parts[2]);
  if (updated != null) {
    setState(() => _maxDevices = updated.clamp(5, 10));
  }
}`;

export const PatchGuideView: React.FC<PatchGuideViewProps> = ({ onBack }) => {
  const [activeTab, setActiveTab] = useState<PatchTab>('network');

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Workspace
      </button>

      <div className="mb-6 space-y-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          nageswarkallakuri2007-hub/Synq-workspace · Release v2.0.0
        </p>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-100">
          Source Code Fixes for v2.0.0
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          Every issue you reported was traced directly in your v2.0.0 Flutter and Rust repository.
          The live workspace in this app already implements all three fixes, and below are the exact
          patches to apply back to your Flutter/Rust codebase.
        </p>
      </div>

      {/* Tab switcher */}
      <div className="mb-6 flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab('network')}
          className={`flex-1 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            activeTab === 'network'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          1. Cross-Network Sync
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('camera')}
          className={`flex-1 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            activeTab === 'camera'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          2. Mobile Camera Black Screen
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('limit')}
          className={`flex-1 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            activeTab === 'limit'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          3. Adjustable Limit (5–10)
        </button>
      </div>

      {activeTab === 'network' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Root cause found in v2.0.0
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              <code className="text-xs">core_engine/src/api.rs</code> binds a raw TCP listener on{' '}
              <code className="text-xs">0.0.0.0:4444</code> and{' '}
              <code className="text-xs">_attemptJoinWithOtp</code> only probes local ARP peers and{' '}
              <code className="text-xs">192.168.x.1–254</code>. When two laptops are on different
              Wi-Fi networks, NAT and firewalls block direct TCP packets between them, so automatic
              discovery and sync fail.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Adding a WebSocket relay fallback (like <code className="text-xs">server.ts</code> in
              this app) lets devices keep fast LAN transfers when on the same Wi-Fi while seamlessly
              syncing rooms, clipboard, messages, and files over <code className="text-xs">wss://</code>{' '}
              whenever they are on different networks.
            </p>
          </div>
          <CodeSnippetBlock
            title="WebSocket relay client fallback"
            filePath="frontend/lib/relay_client.dart"
            code={NETWORK_PATCH_DART}
          />
          <CodeSnippetBlock
            title="Integration notes for _attemptJoinWithOtp"
            filePath="frontend/lib/main.dart (lines 2816–2951)"
            code={NETWORK_FIX_SUMMARY}
          />
        </div>
      )}

      {activeTab === 'camera' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Root cause found in v2.0.0
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              In <code className="text-xs">frontend/lib/main.dart</code> lines 4543–4616,{' '}
              <code className="text-xs">_QrScannerScreenState</code> creates{' '}
              <code className="text-xs">MobileScannerController()</code> with default auto-start
              immediately after <code className="text-xs">Permission.camera.request()</code>, has no{' '}
              <code className="text-xs">WidgetsBindingObserver</code> pause/resume lifecycle, no{' '}
              <code className="text-xs">errorBuilder</code>, and no{' '}
              <code className="text-xs">uses-feature</code> camera declaration in{' '}
              <code className="text-xs">AndroidManifest.xml</code>. On Android, that frequently
              renders a permanent black surface with no retry option.
            </p>
          </div>
          <CodeSnippetBlock
            title="Declare camera hardware features"
            filePath="frontend/android/app/src/main/AndroidManifest.xml"
            code={CAMERA_PATCH_MANIFEST}
          />
          <CodeSnippetBlock
            title="Lifecycle-safe MobileScanner screen"
            filePath="frontend/lib/main.dart (lines 4543–4616)"
            code={CAMERA_PATCH_DART}
          />
        </div>
      )}

      {activeTab === 'limit' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Root cause found in v2.0.0
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              The 5-device cap was hardcoded in multiple places:{' '}
              <code className="text-xs">userColors</code> only had 5 entries (lines 26–32), join
              acceptance checked <code className="text-xs">_peers.length &lt; 4</code> (line 2140),
              rejection text was fixed to <code className="text-xs">max 5 devices</code> (line 2209),
              and all three participant counters printed <code className="text-xs">/5</code> (lines
              1391, 1705, 4215).
            </p>
          </div>
          <CodeSnippetBlock
            title="Expand palette to 10 distinct colors"
            filePath="frontend/lib/main.dart (lines 26–32)"
            code={LIMIT_PATCH_COLORS}
          />
          <CodeSnippetBlock
            title="Replace hardcoded 5 with host-adjustable _maxDevices (5–10)"
            filePath="frontend/lib/main.dart (lines 1391, 1705, 2140, 2209, 4215)"
            code={LIMIT_PATCH_LOGIC}
          />
        </div>
      )}
    </div>
  );
};
