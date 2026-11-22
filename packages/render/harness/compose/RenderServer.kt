import java.io.File
import java.io.FileOutputStream
import java.io.PrintStream
import org.junit.runner.JUnitCore
import org.junit.runner.Request
import org.robolectric.RobolectricTestRunner

/**
 * Variance's render server: one JVM for the session, whose Android runtime Robolectric sets up once. Each
 * stdin line, `<renderId>\t<folder>\t<qualifiers>`, renders the variant whose class folders
 * `<folder>/classes.txt` lists, and answers `done <renderId>` on stdout once its status is written.
 * Everything else the JVM prints goes to `server.log`, with the time each render took inside the JVM. It exits when stdin closes, so it never outlives Variance.
 */
object RenderServer {
    @JvmStatic
    fun main(args: Array<String>) {
        val protocol = System.out
        val log = PrintStream(FileOutputStream("server.log"), true)
        System.setOut(log)
        System.setErr(log)
        val junit = JUnitCore()
        protocol.println("ready")
        generateSequence(::readLine).forEach { line ->
            val (renderId, folder, qualifiers) = line.split('\t')
            System.setProperty("variance.renderId", renderId)
            System.setProperty("variance.folder", folder)
            System.setProperty("variance.qualifiers", qualifiers)
            val status = File(folder, "status.txt")
            // Nothing from an earlier attempt at this render may count for this one.
            status.delete()
            File(folder, "render.png").delete()
            val started = System.nanoTime()
            val result = junit.run(Request.runner(RobolectricTestRunner(RenderTest::class.java)))
            // A failure outside the test body (the rules, or Robolectric itself) fails the render, even after a capture.
            if (!result.wasSuccessful()) status.writeText("$renderId\nfailed\n${result.failures.joinToString("\n") { it.trace }}\n")
            println("render $renderId took ${(System.nanoTime() - started) / 1_000_000} ms")
            protocol.println("done $renderId")
        }
        // Robolectric's threads would keep the JVM alive.
        System.exit(0)
    }
}
