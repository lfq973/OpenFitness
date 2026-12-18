package org.openfitness.community.android;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.Locale;

/** One clock and one PCM voice for both countdown ticks and the free metronome.
 * State is process-local: reopening the app never restores or starts sound by itself.
 * All deadlines use elapsedRealtime; neither wall-clock edits nor screen-off change them.
 */
public final class PulseService extends Service {
    private static final String CHANNEL = "openfitness_pulse_v1";
    private static final int NOTIFICATION = 4102;
    private static final Object LOCK = new Object();
    private static final State STATE = new State();
    private static final int SAMPLE_RATE = 48000;
    private static final int PULSE_MILLIS = 75;
    private static final long WAKE_LEASE_MILLIS = 10 * 60 * 1000L;

    private static final class State {
        boolean beat;
        String mode = "idle";
        long remainingMillis;
        long deadline;
        int total;
        String label = "";
        String key = "";
        String error = "";
    }

    private HandlerThread thread;
    private Handler worker;
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private AudioTrack voice;
    private PowerManager.WakeLock wakeLock;
    private NotificationManager notifications;
    private boolean focused;
    private boolean receiverRegistered;
    private volatile boolean destroyed;
    private volatile boolean foreground;
    private volatile boolean idleStop;
    private volatile int latestStartId;
    private int handledStartId;
    private long nextPulse;
    private long nextCue;
    private long quietUntil;
    private int cues;
    private long renewWakeAt;
    private String previousNotification = "";

    /** Called from the visible Activity/JS bridge. Notification Stop uses the same intent. */
    public static void command(Context context, String action, int seconds, String label, String key) {
        if (!("beat".equals(action) || "start".equals(action) || "pause".equals(action)
                || "resume".equals(action) || "cancel".equals(action) || "stop".equals(action))) {
            synchronized (LOCK) { STATE.error = "无法识别计时操作。"; }
            return;
        }
        if ("start".equals(action) && (seconds <= 0 || seconds > 7200)) {
            synchronized (LOCK) { STATE.error = "计时范围为 1 到 7200 秒。"; }
            return;
        }
        Intent intent = new Intent(context.getApplicationContext(), PulseService.class)
                .setAction(action).putExtra("seconds", seconds)
                .putExtra("label", label == null ? "" : label)
                .putExtra("key", key == null ? "" : key);
        try {
            // API 26 is the app minimum. Permission to display notifications is
            // deliberately NOT a prerequisite for starting this foreground service.
            context.getApplicationContext().startForegroundService(intent);
        } catch (RuntimeException failure) {
            synchronized (LOCK) { STATE.error = "未能启动后台计时，请回到应用重试。"; }
        }
    }

    /** Safe on WebView's bridge thread. Computes live remaining time without an audio tick. */
    public static String snapshot() {
        synchronized (LOCK) {
            try {
                return new JSONObject().put("beat", STATE.beat).put("mode", STATE.mode)
                        .put("remaining", remainingSeconds(SystemClock.elapsedRealtime()))
                        .put("total", STATE.total).put("label", STATE.label)
                        .put("key", STATE.key).put("error", STATE.error).toString();
            } catch (JSONException impossible) {
                return "{\"beat\":false,\"mode\":\"idle\",\"remaining\":0,\"total\":0,\"label\":\"\",\"key\":\"\",\"error\":\"状态暂不可用\"}";
            }
        }
    }

    private static int remainingSeconds(long now) {
        long millis = "running".equals(STATE.mode)
                ? Math.max(0L, STATE.deadline - now) : STATE.remainingMillis;
        return (int) Math.min(Integer.MAX_VALUE, (Math.max(0L, millis) + 999L) / 1000L);
    }

