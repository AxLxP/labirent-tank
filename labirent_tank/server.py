"""Server: serves the game page to the browsers and talks to the players over WebSocket.

Only Python's standard library is used here (asyncio). The game loop runs 60 times a second in a
separate thread; networking runs in the asyncio event loop.
"""

import asyncio
import base64
import hashlib
import json
import os
import socket
import struct
import sys
import threading
import time
import webbrowser
from collections import deque

from . import physics
from .i18n import t
from .settings import C, TICK_RATE, load_settings, print_settings
from .game import Game, Input, dumps

WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
MAX_MSG = 1 << 16
SEND_QUEUE = 256

INDEX_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static", "index.html")


# ---------------------------------------------------------------- WebSocket connection

class Client:
    """One browser connection. send() may be called from any thread."""

    def __init__(self, loop, reader, writer):
        self.loop = loop
        self.reader = reader
        self.writer = writer
        self.q = deque()
        self.ev = asyncio.Event()
        self.closed = False

    def send(self, msg, important=True):
        if self.closed:
            return
        if len(self.q) >= SEND_QUEUE:
            if important:  # an important message cannot be queued: drop the connection, the client reconnects
                self.close()
            return
        self.q.append(msg)
        try:
            self.loop.call_soon_threadsafe(self.ev.set)
        except RuntimeError:
            pass

    def close(self):
        if self.closed:
            return
        self.closed = True
        try:
            self.loop.call_soon_threadsafe(self._close_now)
        except RuntimeError:
            pass

    def _close_now(self):
        self.ev.set()
        try:
            self.writer.close()
        except Exception:
            pass

    @staticmethod
    def frame(op, payload):
        n = len(payload)
        if n < 126:
            head = bytes((0x80 | op, n))
        elif n < 65536:
            head = struct.pack("!BBH", 0x80 | op, 126, n)
        else:
            head = struct.pack("!BBQ", 0x80 | op, 127, n)
        return head + payload

    async def writer_task(self):
        try:
            while not self.closed:
                await self.ev.wait()
                self.ev.clear()
                while self.q:
                    msg = self.q.popleft()
                    if isinstance(msg, str):
                        msg = msg.encode("utf-8")
                    self.writer.write(self.frame(0x1, msg))
                await asyncio.wait_for(self.writer.drain(), timeout=3)
        except Exception:
            pass
        self.closed = True
        try:
            self.writer.close()
        except Exception:
            pass

    async def read_message(self):
        """Reads one text message; None when the connection is closed."""
        msg = bytearray()
        rd = self.reader
        while True:
            h = await rd.readexactly(2)
            fin = h[0] & 0x80
            op = h[0] & 0x0F
            masked = h[1] & 0x80
            n = h[1] & 0x7F
            if n == 126:
                n = struct.unpack("!H", await rd.readexactly(2))[0]
            elif n == 127:
                n = struct.unpack("!Q", await rd.readexactly(8))[0]
            if n > MAX_MSG or len(msg) + n > MAX_MSG:
                return None  # message too big
            mask = await rd.readexactly(4) if masked else None
            payload = await rd.readexactly(n) if n else b""
            if mask:
                m = (mask * (n // 4 + 1))[:n]
                payload = (int.from_bytes(payload, "big") ^ int.from_bytes(m, "big")).to_bytes(n, "big")
            if op == 0x8:  # close
                self.writer.write(self.frame(0x8, b""))
                return None
            if op == 0x9:  # ping
                self.writer.write(self.frame(0xA, payload))
            elif op in (0x0, 0x1, 0x2):
                msg += payload
                if fin:
                    return bytes(msg)


# ---------------------------------------------------------------- HTTP / server

class Server:
    def __init__(self, game, host, port):
        self.g = game
        self.host = host
        self.port = port
        with open(INDEX_PATH, "rb") as f:
            self.index = f.read()

    async def handle(self, reader, writer):
        try:
            sock = writer.get_extra_info("socket")
            if sock is not None:
                sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        except OSError:
            pass
        try:
            head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=10)
        except Exception:
            writer.close()
            return
        lines = head.decode("latin-1").split("\r\n")
        parts = lines[0].split(" ")
        path = parts[1].split("?")[0] if len(parts) >= 2 else "/"
        hdr = {}
        for ln in lines[1:]:
            if ":" in ln:
                k, v = ln.split(":", 1)
                hdr[k.strip().lower()] = v.strip()

        if path == "/ws":
            key = hdr.get("sec-websocket-key", "")
            if "upgrade" not in hdr.get("connection", "").lower() or "websocket" not in hdr.get("upgrade", "").lower() or not key:
                await self.respond(writer, "400 Bad Request", "text/plain; charset=utf-8", b"WebSocket expected")
                return
            accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode()).digest()).decode()
            writer.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                          "Sec-WebSocket-Accept: %s\r\n\r\n" % accept).encode())
            await self.handle_ws(reader, writer)
            return
        if path == "/":
            await self.respond(writer, "200 OK", "text/html; charset=utf-8", self.index)
            return
        if path == "/favicon.ico":
            await self.respond(writer, "204 No Content", "image/x-icon", b"")
            return
        await self.respond(writer, "404 Not Found", "text/plain; charset=utf-8", b"404 page not found")

    @staticmethod
    async def respond(writer, status, ctype, body):
        writer.write(("HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %d\r\nCache-Control: no-store\r\n"
                      "Connection: close\r\n\r\n" % (status, ctype, len(body))).encode() + body)
        try:
            await writer.drain()
        except Exception:
            pass
        writer.close()

    async def handle_ws(self, reader, writer):
        g = self.g
        loop = asyncio.get_running_loop()
        c = Client(loop, reader, writer)
        peer = writer.get_extra_info("peername")
        addr = "%s:%s" % (peer[0], peer[1]) if peer else "?"
        local = bool(peer) and (peer[0].startswith("127.") or peer[0] == "::1" or peer[0].startswith("::ffff:127."))
        wt = asyncio.ensure_future(c.writer_task())
        if g.party is not None:
            slot = g.party_join(c, local)
        else:
            slot = g.join(c)
        if slot < 0:
            c.closed = True
            wt.cancel()
            try:
                writer.write(Client.frame(0x1, g.full_json().encode()) + Client.frame(0x8, b""))
                await writer.drain()
            except Exception:
                pass
            writer.close()
            return
        print(t("joined", slot + 1, addr), flush=True)
        try:
            while not c.closed:
                data = await c.read_message()
                if data is None:
                    break
                try:
                    m = json.loads(data)
                except ValueError:
                    continue
                if not isinstance(m, dict):
                    continue
                kind = m.get("t")
                if g.party is not None and kind not in ("in", "fire", "ping"):
                    if g.party_message(slot, c, m):
                        continue
                if kind == "in":
                    g.set_input(g.input_slot(slot, m), c, Input(bool(m.get("u")), bool(m.get("d")), bool(m.get("l")),
                                                                bool(m.get("r")), bool(m.get("f"))), False)
                elif kind == "fire":
                    g.set_input(g.input_slot(slot, m), c, Input(), True)
                elif kind == "level":  # single player: difficulty picked, start the match
                    try:
                        g.set_level(slot, c, int(m.get("v", 0)))
                    except (TypeError, ValueError):
                        pass
                elif kind == "ping":  # latency measurement: send straight back
                    cv = m.get("c", 0)
                    if not isinstance(cv, (int, float)):
                        cv = 0
                    c.send(dumps({"t": "pong", "c": cv}), False)
        except (asyncio.IncompleteReadError, ConnectionError, OSError):
            pass
        except Exception as e:  # unexpected error: close this connection but keep the server running
            print(t("conn_error"), e, flush=True)
        c.closed = True
        c.ev.set()
        try:
            writer.close()
        except Exception:
            pass
        if g.party is not None:
            g.party_leave(slot, c)
        else:
            g.leave(slot, c)
        print(t("left", slot + 1), flush=True)


