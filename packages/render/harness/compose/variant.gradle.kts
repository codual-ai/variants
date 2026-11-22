plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "variance.${project.name}"
    compileSdk = 36
    defaultConfig { minSdk = 26 }
    buildFeatures { compose = true }
}

dependencies {
    val bom = platform("androidx.compose:compose-bom:2026.06.01")
    implementation(bom)
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.compose.ui:ui-tooling-preview")
    rootDir.resolve("modules.txt").readLines().filter { it.startsWith("resources") }.forEach {
        implementation(project(":$it"))
    }
}

// Compiles the variant and lists its class folders, which the render server loads in a fresh class loader.
// Libraries and R classes stay out: the server already has them, so every variant shares one Android runtime.
tasks.register("varianceClasses") {
    val compiled = tasks.named("compileDebugKotlin").map { it.outputs.files.filter { file -> file.isDirectory } }
    val list = layout.projectDirectory.file("classes.txt")
    inputs.files(compiled)
    outputs.file(list)
    doLast { list.asFile.writeText(compiled.get().joinToString("\n", postfix = "\n") { it.path }) }
}
