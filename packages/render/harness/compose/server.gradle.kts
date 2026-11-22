plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "variance.server"
    compileSdk = 36
    defaultConfig { minSdk = 26 }
    buildFeatures { compose = true }
    testOptions { unitTests { isIncludeAndroidResources = true } }
}

dependencies {
    val bom = platform("androidx.compose:compose-bom:2026.06.01")
    implementation(bom)
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.compose.ui:ui-tooling-preview")
    // The R classes and placeholder resources of every R class the session has needed so far.
    rootDir.resolve("modules.txt").readLines().filter { it.startsWith("resources") }.forEach {
        implementation(project(":$it"))
    }
    testImplementation(bom)
    testImplementation("androidx.compose.ui:ui-test-junit4")
    testImplementation("androidx.compose.ui:ui-test-manifest")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.17")
    testImplementation("io.github.takahirom.roborazzi:roborazzi:1.77.0")
    testImplementation("io.github.takahirom.roborazzi:roborazzi-compose:1.77.0")
}

// Lists what the render server runs with: the JDK Gradle uses, the JVM options Android's test task would
// give Robolectric (one per line, up to a blank line), then the classpath of the module's tests, which holds
// the server, Robolectric, Compose, and the R classes with their resources.
tasks.register("varianceServer") {
    // The test task's classpath, not the task itself: the server runs the render test, Gradle never does.
    val test = tasks.named<Test>("testDebugUnitTest").get()
    val classpath = test.classpath
    val jvmArgs = test.allJvmArgs
    val javaHome = providers.systemProperty("java.home")
    val list = layout.projectDirectory.file("server.txt")
    inputs.files(classpath)
    outputs.file(list)
    doLast { list.asFile.writeText((listOf(javaHome.get()) + jvmArgs + "" + classpath.map { it.path }).joinToString("\n", postfix = "\n")) }
}