def game_loop(g, stop):
    """Game loop: 60 steps per second (if it falls behind, a step is at most 0.05 s)."""
    period = 1.0 / TICK_RATE
    if sys.platform.startswith("win"):  # raise the Windows timer resolution to 1 ms (smooth 60 steps/s)
        try:
            import ctypes
            ctypes.windll.winmm.timeBeginPeriod(1)
        except Exception:
            pass
    last = time.perf_counter()
    nxt = last + period
    slow = 0
    while not stop.is_set():
        now = time.perf_counter()
        wait = nxt - now
        if wait > 0:
            time.sleep(wait)
            now = time.perf_counter()
        nxt += period
        if nxt < now - 0.1:  # fell far behind: do not try to catch up
            nxt = now + period
        dt = min(now - last, 0.05)
        last = now
        try:
            with g.mu:
                g.step(dt)
                if g.any_player():
                    g.broadcast(g.state_json(), False)
        except Exception:
            import traceback
            traceback.print_exc()
        cost = time.perf_counter() - now
        if cost > period:
            slow += 1
            if slow == 120:
                print(t("slow", cost * 1000), flush=True)
        else:
            slow = max(0, slow - 1)


def local_ips():
    """IPv4 addresses of this computer on the local network (192.168... first)."""
    ips = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    for probe in ("192.168.0.1", "10.0.0.1", "172.16.0.1", "8.8.8.8"):  # sends no data, only asks for the route
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect((probe, 9))
            ips.add(s.getsockname()[0])
            s.close()
        except OSError:
            pass
    ips = [ip for ip in ips if not ip.startswith("127.") and not ip.startswith("169.254.") and ip != "0.0.0.0"]

    def rank(s):
        if s.startswith("192.168."):
            return 0
        if s.startswith("10."):
            return 1
        if s.startswith("172."):
            return 2
        return 3
    return sorted(ips, key=lambda s: (rank(s), s))


