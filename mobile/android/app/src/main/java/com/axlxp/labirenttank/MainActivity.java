package com.axlxp.labirenttank;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

/**
 * The whole app is one full-screen WebView showing mobile/web (packed into the APK as assets).
 * JavaScript reaches the parts a web page cannot do itself (opening a room, finding rooms) through `LT`.
 */
public class MainActivity extends Activity {
    // The page is served from this made-up address (straight from the APK, nothing is downloaded):
    // unlike file:// it allows Web Workers, and unlike https:// it may open ws:// connections on the LAN.
    private static final String ORIGIN = "http://localhost";
    private static final int FIRST_PORT = 8480;

    private WebView web;
    private Relay relay;
    private final Discovery discovery = new Discovery();
    private WifiManager.MulticastLock multicastLock;
    private WifiManager.WifiLock wifiLock;
    private ConnectivityManager.NetworkCallback wifiCallback;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setVolumeControlStream(AudioManager.STREAM_MUSIC); // the volume keys always change the game's volume
        web = new WebView(this);
        web.setBackgroundColor(0xFF1D2128);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setTextZoom(100); // the layout does not depend on the system font size
        web.setWebViewClient(new AssetClient());
        web.addJavascriptInterface(new Bridge(), "LT");
        setContentView(web);
        useWifi();
        web.loadUrl(ORIGIN + "/index.html");
    }

    @Override
    protected void onDestroy() {
        stopRoom();
        discovery.stopListening();
        release();
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (wifiCallback != null) cm.unregisterNetworkCallback(wifiCallback);
        cm.bindProcessToNetwork(null);
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) hideBars();
    }

    @SuppressWarnings("deprecation")
    private void hideBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c == null) return;
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            c.hide(WindowInsets.Type.systemBars());
        } else {
            web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    /** The page decides what "back" does; on the main menu the app closes. */
    @SuppressWarnings("deprecation")
    @SuppressLint("GestureBackNavigation")
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.onBack && window.onBack())", r -> {
            if (!"true".equals(r)) finish();
        });
    }

    // ---------------------------------------------------------------- network

    /**
     * On a Wi-Fi without internet (for example a friend's hotspot with mobile data off) Android sends the
     * app's traffic over mobile data, and the other phones cannot be reached. So the app is tied to Wi-Fi
     * while there is one. If this phone is the hotspot there is no such network and nothing is changed.
     */
    private void useWifi() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        wifiCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network n) {
                cm.bindProcessToNetwork(n);
                discovery.refresh();
            }

            @Override
            public void onLost(Network n) {
                cm.bindProcessToNetwork(null);
                discovery.refresh();
            }
        };
        NetworkRequest wifi = new NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build();
        cm.registerNetworkCallback(wifi, wifiCallback);
    }

    /** Receive broadcasts, and keep the Wi-Fi radio out of power saving (it causes 100+ ms delays). */
    private synchronized void acquire() {
        if (multicastLock != null) return;
        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        multicastLock = wm.createMulticastLock("labirent-tank");
        multicastLock.setReferenceCounted(false);
        multicastLock.acquire();
        int mode = Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
        wifiLock = wm.createWifiLock(mode, "labirent-tank");
        wifiLock.setReferenceCounted(false);
        wifiLock.acquire();
    }

    private synchronized void release() {
        if (multicastLock == null) return;
        multicastLock.release();
        wifiLock.release();
        multicastLock = null;
        wifiLock = null;
    }

    private synchronized void stopRoom() {
        discovery.stopBeacon();
        if (relay != null) relay.close();
        relay = null;
    }

    /** Called from JavaScript (on a background thread). */
    private final class Bridge {
        @JavascriptInterface
        public String version() {
            return BuildConfig.VERSION_NAME;
        }

        /** Opens a room: {"port":8480,"token":".."}, or {"error":".."} */
        @JavascriptInterface
        public String openRoom(String name) {
            synchronized (MainActivity.this) {
                stopRoom();
                acquire();
                String token = UUID.randomUUID().toString();
                try {
                    relay = new Relay(FIRST_PORT, token);
                } catch (IOException e) {
                    return "{\"error\":" + Discovery.quote(String.valueOf(e.getMessage())) + "}";
                }
                discovery.startBeacon(relay.port(), version(), name.replace('\n', ' '));
                return "{\"port\":" + relay.port() + ",\"token\":\"" + token + "\"}";
            }
        }

        @JavascriptInterface
        public void closeRoom() {
            stopRoom();
        }

        @JavascriptInterface
        public void search(boolean on) {
            if (on) {
                acquire();
                discovery.startListening();
            } else {
                discovery.stopListening();
            }
        }

        @JavascriptInterface
        public String rooms() {
            return discovery.roomsJson();
        }

        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public void vibrate(int ms) {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator() || ms <= 0 || ms > 1000) return;
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
            else v.vibrate(ms);
        }

        /** This phone's local addresses, separated by commas. */
        @JavascriptInterface
        public String ips() {
            List<String> ips = Discovery.localIps();
            StringBuilder sb = new StringBuilder();
            for (String ip : ips) sb.append(sb.length() > 0 ? "," : "").append(ip);
            return sb.toString();
        }
    }

    // ---------------------------------------------------------------- the page, from the APK

    private final class AssetClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
            String url = req.getUrl().toString();
            String path = req.getUrl().getPath();
            if (url.startsWith(ORIGIN + "/") && path != null) {
                try {
                    return new WebResourceResponse(mime(path), "utf-8", 200, "OK",
                            Collections.singletonMap("Cache-Control", "no-store"), getAssets().open(path.substring(1)));
                } catch (IOException ignored) {
                }
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                    Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
            return true; // the app never leaves its own page
        }

        private String mime(String p) {
            if (p.endsWith(".html")) return "text/html";
            if (p.endsWith(".js")) return "text/javascript";
            if (p.endsWith(".css")) return "text/css";
            if (p.endsWith(".png")) return "image/png";
            if (p.endsWith(".webp")) return "image/webp";
            return "application/octet-stream";
        }
    }
}
