package com.axlxp.labirenttank;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * The room server that runs inside the host's phone: a small WebSocket (RFC 6455) relay.
 *
 * It knows nothing about the game. The game runs in JavaScript (a Web Worker) on the host's phone, which
 * connects here as "the host"; every player (the host's own screen included) connects as a client.
 *
 *   ws://127.0.0.1:port/host?k=token   the host's worker (needs the token, only one)
 *   ws://ip:port/join                  a player
 *
 * Players send and receive plain messages. Messages to/from the host carry a prefix:
 *   relay -> host:  "+7|ip" player 7 connected, "-7|" player 7 left, "7|text" message from player 7
 *   host -> relay:  "7|text" to player 7, "*|text" to everybody, "~|text" to everybody but droppable
 *                   (skipped for a player whose connection is behind), "~7|text" the same for one player,
 *                   "!7|" disconnect player 7, "." keep-alive
 *
 * Plain Java without Android classes, so it can be tested on a computer (mobile/test).
 */
public final class Relay {
    private static final String WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    private static final int MAX_MSG = 1 << 16;
    private static final int MAX_CLIENTS = 16;
    private static final int QUEUE = 256;         // important messages waiting for one connection
    private static final int DROP_ABOVE = 6;      // droppable messages are skipped above this
    private static final int READ_TIMEOUT = 8000; // both sides send something at least every 2 s

    private final String token;
    private final ServerSocket server;
    private final AtomicInteger nextId = new AtomicInteger(1);
    private final Map<Integer, Conn> clients = new ConcurrentHashMap<>();
    private volatile Conn host;
    private volatile boolean closed;

    public Relay(int firstPort, String token) throws IOException {
        this.token = token;
        ServerSocket s = null;
        for (int p = firstPort; s == null; p++) {
            ServerSocket t = new ServerSocket();
            try {
                t.setReuseAddress(true);
                t.bind(new InetSocketAddress(p));
                s = t;
            } catch (IOException e) {
                t.close();
                if (p >= firstPort + 9) throw e;
            }
        }
        server = s;
        thread("relay-accept", this::acceptLoop);
    }

    public int port() {
        return server.getLocalPort();
    }

    public void close() {
        closed = true;
        try {
            server.close();
        } catch (IOException ignored) {
        }
        Conn h = host;
        if (h != null) h.close();
        for (Conn c : clients.values()) c.close();
    }

    private static void thread(String name, Runnable r) {
        Thread t = new Thread(r, name);
        t.setDaemon(true);
        t.start();
    }

    private void acceptLoop() {
        while (!closed) {
            try {
                Socket s = server.accept();
                thread("relay-conn", () -> serve(s));
            } catch (IOException e) {
                if (closed) return;
                try {
                    Thread.sleep(50);
                } catch (InterruptedException ignored) {
                }
            }
        }
    }

    // ---------------------------------------------------------------- one connection

    private void serve(Socket s) {
        Conn c = null;
        try {
            s.setTcpNoDelay(true);
            s.setSoTimeout(READ_TIMEOUT);
            DataInputStream in = new DataInputStream(new BufferedInputStream(s.getInputStream(), 8192));
            String path = handshake(in, s.getOutputStream());
            if (path == null) return;
            if (path.equals("/host?k=" + token)) {
                c = new Conn(s, in, 0);
                synchronized (this) {
                    if (host != null || closed) return;
                    host = c;
                }
            } else if (path.equals("/join")) {
                synchronized (this) {
                    if (host == null || closed || clients.size() >= MAX_CLIENTS) return;
                    c = new Conn(s, in, nextId.getAndIncrement());
                    clients.put(c.id, c);
                    host.send(text("+" + c.id + "|" + s.getInetAddress().getHostAddress()), true);
                }
            } else {
                return;
            }
            final Conn conn = c;
            thread("relay-write", conn::writeLoop);
            byte[] m;
            while ((m = conn.read()) != null) {
                if (conn.id == 0) fromHost(m);
                else {
                    Conn h = host;
                    if (h != null) h.send(join(text(conn.id + "|"), m, 0), true);
                }
            }
        } catch (Exception ignored) { // timeout or closed connection
        } finally {
            if (c != null) drop(c);
            try {
                s.close();
            } catch (IOException ignored) {
            }
        }
    }

    private synchronized void drop(Conn c) {
        c.close();
        if (c.id == 0) {
            if (host == c) {
                host = null;
                for (Conn p : clients.values()) p.close(); // the host left: the room is over
            }
        } else if (clients.remove(c.id) != null && host != null) {
            host.send(text("-" + c.id + "|"), true);
        }
    }

    private void fromHost(byte[] m) {
        int bar = 0;
        while (bar < m.length && bar < 12 && m[bar] != '|') bar++;
        if (bar == 0 || bar >= m.length || m[bar] != '|') return; // "." keep-alive or malformed
        byte kind = m[0];
        if (kind == '*' || (kind == '~' && bar == 1)) {
            byte[] f = frame(1, m, bar + 1);
            for (Conn c : clients.values()) c.sendFrame(f, kind == '*');
            return;
        }
        boolean kick = kind == '!', droppable = kind == '~';
        int id = 0;
        for (int i = kick || droppable ? 1 : 0; i < bar; i++) {
            if (m[i] < '0' || m[i] > '9') return;
            id = id * 10 + (m[i] - '0');
        }
        Conn c = clients.get(id);
        if (c == null) return;
        if (kick) c.close();
        else c.sendFrame(frame(1, m, bar + 1), !droppable);
    }

    private static byte[] text(String s) {
        return s.getBytes(StandardCharsets.UTF_8);
    }

    private static byte[] join(byte[] a, byte[] b, int from) {
        byte[] r = new byte[a.length + b.length - from];
        System.arraycopy(a, 0, r, 0, a.length);
        System.arraycopy(b, from, r, a.length, b.length - from);
        return r;
    }

    private static byte[] frame(int op, byte[] m, int from) {
        int n = m.length - from;
        byte[] head;
        if (n < 126) head = new byte[]{(byte) (0x80 | op), (byte) n};
        else if (n < 65536) head = new byte[]{(byte) (0x80 | op), 126, (byte) (n >> 8), (byte) n};
        else head = new byte[]{(byte) (0x80 | op), 127, 0, 0, 0, 0, (byte) (n >> 24), (byte) (n >> 16), (byte) (n >> 8), (byte) n};
        return join(head, m, from);
    }

    private static final class Conn {
        final Socket sock;
        final DataInputStream in;
        final int id; // 0: the host
        final LinkedBlockingQueue<byte[]> q = new LinkedBlockingQueue<>();
        volatile boolean closed;

        Conn(Socket sock, DataInputStream in, int id) {
            this.sock = sock;
            this.in = in;
            this.id = id;
        }

        void send(byte[] payload, boolean important) {
            sendFrame(frame(1, payload, 0), important);
        }

        void sendFrame(byte[] f, boolean important) {
            if (closed) return;
            int n = q.size();
            if (!important && n > DROP_ABOVE) return;
            if (n >= QUEUE) close(); // hopelessly behind: the player reconnects
            else q.add(f);
        }

        void close() {
            closed = true;
            q.clear();
            q.add(new byte[0]); // wakes the writer
            try {
                sock.close();
            } catch (IOException ignored) {
            }
        }

        void writeLoop() {
            try {
                OutputStream out = new BufferedOutputStream(sock.getOutputStream(), 16384);
                while (!closed) {
                    byte[] f = q.take();
                    while (f != null) {
                        out.write(f);
                        f = q.poll();
                    }
                    out.flush();
                }
            } catch (Exception e) {
                close();
            }
        }

        /** Reads one message; null when the connection is closed. */
        byte[] read() throws IOException {
            byte[] msg = new byte[0];
            while (true) {
                int b0 = in.readUnsignedByte(), b1 = in.readUnsignedByte();
                int op = b0 & 0x0F;
                long n = b1 & 0x7F;
                if (n == 126) n = in.readUnsignedShort();
                else if (n == 127) n = in.readLong();
                if ((b1 & 0x80) == 0 || n < 0 || msg.length + n > MAX_MSG) return null; // clients must mask
                byte[] mask = new byte[4];
                in.readFully(mask);
                byte[] p = new byte[(int) n];
                in.readFully(p);
                for (int i = 0; i < p.length; i++) p[i] ^= mask[i & 3];
                if (op == 8) return null;
                if (op == 9) sendFrame(frame(10, p, 0), true);
                else if (op <= 2) {
                    msg = msg.length == 0 ? p : join(msg, p, 0);
                    if ((b0 & 0x80) != 0) return msg;
                }
            }
        }
    }

    // ---------------------------------------------------------------- WebSocket handshake

    /** Answers the HTTP upgrade request. Returns the requested path, or null if it is not a WebSocket request. */
    private static String handshake(DataInputStream in, OutputStream out) throws Exception {
        StringBuilder sb = new StringBuilder();
        while (sb.length() < 4 || !sb.substring(sb.length() - 4).equals("\r\n\r\n")) {
            if (sb.length() > 8192) return null;
            sb.append((char) in.readUnsignedByte());
        }
        String[] lines = sb.toString().split("\r\n");
        String[] req = lines[0].split(" ");
        String key = null;
        for (String l : lines) {
            if (l.toLowerCase(Locale.ROOT).startsWith("sec-websocket-key:")) key = l.substring(18).trim();
        }
        if (req.length < 2 || key == null) {
            out.write(text("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"));
            out.flush();
            return null;
        }
        byte[] sha = MessageDigest.getInstance("SHA-1").digest(text(key + WS_GUID));
        out.write(text("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                + "Sec-WebSocket-Accept: " + base64(sha) + "\r\n\r\n"));
        out.flush();
        return req[1];
    }

    private static String base64(byte[] d) { // java.util.Base64 needs Android 8
        String abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < d.length; i += 3) {
            int v = (d[i] & 255) << 16 | (i + 1 < d.length ? (d[i + 1] & 255) << 8 : 0) | (i + 2 < d.length ? d[i + 2] & 255 : 0);
            sb.append(abc.charAt(v >> 18)).append(abc.charAt(v >> 12 & 63));
            sb.append(i + 1 < d.length ? abc.charAt(v >> 6 & 63) : '=').append(i + 2 < d.length ? abc.charAt(v & 63) : '=');
        }
        return sb.toString();
    }
}
