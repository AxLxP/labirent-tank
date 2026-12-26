import com.axlxp.labirenttank.Discovery;
import com.axlxp.labirenttank.Relay;

/** Runs the app's room server on a computer for relay.test.js. Prints: port, then the room list once a second. */
public class TestServer {
    public static void main(String[] a) throws Exception {
        java.io.PrintStream out = new java.io.PrintStream(System.out, true, "UTF-8");
        Relay r = new Relay(18480, "secret");
        Relay second = new Relay(18480, "x"); // busy port: must take the next one
        if (second.port() != r.port() + 1) throw new AssertionError("port fallback");
        second.close();
        Discovery host = new Discovery(), guest = new Discovery();
        host.startBeacon(r.port(), "0.1", "Oda \"1\" ş");
        guest.startListening();
        out.println(r.port());
        while (true) {
            Thread.sleep(1000);
            out.println(guest.roomsJson() + "\t" + String.join(",", Discovery.localIps()));
        }
    }
}