def open_browser(url):
    try:
        if sys.platform.startswith("win"):
            os.startfile(url)  # noqa
        else:
            webbrowser.open(url)
    except Exception:
        pass


def wait_enter():
    try:
        input("\n" + t("press_enter"))
    except Exception:
        pass


def main(mode):
    """mode: 'multi' (2 players), 'single' (vs bot), 'party' (2-8 players),
    'local' (2 players on one keyboard + up to 6 bots)."""
    if sys.platform.startswith("win"):
        os.system("")  # enables colors/UTF-8 in the Windows console
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass
    single = mode == "single"
    local = mode == "local"
    party = mode == "party"
    port = 8380 if local else 8280 if party else 8180 if single else 8080
    host = "127.0.0.1" if single or local else "0.0.0.0"  # single player / local mode: this computer only
    no_browser = False
    for a in sys.argv[1:]:
        if a.isdigit():
            port = int(a)
        elif a in ("--no-browser", "-n"):
            no_browser = True

    settings_file, warns = load_settings()
    physics.warmup(lambda s: print(s, flush=True))

    if local:
        from .local import LocalGame
        g = LocalGame()
    elif party:
        from .party import PartyGame
        g = PartyGame()
        g.ips = local_ips()
    else:
        g = Game()
        if single:
            g.set_single_bot(C.bot_start_level - 1)
        else:
            g.ips = local_ips()

    async def run():
        srv = None
        nonlocal port
        for _ in range(10):
            try:
                srv = await asyncio.start_server(Server(g, host, port).handle, host, port, reuse_address=False)
                break
            except OSError:
                port += 1
        if srv is None:
            print(t("port_busy"))
            return False
        g.port = port
        stop = threading.Event()
        th = threading.Thread(target=game_loop, args=(g, stop), daemon=True)
        th.start()

        print("==================================================")
        if single:
            print("   " + t("title_single"))
        elif local:
            print("   " + t("title_local"))
        elif party:
            print("   " + t("title_party"))
        else:
            print("   " + t("title_duel"))
        print("==================================================")
        print()
        print(t("open_here"))
        print("   http://localhost:%d\n" % port)
        if single:
            print(t("single_local"))
        elif local:
            print(t("local_only"))
        elif not g.ips:
            print(t("no_ip"))
        else:
            print(t("others_open"))
            for ip in g.ips:
                print("   http://%s:%d" % (ip, port))
            if len(g.ips) > 1:
                print(t("many_ips"))
        print()
        print_settings()
        print(t("edit_settings", settings_file))
        for w in warns:
            print(t("warning", w))
        if not physics.HAVE_NUMBA:
            print(t("no_numba"))
            print(t("no_numba2"))
        print()
        print(t("how_to_quit"))
        print("--------------------------------------------------", flush=True)
        if not no_browser:
            open_browser("http://localhost:%d" % port)
        try:
            async with srv:
                await srv.serve_forever()
        finally:
            stop.set()
        return True

    try:
        ok = asyncio.run(run())
        if not ok:
            wait_enter()
    except KeyboardInterrupt:
        print("\n" + t("closed"))
