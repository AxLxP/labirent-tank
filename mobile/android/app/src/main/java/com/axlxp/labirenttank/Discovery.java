package com.axlxp.labirenttank;

import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Finds rooms on the local network: the host broadcasts a small UDP packet every second, phones that are
 * looking for a room listen. Broadcasts are sent on every local interface, so this also works when the
 * host's phone is the hotspot. Plain Java without Android classes (tested in mobile/test).
 *
 * Packet: "LTANK1 \n port \n version \n room name" (without the spaces).
 */
public final class Discovery {
    public static final int UDP_PORT = 38381;
    private static final String MAGIC = "LTANK1";
    private static final long EXPIRE_MS = 4000;

    private static final class Room {
        String ip, version, name;
        int port;
        long seen;
    }

    private volatile Thread beacon, listener;
    private volatile DatagramSocket listenSocket;
    private final Map<String, Room> rooms = new ConcurrentHashMap<>();

    /** Local IPv4 interfaces (Wi-Fi, hotspot, Ethernet); mobile data and VPN interfaces are skipped. */
    private static List<InterfaceAddress> lan() {
        List<InterfaceAddress> out = new ArrayList<>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback() || ni.isPointToPoint()) continue;
                if (ni.getName().matches("(rmnet|ccmni|pdp|v4-|clat|tun|ppp|dummy|r_rmnet|seth).*")) continue;
                for (InterfaceAddress a : ni.getInterfaceAddresses()) {
                    if (a.getAddress() instanceof Inet4Address && a.getBroadcast() != null
                            && !a.getAddress().isLinkLocalAddress()) out.add(a);
                }
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    public static List<String> localIps() {
        List<String> out = new ArrayList<>();
        for (InterfaceAddress a : lan()) out.add(a.getAddress().getHostAddress());
        return out;
    }

    public synchronized void startBeacon(int port, String version, String name) {
        stopBeacon();
        byte[] msg = (MAGIC + "\n" + port + "\n" + version + "\n" + name).getBytes(StandardCharsets.UTF_8);
        Thread t = new Thread(() -> {
            while (beacon == Thread.currentThread()) {
                for (InterfaceAddress a : lan()) { // looked up every time: the hotspot may be turned on later
                    try (DatagramSocket s = new DatagramSocket(new InetSocketAddress(a.getAddress(), 0))) {
                        s.setBroadcast(true);
                        s.send(new DatagramPacket(msg, msg.length, a.getBroadcast(), UDP_PORT));
                    } catch (IOException ignored) {
                    }
                }
                try {
                    Thread.sleep(1000);
                } catch (InterruptedException e) {
                    return;
                }
            }
        }, "beacon");
        t.setDaemon(true);
        beacon = t;
        t.start();
    }

    public synchronized void stopBeacon() {
        Thread t = beacon;
        beacon = null;
        if (t != null) t.interrupt();
    }

    public synchronized void startListening() {
        stopListening();
        rooms.clear();
        Thread t = new Thread(() -> {
            while (listener == Thread.currentThread()) {
                try (DatagramSocket s = new DatagramSocket(null)) {
                    s.setReuseAddress(true);
                    s.setSoTimeout(1000);
                    s.bind(new InetSocketAddress(UDP_PORT));
                    listenSocket = s;
                    byte[] buf = new byte[512];
                    while (listener == Thread.currentThread()) {
                        DatagramPacket p = new DatagramPacket(buf, buf.length);
                        try {
                            s.receive(p);
                        } catch (SocketTimeoutException e) {
                            continue;
                        }
                        add(p.getAddress(), new String(buf, 0, p.getLength(), StandardCharsets.UTF_8));
                    }
                } catch (IOException e) {
                    try {
                        Thread.sleep(500);
                    } catch (InterruptedException ignored) {
                    }
                }
            }
        }, "discovery");
        t.setDaemon(true);
        listener = t;
        t.start();
    }

    /** Opens the socket again (after the phone switched to another network). */
    public void refresh() {
        DatagramSocket s = listenSocket;
        if (s != null) s.close();
    }

    public synchronized void stopListening() {
        listener = null;
        refresh();
    }

    private void add(InetAddress from, String text) {
        String[] f = text.split("\n", 4);
        if (f.length < 4 || !f[0].equals(MAGIC)) return;
        Room r = new Room();
        try {
            r.port = Integer.parseInt(f[1]);
        } catch (NumberFormatException e) {
            return;
        }
        if (r.port < 1 || r.port > 65535) return;
        r.ip = from.getHostAddress();
        r.version = f[2];
        r.name = f[3].length() > 24 ? f[3].substring(0, 24) : f[3];
        r.seen = System.nanoTime() / 1000000;
        if (rooms.size() < 50) rooms.put(r.ip + ":" + r.port, r);
    }

    /** Rooms heard in the last few seconds: [{"addr":"ip:port","name":"..","v":".."}] */
    public String roomsJson() {
        long now = System.nanoTime() / 1000000;
        StringBuilder sb = new StringBuilder("[");
        for (Map.Entry<String, Room> e : rooms.entrySet()) {
            Room r = e.getValue();
            if (now - r.seen > EXPIRE_MS) {
                rooms.remove(e.getKey());
                continue;
            }
            if (sb.length() > 1) sb.append(',');
            sb.append("{\"addr\":").append(quote(e.getKey())).append(",\"name\":").append(quote(r.name))
                    .append(",\"v\":").append(quote(r.version)).append('}');
        }
        return sb.append(']').toString();
    }

    static String quote(String s) {
        StringBuilder sb = new StringBuilder("\"");
        for (char c : s.toCharArray()) {
            if (c == '"' || c == '\\') sb.append('\\').append(c);
            else if (c < 32 || c == 0x2028 || c == 0x2029) sb.append(String.format("\\u%04x", (int) c));
            else sb.append(c);
        }
        return sb.append('"').toString();
    }
}