    @Override public void onCreate() {
        super.onCreate();
        thread = new HandlerThread("OpenFitness-Pulse");
        thread.start();
        worker = new Handler(thread.getLooper());
        audioManager = (AudioManager) getSystemService(AUDIO_SERVICE);
        notifications = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        NotificationChannel channel = new NotificationChannel(CHANNEL, "训练节拍与倒计时", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("运行时显示训练计时，并可一键停止声音");
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setShowBadge(false);
        notifications.createNotificationChannel(channel);
        PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, getPackageName() + ":TrainingPulse");
        wakeLock.setReferenceCounted(false);
        IntentFilter noisy = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisyReceiver, noisy, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(noisyReceiver, noisy);
        receiverRegistered = true;
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (destroyed) return START_NOT_STICKY;
        idleStop = false;
        latestStartId = startId;
        try {
            Notification notification = notification();
            if (Build.VERSION.SDK_INT >= 29)
                startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(NOTIFICATION, notification);
            foreground = true;
        } catch (RuntimeException failure) {
            synchronized (LOCK) {
                pauseClock(SystemClock.elapsedRealtime());
                STATE.beat = false;
                STATE.error = "后台声音服务未能启动，请保持应用打开后重试。";
            }
            stopSelf();
            return START_NOT_STICKY;
        }
        final String action = intent == null || intent.getAction() == null ? "stop" : intent.getAction();
        final int seconds = intent == null ? 0 : intent.getIntExtra("seconds", 0);
        final String label = intent == null ? "" : intent.getStringExtra("label");
        final String key = intent == null ? "" : intent.getStringExtra("key");
        final int commandStartId = startId;
        worker.post(new Runnable() {
            @Override public void run() {
                if (!destroyed) { handledStartId = commandStartId; apply(action, seconds, label, key); }
            }
        });
        // A killed process must not restart an old timer or unexpectedly produce sound.
        return START_NOT_STICKY;
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    private void apply(String action, int seconds, String label, String key) {
        worker.removeCallbacks(pump);
        long now = SystemClock.elapsedRealtime();
        synchronized (LOCK) {
            STATE.error = "";
            switch (action) {
                case "beat":
                    STATE.beat = !STATE.beat;
                    if (STATE.beat && !"running".equals(STATE.mode)) nextPulse = now;
                    break;
                case "start":
                    if (seconds <= 0 || seconds > 7200) { STATE.error = "计时范围为 1 到 7200 秒。"; break; }
                    STATE.total = seconds;
                    STATE.remainingMillis = seconds * 1000L;
                    STATE.deadline = now + STATE.remainingMillis;
                    STATE.mode = "running";
                    STATE.label = label == null ? "" : label;
                    STATE.key = key == null ? "" : key;
                    cues = 0; quietUntil = 0; nextPulse = now + 1000L;
                    break;
                case "pause":
                    pauseClock(now);
                    cues = 0; quietUntil = 0;
                    break;
                case "resume":
                    if ("paused".equals(STATE.mode) && STATE.remainingMillis > 0) {
                        STATE.deadline = now + STATE.remainingMillis;
                        STATE.mode = "running";
                        nextPulse = now + 1000L;
                    }
                    break;
                case "cancel":
                    clearClock(); cues = 0; quietUntil = 0;
                    if (STATE.beat) nextPulse = now + 1000L;
                    break;
                case "stop":
                    STATE.beat = false; clearClock(); cues = 0; quietUntil = 0;
                    break;
                default:
                    STATE.error = "无法识别计时操作。";
            }
        }
        if (voice != null) {
            try { voice.pause(); } catch (IllegalStateException ignored) { }
        }
        pump.run();
    }

    // Caller holds LOCK. Fractional seconds survive pause/resume rather than being rounded up.
    private static void pauseClock(long now) {
        if ("running".equals(STATE.mode)) {
            STATE.remainingMillis = Math.max(0L, STATE.deadline - now);
            STATE.mode = STATE.remainingMillis == 0 ? "done" : "paused";
            STATE.deadline = 0;
        }
    }

    private static void clearClock() {
        STATE.mode = "idle"; STATE.remainingMillis = 0; STATE.deadline = 0;
        STATE.total = 0; STATE.label = ""; STATE.key = "";
    }

    private final Runnable pump = new Runnable() {
        @Override public void run() {
            if (destroyed) return;
            long now = SystemClock.elapsedRealtime();
            boolean running, beat;
            synchronized (LOCK) {
                if ("running".equals(STATE.mode) && now >= STATE.deadline) {
                    STATE.mode = "done"; STATE.remainingMillis = 0; STATE.deadline = 0;
                    cues = 3; nextCue = now; quietUntil = 0;
                }
                running = "running".equals(STATE.mode);
                beat = STATE.beat;
            }
            boolean active = running || beat || cues > 0 || quietUntil > now;
            if (!active) { becomeIdle(); return; }
            keepCpuAwake(now);
            if (!ensureAudio()) { interrupt("声音暂不可用，计时已暂停；请返回应用手动继续。"); return; }
            boolean play = false;
            if (cues > 0) {
                if (now >= nextCue) {
                    play = true; cues--; nextCue = now + 300L;
                    if (cues == 0) {
                        quietUntil = now + PULSE_MILLIS + 25L;
                        nextPulse = now + 1000L;
                    }
                }
            } else if (now >= quietUntil && (running || beat) && now >= nextPulse) {
                play = true;
                // Skip a delayed beat instead of producing a burst of catch-up clicks.
                nextPulse = nextPulse <= 0 ? now + 1000L
                        : nextPulse + ((now - nextPulse) / 1000L + 1L) * 1000L;
            }
            if (play && !playPulse()) { interrupt("声音播放中断，计时已暂停，请手动继续。"); return; }
            updateNotification();
            long next = now + 1000L;
            synchronized (LOCK) { if ("running".equals(STATE.mode)) next = Math.min(next, STATE.deadline); }
            if (cues > 0) next = Math.min(next, nextCue);
            else if (quietUntil > now) next = Math.min(next, quietUntil);
            else if (running || beat) next = Math.min(next, nextPulse);
            worker.postDelayed(this, Math.max(10L, next - SystemClock.elapsedRealtime()));
        }
    };

    private boolean ensureAudio() {
        try {
            AudioAttributes attributes = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
            if (!focused) {
                focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                        .setAudioAttributes(attributes).setWillPauseWhenDucked(true)
                        .setOnAudioFocusChangeListener(focusListener, worker).build();
                focused = audioManager.requestAudioFocus(focusRequest) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
                if (!focused) return false;
            }
            if (voice == null) {
                short[] pcm = pulsePcm();
                voice = new AudioTrack.Builder().setAudioAttributes(attributes)
                        .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                                .setSampleRate(SAMPLE_RATE).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                        .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(pcm.length * 2).build();
                // MODE_STATIC is STATE_NO_STATIC_DATA until its first successful write.
                if (voice.write(pcm, 0, pcm.length) != pcm.length || voice.getState() != AudioTrack.STATE_INITIALIZED) {
                    releaseVoice(); return false;
                }
            }
            return true;
        } catch (RuntimeException failure) { releaseVoice(); return false; }
    }

    /** A short, soft-attack wooden click; no media asset, network, or system volume changes. */
    private static short[] pulsePcm() {
        short[] pcm = new short[SAMPLE_RATE * PULSE_MILLIS / 1000];
        for (int i = 0; i < pcm.length; i++) {
            double t = i / (double) SAMPLE_RATE;
            double envelope = Math.min(1.0, t / 0.001) * Math.exp(-t / 0.011);
            double wave = Math.sin(2 * Math.PI * 1900 * t) + 0.32 * Math.sin(2 * Math.PI * 3100 * t);
            pcm[i] = (short) (wave * envelope * 0.30 * Short.MAX_VALUE);
        }
        return pcm;
    }

    private boolean playPulse() {
        try {
            // Only one AudioTrack exists; countdown, beat, and completion cues cannot overlap.
            voice.pause();
            if (voice.setPlaybackHeadPosition(0) != AudioTrack.SUCCESS) return false;
            voice.play();
            return true;
        } catch (RuntimeException failure) { return false; }
    }

    private final AudioManager.OnAudioFocusChangeListener focusListener = new AudioManager.OnAudioFocusChangeListener() {
        @Override public void onAudioFocusChange(int change) {
            if (change < 0 && !destroyed) interrupt("音频被其他应用或来电中断，已暂停计时并关闭节拍；请手动继续。");
            // Focus gain never automatically restarts sound after an interruption.
        }
    };

    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction()) && worker != null)
                worker.post(new Runnable() { @Override public void run() {
                    if (!destroyed) interrupt("音频输出已断开，已暂停计时并关闭节拍；请手动继续。");
                } });
        }
    };

    private void interrupt(String reason) {
        worker.removeCallbacks(pump);
        synchronized (LOCK) {
            pauseClock(SystemClock.elapsedRealtime()); STATE.beat = false; STATE.error = reason;
        }
        cues = 0; quietUntil = 0;
        becomeIdle();
    }

    private void keepCpuAwake(long now) {
        try {
            if (!wakeLock.isHeld() || now >= renewWakeAt) {
                if (wakeLock.isHeld()) wakeLock.release();
                wakeLock.acquire(WAKE_LEASE_MILLIS);
                renewWakeAt = now + WAKE_LEASE_MILLIS / 2;
            }
        } catch (RuntimeException failure) {
            synchronized (LOCK) { STATE.error = "系统未允许保持后台唤醒，锁屏计时可能受限。"; }
        }
    }

    private Notification notification() {
        String text;
        synchronized (LOCK) {
            if ("running".equals(STATE.mode) || "paused".equals(STATE.mode)) {
                int left = remainingSeconds(SystemClock.elapsedRealtime());
                text = (STATE.label.isEmpty() ? "训练计时" : STATE.label) + " · "
                        + String.format(Locale.ROOT, "%02d:%02d", left / 60, left % 60)
                        + ("paused".equals(STATE.mode) ? " · 已暂停" : "");
            } else if ("done".equals(STATE.mode)) text = STATE.beat ? "时间到 · 节拍继续" : "时间到";
            else text = STATE.beat ? "每秒一拍 · 节拍开启" : "训练计时";
        }
        Intent open = new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, PulseService.class).setAction("stop"),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.beat)
                .setContentTitle(getString(R.string.app_name) + " · 节拍与计时").setContentText(text)
                .setContentIntent(content).setOngoing(true).setOnlyAlertOnce(true)
                .setCategory(Notification.CATEGORY_SERVICE).setVisibility(Notification.VISIBILITY_PRIVATE)
                .addAction(0, "停止声音与计时", stop).build();
    }

    private void updateNotification() {
        if (!foreground || destroyed) return;
        String state;
        synchronized (LOCK) { state = STATE.mode + "|" + STATE.beat + "|" + STATE.label + "|" + remainingSeconds(SystemClock.elapsedRealtime()); }
        if (state.equals(previousNotification)) return;
        previousNotification = state;
        try { notifications.notify(NOTIFICATION, notification()); }
        catch (RuntimeException ignored) { /* Denied notification permission must not stop timing. */ }
    }

    private void releaseVoice() {
        if (voice != null) {
            try { voice.pause(); } catch (RuntimeException ignored) { }
            try { voice.release(); } catch (RuntimeException ignored) { }
            voice = null;
        }
    }

    private void releaseAudioAndWake() {
        releaseVoice();
        if (focusRequest != null) {
            AudioFocusRequest old = focusRequest; focusRequest = null; focused = false;
            try { audioManager.abandonAudioFocusRequest(old); } catch (RuntimeException ignored) { }
        }
        try { if (wakeLock != null && wakeLock.isHeld()) wakeLock.release(); } catch (RuntimeException ignored) { }
        renewWakeAt = 0;
    }

    private void becomeIdle() {
        worker.removeCallbacks(pump);
        releaseAudioAndWake();
        // A rapid Pause -> Resume may already have delivered a newer start ID
        // while this worker is still processing Pause. Do not kill that request.
        if (handledStartId != latestStartId) return;
        if (stopSelfResult(handledStartId)) {
            idleStop = true;
            if (foreground) { stopForeground(STOP_FOREGROUND_REMOVE); foreground = false; }
        }
    }

    @Override public void onTaskRemoved(Intent rootIntent) {
        if (worker != null) worker.post(new Runnable() { @Override public void run() {
            if (!destroyed) apply("stop", 0, "", "");
        } });
        super.onTaskRemoved(rootIntent);
    }

    @Override public void onDestroy() {
        destroyed = true;
        if (receiverRegistered) {
            try { unregisterReceiver(noisyReceiver); } catch (IllegalArgumentException ignored) { }
            receiverRegistered = false;
        }
        synchronized (LOCK) {
            if (!idleStop) {
                boolean active = STATE.beat || "running".equals(STATE.mode);
                pauseClock(SystemClock.elapsedRealtime()); STATE.beat = false;
                if (active) STATE.error = "后台服务已停止，计时已暂停；重新打开后可手动继续。";
            }
        }
        if (worker != null) {
            worker.removeCallbacksAndMessages(null);
            worker.post(new Runnable() { @Override public void run() { releaseAudioAndWake(); thread.quitSafely(); } });
        }
        if (foreground) { stopForeground(STOP_FOREGROUND_REMOVE); foreground = false; }
        super.onDestroy();
    }
}
