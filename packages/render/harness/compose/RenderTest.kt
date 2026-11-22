import androidx.compose.runtime.Composable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import com.github.takahirom.roborazzi.captureRoboImage
import java.io.File
import java.net.URLClassLoader
import org.junit.Rule
import org.junit.Test
import org.junit.rules.ExternalResource
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.GraphicsMode

/**
 * Renders one variant: its classes load in a fresh class loader on top of the warm Android runtime, so no
 * variant sees another's code. Writes the PNG, then the render id: Variance's "rendered" signal.
 */
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RenderTest {
    private var loader: URLClassLoader? = null

    // The device is set before the compose rule starts its activity, so the activity is created with it. The
    // variant's class loader closes only after the compose rule has disposed of the screen.
    @get:Rule(order = 0) val device = object : ExternalResource() {
        override fun before() = RuntimeEnvironment.setQualifiers(System.getProperty("variance.qualifiers"))
        override fun after() {
            loader?.close()
        }
    }

    @get:Rule(order = 1) val compose = createComposeRule()

    @Test fun render() {
        val renderId = System.getProperty("variance.renderId")
        val folder = File(System.getProperty("variance.folder"))
        val status = File(folder, "status.txt")
        try {
            val urls = File(folder, "classes.txt").readLines().filter { it.isNotBlank() }.map { File(it).toURI().toURL() }
            val entry = URLClassLoader(urls.toTypedArray(), javaClass.classLoader).also { loader = it }.loadClass("VarianceEntry")
            @Suppress("UNCHECKED_CAST")
            val content = entry.getMethod("getContent").invoke(entry.getField("INSTANCE").get(null)) as @Composable () -> Unit
            compose.setContent(content)
            compose.onRoot().captureRoboImage(File(folder, "render.png").absolutePath)
            status.writeText("$renderId\nrendered\n")
        } catch (error: Throwable) {
            status.writeText("$renderId\nfailed\n${error.cause ?: error}\n")
        }
    }
}
